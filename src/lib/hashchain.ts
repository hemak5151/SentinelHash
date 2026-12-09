/**
 * Tamper-evident hash chain core.
 *
 * Each frame's raw pixel bytes are hashed with SHA-256. The hash for frame N
 * is computed over: SHA-256( prevHash || frameBytes ). This links every frame
 * to the previous one, so any modification to a frame (or reordering/removal)
 * breaks the chain at that point and every subsequent hash no longer matches.
 *
 * Only the browser-native Web Crypto API (crypto.subtle) is used — no external
 * crypto libraries.
 */

export interface FrameRecord {
  /** 0-based sequence index */
  index: number;
  /** SHA-256 hash of (prevHash || frameBytes), hex-encoded */
  hash: string;
  /** Hash of the previous frame in the chain, hex-encoded (genesis = "0".repeat(64)) */
  prevHash: string;
  /** Capture timestamp (ms since epoch) */
  timestamp: number;
  /** Number of bytes hashed for this frame */
  byteLength: number;
}

export interface ChainManifest {
  /** Arbitrary id for this capture session */
  sessionId: string;
  /** When the session started */
  startedAt: number;
  /** When the session ended */
  endedAt: number;
  /** Genesis (initial) hash seed — deterministic zero string */
  genesisHash: string;
  /** Total frames captured */
  frameCount: number;
  /** SHA-256 of the concatenation of all frame hashes (final chain digest) */
  chainDigest: string;
  /** Source of video: "webcam" | "file" */
  source: string;
  /** Frame width */
  width: number;
  /** Frame height */
  height: number;
  /** Configured capture interval in ms */
  intervalMs: number;
  /** ECDSA P-256 signature (hex) over the manifest fields, if signed */
  signature?: string;
  /** Public key (JWK) that verifies the signature */
  publicKey?: JsonWebKey;
  /** Short fingerprint of the signing public key */
  keyId?: string;
}

export interface VerificationResult {
  /** true only if every link verified and chain digest matches */
  valid: boolean;
  /** Index of first broken frame, or null if all intact */
  firstBrokenIndex: number | null;
  /** Per-frame verdicts */
  frames: FrameVerdict[];
  /** Recomputed chain digest */
  recomputedDigest: string;
  /** Manifest digest as stored */
  storedDigest: string;
  /** Did the overall digest match? */
  digestMatch: boolean;
}

export interface FrameVerdict {
  index: number;
  ok: boolean;
  expectedHash: string;
  actualHash: string;
  reason?: string;
}

const GENESIS_HASH = "0".repeat(64);

export function genesisHash(): string {
  return GENESIS_HASH;
}

/** Convert an ArrayBuffer to a lowercase hex string. */
export function bufferToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/** Convert a hex string to a Uint8Array. */
export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * SHA-256 of an ArrayBuffer/Uint8Array, returned as hex.
 * Always hashes exactly the bytes in the view (respecting byteOffset and
 * byteLength), never the whole underlying buffer.
 */
export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const view = data instanceof Uint8Array ? data : new Uint8Array(data);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return bufferToHex(digest);
}

/**
 * Compute the linked hash for a frame.
 * linkedHash = SHA-256( prevHashBytes || frameBytes )
 */
export async function computeLinkedHash(
  prevHashHex: string,
  frameBytes: Uint8Array,
): Promise<string> {
  const prevBytes = hexToBytes(prevHashHex);
  const combined = new Uint8Array(prevBytes.length + frameBytes.length);
  combined.set(prevBytes, 0);
  combined.set(frameBytes, prevBytes.length);
  return sha256Hex(combined);
}

/**
 * Verify a chain of frame records against recomputed hashes.
 * `frameBytesFor` returns the raw bytes for a given frame index, or null if
 * the frame data is unavailable (treated as a broken link).
 */
