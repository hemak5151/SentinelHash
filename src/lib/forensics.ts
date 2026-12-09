/**
 * Forensic heuristics that run fully offline (no model needed):
 *  - dHash perceptual hashes -> find frozen / duplicated / replayed frames
 *  - timestamp analysis      -> find dropped or delayed frames
 *  - noise consistency       -> find locally edited (spliced / painted) regions
 *  - risk score              -> one 0-100 number combining all signals
 */

import type { FrameRecord, VerificationResult } from "./hashchain";

export interface Finding {
  index: number;
  kind: "frozen" | "replay" | "timing" | "noise";
  detail: string;
}

/** 64-bit difference hash of an RGBA frame, as a 16-char hex string. */
export function dHash(bytes: Uint8Array, w: number, h: number): string {
  const cols = 9;
  const rows = 8;
  const gray: number[][] = [];
  for (let r = 0; r < rows; r++) {
    gray.push([]);
    for (let c = 0; c < cols; c++) {
      // average a small block so the hash survives noise
      const x0 = Math.floor((c / cols) * w);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) / cols) * w));
      const y0 = Math.floor((r / rows) * h);
      const y1 = Math.max(y0 + 1, Math.floor(((r + 1) / rows) * h));
      let sum = 0;
      let n = 0;
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const i = (y * w + x) * 4;
          sum += bytes[i] * 0.299 + bytes[i + 1] * 0.587 + bytes[i + 2] * 0.114;
          n++;
        }
      }
      gray[r].push(n ? sum / n : 0);
    }
  }
  let bits = "";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) bits += gray[r][c] > gray[r][c + 1] ? "1" : "0";
  }
  let hex = "";
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

/** Frames that are byte-identical or near-identical to a much earlier frame (replay) or the previous one (freeze). */
export function detectRepeats(
  frames: FrameRecord[],
  getBytes: (i: number) => Uint8Array | null,
  w: number,
  h: number,
): Finding[] {
  const out: Finding[] = [];
  const hashes: { index: number; hash: string }[] = [];
  for (const f of frames) {
    const b = getBytes(f.index);
    if (b) hashes.push({ index: f.index, hash: dHash(b, w, h) });
  }
  // Typical neighbour distance tells us how "live" this video is
  const neighbour = hashes.slice(1).map((x, i) => hamming(x.hash, hashes[i].hash));
  const quiet = neighbour.length ? [...neighbour].sort((a, b) => a - b)[Math.floor(neighbour.length / 2)] <= 1 : false;

  let freezeRun = 0;
  for (let i = 1; i < hashes.length; i++) {
    const exact = (() => {
      const a = getBytes(hashes[i].index);
      const b = getBytes(hashes[i - 1].index);
      if (!a || !b || a.length !== b.length) return false;
      for (let k = 0; k < a.length; k += 97) if (a[k] !== b[k]) return false;
      return true;
    })();
    if (exact && !quiet) {
      freezeRun++;
      if (freezeRun === 2) {
        out.push({ index: hashes[i].index, kind: "frozen", detail: "Picture stopped changing — frozen or looped feed" });
      }
    } else freezeRun = 0;

    // Replay: matches a frame at least 8 positions earlier (non-adjacent) with distance 0
    if (!quiet) {
      for (let j = 0; j < i - 8; j++) {
        if (hamming(hashes[i].hash, hashes[j].hash) === 0 && hamming(hashes[i - 1].hash, hashes[j - 1 >= 0 ? j - 1 : 0].hash) <= 2) {
          out.push({ index: hashes[i].index, kind: "replay", detail: `Looks identical to frame #${hashes[j].index} — possible replayed footage` });
          break;
        }
      }
    }
  }
  return out;
}

/** Gaps in capture timestamps: dropped frames or paused streams (live sources only). */
export function detectTimingAnomalies(frames: FrameRecord[], intervalMs: number): Finding[] {
  const out: Finding[] = [];
  if (frames.length < 5) return out;
  const gaps = frames.slice(1).map((f, i) => f.timestamp - frames[i].timestamp);
  const med = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || intervalMs;
  const limit = Math.max(med * 3, intervalMs * 3, 150);
  gaps.forEach((g, i) => {
    if (g > limit) {
      out.push({ index: frames[i + 1].index, kind: "timing", detail: `${Math.round(g)} ms gap before this frame (typical ${Math.round(med)} ms) — frames may be missing` });
    }
  });
  return out;
}

