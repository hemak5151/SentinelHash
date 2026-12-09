/** Helpers to draw raw RGBA frame bytes and change heatmaps onto canvases. */

export function frameImageData(bytes: Uint8Array, w: number, h: number): ImageData {
  return new ImageData(new Uint8ClampedArray(bytes), w, h);
}

/**
 * Heatmap of where `cur` differs from `prev`: the current frame in dim
 * grayscale with changed pixels glowing red (stronger change = stronger red).
 */
export function heatmapImageData(
  prev: Uint8Array,
  cur: Uint8Array,
  w: number,
  h: number,
): ImageData {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    const d =
      (Math.abs(prev[i] - cur[i]) +
        Math.abs(prev[i + 1] - cur[i + 1]) +
        Math.abs(prev[i + 2] - cur[i + 2])) /
      3;
    const gray = ((cur[i] + cur[i + 1] + cur[i + 2]) / 3) * 0.45;
    if (d > 20) {
      const t = Math.min(1, d / 100);
      out[i] = gray * (1 - t) + 255 * t;
      out[i + 1] = gray * (1 - t) + 40 * t;
      out[i + 2] = gray * (1 - t) + 40 * t;
    } else {
      out[i] = out[i + 1] = out[i + 2] = gray;
    }
    out[i + 3] = 255;
  }
  return new ImageData(out, w, h);
}

export function drawImageData(canvas: HTMLCanvasElement, img: ImageData) {
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext("2d")?.putImageData(img, 0, 0);
}

export function drawFrame(canvas: HTMLCanvasElement, bytes: Uint8Array, w: number, h: number) {
  drawImageData(canvas, frameImageData(bytes, w, h));
}

function toDataUrl(img: ImageData): string {
  const c = document.createElement("canvas");
  drawImageData(c, img);
  return c.toDataURL("image/png");
}

export function frameDataUrl(bytes: Uint8Array, w: number, h: number): string {
  return toDataUrl(frameImageData(bytes, w, h));
}

export function heatmapDataUrl(
  prev: Uint8Array,
  cur: Uint8Array,
  w: number,
  h: number,
): string {
  return toDataUrl(heatmapImageData(prev, cur, w, h));
}