export async function verifyChain(
  frames: FrameRecord[],
  frameBytesFor: (index: number) => Uint8Array | null,
  storedDigest: string,
): Promise<VerificationResult> {
  const verdicts: FrameVerdict[] = [];
  let prevHash = GENESIS_HASH;
  let firstBrokenIndex: number | null = null;
  let allOk = true;

  for (const frame of frames) {
    // Check prevHash linkage integrity first
    if (frame.prevHash !== prevHash) {
      verdicts.push({
        index: frame.index,
        ok: false,
        expectedHash: prevHash,
        actualHash: frame.prevHash,
        reason: "Previous hash linkage broken",
      });
      allOk = false;
      if (firstBrokenIndex === null) firstBrokenIndex = frame.index;
      prevHash = frame.hash; // continue from stored hash to detect further breaks
      continue;
    }

    const bytes = frameBytesFor(frame.index);
    if (!bytes) {
      verdicts.push({
        index: frame.index,
        ok: false,
        expectedHash: "",
        actualHash: frame.hash,
        reason: "Frame pixel data missing",
      });
      allOk = false;
      if (firstBrokenIndex === null) firstBrokenIndex = frame.index;
      prevHash = frame.hash;
      continue;
    }

    const recomputed = await computeLinkedHash(prevHash, bytes);
    if (recomputed === frame.hash) {
      verdicts.push({
        index: frame.index,
        ok: true,
        expectedHash: recomputed,
        actualHash: frame.hash,
      });
      prevHash = frame.hash;
    } else {
      verdicts.push({
        index: frame.index,
        ok: false,
        expectedHash: recomputed,
        actualHash: frame.hash,
        reason: "Frame content hash mismatch — frame was modified",
      });
      allOk = false;
      if (firstBrokenIndex === null) firstBrokenIndex = frame.index;
      prevHash = frame.hash;
    }
  }

  // Recompute chain digest = SHA-256( hash0 || hash1 || ... || hashN )
  const recomputedDigest = await computeChainDigest(frames);

  return {
    valid: allOk && recomputedDigest === storedDigest,
    firstBrokenIndex,
    frames: verdicts,
    recomputedDigest,
    storedDigest,
    digestMatch: recomputedDigest === storedDigest,
  };
}

/**
 * Compare a freshly captured chain against a TRUSTED reference chain (e.g. the
 * exported chain of the authentic recording). The first frame whose hash
 * differs from the reference is where the video was modified. Because every
 * hash depends on all earlier frames, the first mismatch is the first edit.
 */
export async function verifyAgainstReference(
  frames: FrameRecord[],
  frameBytesFor: (index: number) => Uint8Array | null,
  reference: { frames: FrameRecord[]; chainDigest: string },
): Promise<VerificationResult> {
  // Internal integrity of the current chain (stored bytes vs stored hashes)
  const recomputedDigest = await computeChainDigest(frames);
  const self = await verifyChain(frames, frameBytesFor, recomputedDigest);

  const verdicts: FrameVerdict[] = [];
  let firstBrokenIndex: number | null = null;
  const total = Math.max(frames.length, reference.frames.length);

  for (let i = 0; i < total; i++) {
    const cur = frames[i];
    const ref = reference.frames[i];
    let verdict: FrameVerdict;

    if (cur && ref) {
      const selfV = self.frames[i];
      if (selfV && !selfV.ok) {
        verdict = { ...selfV };
      } else if (cur.hash !== ref.hash) {
        verdict = {
          index: i,
          ok: false,
          expectedHash: ref.hash,
          actualHash: cur.hash,
          reason:
            "Frame differs from the trusted reference — unauthorized modification",
        };
      } else {
        verdict = { index: i, ok: true, expectedHash: ref.hash, actualHash: cur.hash };
      }
    } else if (cur && !ref) {
      verdict = {
        index: i,
        ok: false,
        expectedHash: "",
        actualHash: cur.hash,
        reason: "Extra frame not present in the reference — video was extended",
      };
    } else {
      verdict = {
        index: i,
        ok: false,
        expectedHash: ref!.hash,
        actualHash: "",
        reason: "Frame missing — video was truncated or frames were removed",
      };
    }

    verdicts.push(verdict);
    if (!verdict.ok && firstBrokenIndex === null) firstBrokenIndex = i;
  }

  const digestMatch = recomputedDigest === reference.chainDigest;
  return {
    valid: firstBrokenIndex === null && digestMatch,
    firstBrokenIndex,
    frames: verdicts,
    recomputedDigest,
    storedDigest: reference.chainDigest,
    digestMatch,
  };
}

