/**
 * In-browser AI scene-break detection.
 *
 * Every frame is turned into a feature vector ("embedding") by a small
 * pretrained MobileNet running in the browser through TensorFlow.js. Frames of
 * the same scene have similar vectors; inserted footage looks very different,
 * so the cosine distance between consecutive frames jumps. Unlike raw pixel
 * differences, this ignores noise, compression artefacts and lighting drift.
 *
 * TensorFlow.js is loaded lazily, only when the user runs the analysis. The
 * model weights are downloaded once by the browser on first use.
 */

import { drawFrame } from "./frameImage";
import type { FrameRecord } from "./hashchain";

export interface AiScore {
  index: number;
  /** cosine distance between this frame and the previous one (0 = identical) */
  score: number;
}

/** Distances below this are never flagged, however quiet the video is. */
export const AI_FLOOR = 0.08;

export function cosineDistance(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return 1 - dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Frames whose change is `multiplier` times the typical change (and > floor). */
export function aiFlagged(scores: AiScore[], multiplier: number): AiScore[] {
  if (scores.length < 3) return [];
  const sorted = scores.map((s) => s.score).sort((x, y) => x - y);
  const median = sorted[Math.floor(sorted.length / 2)];
  const threshold = Math.max(median * multiplier, AI_FLOOR);
  return scores.filter((s) => s.score > threshold);
}

export interface AiLabel {
  index: number;
  /** top-1 label for this frame */
  label: string;
  confidence: number;
  /** top-3 candidates (names only) */
  top: string[];
}

export interface AiAnalysis {
  scores: AiScore[];
  labels: AiLabel[];
}

const WINDOW = 5;

/**
 * Smoothed label per frame: the most common top-1 label among the
 * surrounding frames. One-frame flips (balloon -> clock -> balloon) vanish.
 */
export function smoothLabels(labels: AiLabel[]): AiLabel[] {
  return labels.map((l, i) => {
    const counts = new Map<string, { n: number; conf: number }>();
    for (
      let k = Math.max(0, i - WINDOW);
      k <= Math.min(labels.length - 1, i + WINDOW);
      k++
    ) {
      const c = counts.get(labels[k].label) ?? { n: 0, conf: 0 };
      c.n++;
      c.conf += labels[k].confidence;
      counts.set(labels[k].label, c);
    }
    let best = l.label;
    let bestN = -1;
    counts.forEach((c, name) => {
      if (c.n > bestN) {
        bestN = c.n;
        best = name;
      }
    });
    const c = counts.get(best)!;
    return { ...l, label: best, confidence: c.conf / c.n };
  });
}

/**
 * A real subject change: the candidates seen just before and just after the
 * frame share NOTHING. A balloon that is sometimes mistaken for a clock keeps
 * "balloon" in both windows, so it is not reported.
 */
export function labelChanges(labels: AiLabel[]): AiLabel[] {
  const out: AiLabel[] = [];
  const W = 4;
  for (let i = W; i + W <= labels.length; i++) {
    const before = new Set<string>();
    const after = new Set<string>();
    for (let k = i - W; k < i; k++) labels[k].top.forEach((t) => before.add(t));
    for (let k = i; k < i + W; k++) labels[k].top.forEach((t) => after.add(t));
    const shared = [...after].some((t) => before.has(t));
    if (!shared && labels[i].confidence > 0.3) out.push(labels[i]);
  }
  // keep only the first frame of each consecutive run
  return out.filter((c, i) => i === 0 || c.index !== out[i - 1].index + 1);
}

export async function computeAiScores(
  frames: FrameRecord[],
  getBytes: (index: number) => Uint8Array | null,
  width: number,
  height: number,
  onProgress: (done: number, total: number) => void,
): Promise<AiAnalysis> {
  const tf = await import("@tensorflow/tfjs");
  const mobilenet = await import("@tensorflow-models/mobilenet");
  await tf.ready();
  const model = await mobilenet.load({ version: 2, alpha: 0.5 });

  const canvas = document.createElement("canvas");
  const scores: AiScore[] = [];
  const labels: AiLabel[] = [];
  let prev: Float32Array | null = null;

  for (let i = 0; i < frames.length; i++) {
    const bytes = getBytes(frames[i].index);
    if (!bytes) continue;
    drawFrame(canvas, bytes, width, height);
    const top = await model.classify(canvas, 3);
    if (top[0]) {
      labels.push({
        index: frames[i].index,
        label: top[0].className.split(",")[0],
        confidence: top[0].probability,
        top: top.map((t) => t.className.split(",")[0]),
      });
    }
    const embedding = model.infer(canvas, true);
    const vec = Float32Array.from((await embedding.data()) as Float32Array);
    embedding.dispose();
    if (prev)
      scores.push({ index: frames[i].index, score: cosineDistance(prev, vec) });
    prev = vec;
    onProgress(i + 1, frames.length);
    await new Promise((r) => setTimeout(r, 0)); // keep the UI responsive
  }
  return { scores, labels };
}