/**
 * Sensor noise is roughly uniform across a real camera image. A pasted or
 * painted region has different noise. We split the frame into a grid, measure
 * high-frequency residual per block, and flag blocks far from the median.
 */
export function noiseMap(bytes: Uint8Array, w: number, h: number, grid = 8): number[] {
  const bw = Math.floor(w / grid);
  const bh = Math.floor(h / grid);
  const out: number[] = [];
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let sum = 0;
      let n = 0;
      for (let y = gy * bh + 1; y < (gy + 1) * bh - 1; y += 2) {
        for (let x = gx * bw + 1; x < (gx + 1) * bw - 1; x += 2) {
          const i = (y * w + x) * 4;
          const c = bytes[i + 1];
          const avg = (bytes[i + 1 - 4] + bytes[i + 1 + 4] + bytes[i + 1 - w * 4] + bytes[i + 1 + w * 4]) / 4;
          sum += Math.abs(c - avg);
          n++;
        }
      }
      out.push(n ? sum / n : 0);
    }
  }
  return out;
}

export function detectNoiseAnomalies(
  frames: FrameRecord[],
  getBytes: (i: number) => Uint8Array | null,
  w: number,
  h: number,
): Finding[] {
  const out: Finding[] = [];
  const perFrame: { index: number; spread: number }[] = [];
  for (const f of frames) {
    const b = getBytes(f.index);
    if (!b) continue;
    const m = noiseMap(b, w, h);
    const sorted = [...m].sort((a, b2) => a - b2);
    const med = sorted[Math.floor(sorted.length / 2)];
    const worst = Math.max(...m.map((v) => Math.abs(v - med)));
    perFrame.push({ index: f.index, spread: worst });
  }
  if (perFrame.length < 4) return out;
  const spreads = perFrame.map((p) => p.spread).sort((a, b) => a - b);
  const med = spreads[Math.floor(spreads.length / 2)];
  const limit = Math.max(med * 3, 6);
  for (const p of perFrame) {
    if (p.spread > limit) {
      out.push({ index: p.index, kind: "noise", detail: `Noise pattern is uneven (${p.spread.toFixed(1)} vs typical ${med.toFixed(1)}) — a region may have been edited` });
    }
  }
  return out;
}

export interface RiskBreakdown {
  score: number; // 0-100
  level: "low" | "medium" | "high";
  reasons: string[];
}

export function computeRisk(args: {
  verification: VerificationResult | null;
  signatureOk: boolean | null; // null = unsigned / unknown
  aiFlagCount: number;
  findings: Finding[];
  frameCount: number;
}): RiskBreakdown {
  const reasons: string[] = [];
  let score = 0;
  const v = args.verification;
  if (v && !v.valid) {
    score += 55;
    reasons.push(
      v.firstBrokenIndex !== null ? `Hash chain broken at frame #${v.firstBrokenIndex}` : "Chain digest does not match",
    );
  }
  if (args.signatureOk === false) {
    score += 25;
    reasons.push("Manifest signature is invalid or missing");
  }
  if (args.aiFlagCount) {
    score += Math.min(25, 10 + args.aiFlagCount * 5);
    reasons.push(`${args.aiFlagCount} AI scene break${args.aiFlagCount > 1 ? "s" : ""}`);
  }
  const kinds = new Set(args.findings.map((f) => f.kind));
  const weights: Record<Finding["kind"], number> = { replay: 20, frozen: 12, timing: 10, noise: 12 };
  const names: Record<Finding["kind"], string> = {
    replay: "Replayed footage",
    frozen: "Frozen frames",
    timing: "Timing gaps",
    noise: "Uneven sensor noise",
  };
  kinds.forEach((k) => {
    score += weights[k];
    reasons.push(`${names[k]} (${args.findings.filter((f) => f.kind === k).length})`);
  });
  score = Math.min(100, score);
  if (reasons.length === 0) reasons.push("No anomalies found by any detector");
  return { score, level: score >= 60 ? "high" : score >= 25 ? "medium" : "low", reasons };
}