/**
 * Mean absolute RGB difference (0-255) between two RGBA frames, or null if the
 * frames cannot be compared.
 */
export function frameDifference(a: Uint8Array, b: Uint8Array): number | null {
  if (a.length !== b.length || a.length === 0) return null;
  let sum = 0;
  let n = 0;
  for (let p = 0; p + 3 < a.length; p += 4) {
    sum +=
      Math.abs(a[p] - b[p]) +
      Math.abs(a[p + 1] - b[p + 1]) +
      Math.abs(a[p + 2] - b[p + 2]);
    n += 3;
  }
  return n ? sum / n : null;
}

/** A change must be well above the typical change AND clearly visible. */
export function jumpThreshold(scores: number[], multiplier = 3, floor = 10): number {
  const sorted = [...scores].sort((x, y) => x - y);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return Math.max(median * multiplier, floor);
}

/**
 * Temporal-continuity check (no reference needed).
 *
 * A continuous stream, such as a circle gliding across the screen, changes
 * only a little from one frame to the next. Inserted or replaced footage
 * makes the picture jump. For every pair of consecutive frames we compute the
 * mean absolute RGB difference and flag pairs far above the typical change.
 * Returns the frames at which the jump happens (the first frame that differs).
 */
export function detectDiscontinuities(
  frames: FrameRecord[],
  frameBytesFor: (index: number) => Uint8Array | null,
): { index: number; score: number }[] {
  const diffs: { index: number; score: number }[] = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frameBytesFor(frames[i - 1].index);
    const b = frameBytesFor(frames[i].index);
    if (!a || !b) continue;
    const score = frameDifference(a, b);
    if (score !== null) diffs.push({ index: frames[i].index, score });
  }
  if (diffs.length < 3) return [];
  const threshold = jumpThreshold(diffs.map((d) => d.score));
  return diffs.filter((d) => d.score > threshold);
}

/** Merge continuity findings into a verification result. */
export function applyContinuityCheck(
  result: VerificationResult,
  frames: FrameRecord[],
  frameBytesFor: (index: number) => Uint8Array | null,
): VerificationResult {
  const hits = detectDiscontinuities(frames, frameBytesFor);
  if (hits.length === 0) return result;

  const verdicts = result.frames.map((v) => ({ ...v }));
  for (const h of hits) {
    const v = verdicts.find((x) => x.index === h.index);
    if (v && v.ok) {
      v.ok = false;
      v.reason =
        `Sudden visual discontinuity (change score ${h.score.toFixed(1)}) — ` +
        "footage was inserted or edited";
    }
  }
  const broken = verdicts.filter((v) => !v.ok).map((v) => v.index);
  return {
    ...result,
    frames: verdicts,
    firstBrokenIndex: broken.length ? Math.min(...broken) : null,
    valid: false,
  };
}

/** Compute the overall chain digest from a list of frame records. */
export async function computeChainDigest(frames: FrameRecord[]): Promise<string> {
  const allHashes = frames.map((f) => f.hash).join("");
  return sha256Hex(new TextEncoder().encode(allHashes));
}

/** Generate a short session id (no external deps). */
export function generateSessionId(): string {
  const arr = new Uint8Array(8);
  crypto.getRandomValues(arr);
  let id = "";
  for (let i = 0; i < arr.length; i++) {
    id += arr[i].toString(16).padStart(2, "0");
  }
  return `sess_${id}`;
}

/** Truncate a hex string for display. */
export function shortHash(hex: string, head = 12, tail = 8): string {
  if (hex.length <= head + tail) return hex;
  return `${hex.slice(0, head)}…${hex.slice(-tail)}`;
}
