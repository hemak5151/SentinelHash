/**
 * Frame capture using only native browser APIs:
 *  - navigator.mediaDevices.getUserMedia for webcam
 *  - HTMLVideoElement + Canvas for frame extraction
 *  - canvas.getImageData → Uint8Array raw RGBA bytes (the hashed payload)
 *
 * Uploaded video FILES are captured deterministically: the video is paused
 * and seeked to exact timestamps (0, interval, 2*interval, ...), so capturing
 * the same file twice gives identical frames, and two different files can be
 * compared frame by frame.
 *
 * Webcam streams are captured on a timer (live frames can't be re-played).
 *
 * No external media/camera libraries are used.
 */

import {
  computeLinkedHash,
  genesisHash,
  type FrameRecord,
} from "./hashchain";

export type CaptureSource = "webcam" | "file";

/** Hard cap so capture can never run away (each frame ≈ 300 KB in memory). */
const MAX_FRAMES = 300;

export interface CaptureOptions {
  source: CaptureSource;
  /** webcam MediaStream, or null for file source */
  stream?: MediaStream | null;
  /** video element already loaded with a file (for "file" source) */
  videoEl?: HTMLVideoElement | null;
  width: number;
  height: number;
  /** ms between captures */
  intervalMs: number;
  /** Called for every captured frame with its record + raw bytes */
  onFrame: (record: FrameRecord, bytes: Uint8Array) => void;
  /** Called when capture stops (after every frame has been hashed) */
  onComplete: () => void;
  /** Called on capture error */
  onError: (err: Error) => void;
}

export class FrameCapture {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private timer: number | null = null;
  private prevHash = genesisHash();
  private frameIndex = 0;
  private scheduled = 0;
  /** Serialises hashing so frames are always chained in capture order. */
  private queue: Promise<void> = Promise.resolve();
  private running = false;
  private opts: CaptureOptions;

  constructor(opts: CaptureOptions) {
    this.opts = opts;
    this.canvas = document.createElement("canvas");
    this.canvas.width = opts.width;
    this.canvas.height = opts.height;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      opts.onError(new Error("Could not acquire 2D canvas context"));
      throw new Error("No 2D context");
    }
    this.ctx = ctx;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.prevHash = genesisHash();
    this.frameIndex = 0;
    this.scheduled = 0;
    this.queue = Promise.resolve();

    if (this.opts.source === "file" && this.opts.videoEl) {
      // Deterministic seek-based capture of the uploaded file
      void this.runFileCapture(this.opts.videoEl);
      return;
    }

    // Webcam: timer-based capture
    this.captureLive();
    this.timer = window.setInterval(() => this.captureLive(), this.opts.intervalMs);
  }

  stop() {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (!this.running) return;
    this.running = false;
    // Wait for any in-flight frame hashes to finish BEFORE reporting
    // completion, so the chain digest always includes every frame.
    this.queue.then(() => this.opts.onComplete());
  }

  isRunning() {
    return this.running;
  }

  // ---------- file source: seek to exact timestamps ----------

  private async runFileCapture(video: HTMLVideoElement) {
    try {
      video.pause();
      const duration = video.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        throw new Error("Video duration is unknown");
      }
      const stepSec = this.opts.intervalMs / 1000;

      for (let i = 0; this.running && i < MAX_FRAMES; i++) {
        const t = i * stepSec;
        if (t >= duration) break;
        await this.seekTo(video, t);
        if (!this.running) break;
        this.grabFrame(video);
      }
    } catch (e) {
      this.opts.onError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      this.stop();
    }
  }

  private seekTo(video: HTMLVideoElement, t: number): Promise<void> {
    return new Promise((resolve) => {
      if (Math.abs(video.currentTime - t) < 0.0005 && video.readyState >= 2) {
        resolve();
        return;
      }
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        resolve();
      };
      video.addEventListener("seeked", onSeeked);
      video.currentTime = t;
    });
  }

  // ---------- webcam source ----------

  private captureLive() {
    try {
      const video = this.findVideoElForStream();
      if (!video || video.readyState < 2) return; // not ready yet
      if (this.scheduled >= MAX_FRAMES) {
        this.stop();
        return;
      }
      this.grabFrame(video);
    } catch (e) {
      this.opts.onError(e instanceof Error ? e : new Error(String(e)));
    }
  }

  // ---------- shared ----------

  private grabFrame(video: HTMLVideoElement) {
    this.scheduled++;
    this.ctx.drawImage(video, 0, 0, this.opts.width, this.opts.height);
    const imageData = this.ctx.getImageData(0, 0, this.opts.width, this.opts.height);
    // Raw RGBA bytes — the payload we hash
    const bytes = new Uint8Array(imageData.data.buffer.slice(0));

    // Hash frames strictly one after another so prevHash is never stale.
    this.queue = this.queue.then(async () => {
      try {
        const hash = await computeLinkedHash(this.prevHash, bytes);
        const record: FrameRecord = {
          index: this.frameIndex,
          hash,
          prevHash: this.prevHash,
          timestamp: Date.now(),
          byteLength: bytes.byteLength,
        };
        this.prevHash = hash;
        this.frameIndex++;
        this.opts.onFrame(record, bytes);
      } catch (e) {
        this.opts.onError(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  private findVideoElForStream(): HTMLVideoElement | null {
    const videos = document.querySelectorAll("video[data-capture='true']");
    return (videos[0] as HTMLVideoElement) || null;
  }
}

/** Start the webcam and attach it to a video element. Returns the stream. */
export async function startWebcam(
  videoEl: HTMLVideoElement,
  width: number,
  height: number,
): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: width }, height: { ideal: height } },
    audio: false,
  });
  videoEl.srcObject = stream;
  videoEl.setAttribute("data-capture", "true");
  videoEl.muted = true;
  videoEl.playsInline = true;
  await videoEl.play();
  return stream;
}

/** Stop all tracks of a stream. */
export function stopStream(stream: MediaStream | null) {
  if (!stream) return;
  stream.getTracks().forEach((t) => t.stop());
}

/** Load a video file into a video element for capture. */
export function loadVideoFile(
  videoEl: HTMLVideoElement,
  file: File,
): Promise<void> {
  return new Promise((resolve, reject) => {
    // Detach any webcam stream left on the element
    videoEl.srcObject = null;
    const url = URL.createObjectURL(file);
    videoEl.src = url;
    videoEl.setAttribute("data-capture", "true");
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.loop = false;
    videoEl.onloadeddata = () => {
      videoEl.play().then(() => resolve()).catch(reject);
    };
    videoEl.onerror = () => reject(new Error("Could not load video file"));
  });
}
