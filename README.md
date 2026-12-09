<<<<<<< HEAD
# SentinelHash — Tamper-Evident Video Stream Integrity

A software-based system that detects unauthorized modifications in live video
streams by generating **SHA-256 cryptographic hashes** for individual video
frames and linking them into a **tamper-evident hash chain**.

## Problem Statement

Detect unauthorized modifications in live video streams by:

1. Generating SHA-256 cryptographic hashes for individual video frames.
2. Linking the hashes into a tamper-evident chain so any modification,
   reordering, or removal of a frame is detectable.

## How It Works

### Hash Chain Construction

Each captured frame's raw RGBA pixel bytes (from an HTML canvas) are hashed
using the browser-native **Web Crypto API** (`crypto.subtle.digest("SHA-256")`).
The hash for each frame is computed over the **previous frame's hash concatenated
with the current frame's bytes**, creating a linked chain:

```
frame[0].hash = SHA256( "0"×64  ‖  frame[0].bytes )
frame[n].hash = SHA256( frame[n-1].hash  ‖  frame[n].bytes )
```

The first frame links to a genesis hash of 64 zero-characters.

### Chain Digest

An overall chain digest is computed as:

```
digest = SHA256( frame[0].hash ‖ frame[1].hash ‖ … ‖ frame[N].hash )
```

This provides a single fingerprint for the entire session.

### Tamper Detection (Verification)

Verification recomputes every hash link from the stored frame bytes and
compares against the recorded hashes:

- If a frame's pixels were modified → its recomputed hash won't match the
  stored hash → chain breaks at that frame.
- If a frame was removed or reordered → the `prevHash` linkage check fails.
- The first broken frame index is reported.

### Why It's Tamper-Evident

Because each frame's hash depends on the previous frame's hash, modifying any
frame breaks not just that frame's hash but every subsequent hash in the chain.
An attacker cannot modify a single frame without recomputing the entire chain
from that point forward — and the chain digest won't match.

## Dependencies — NONE (beyond the base project)

This system deliberately uses **only native browser APIs**:

| Capability | Native API Used |
|---|---|
| SHA-256 hashing | `crypto.subtle.digest("SHA-256")` — Web Crypto API |
| Webcam access | `navigator.mediaDevices.getUserMedia()` |
| Frame extraction | `HTMLCanvasElement.getContext("2d").drawImage()` + `getImageData()` |
| Video file playback | `HTMLVideoElement` |
| Random session IDs | `crypto.getRandomValues()` |

No external crypto, media, or camera libraries are installed. The only npm
dependencies are the existing project ones: `react`, `react-dom`, `lucide-react`
(icons), and `@supabase/supabase-js`.

## File Structure

```
src/
├── lib/
│   ├── forensics.ts    # Replay / freeze / timing / noise detectors + risk score
│   ├── ai.ts           # MobileNet embeddings + object labels
│   ├── hashchain.ts    # Core crypto: SHA-256, linked hash, chain digest, verification
│   └── capture.ts      # Frame capture: webcam + video file via native browser APIs
├── components/
│   ├── VideoPanel.tsx  # Video source selection + capture controls
│   ├── ChainView.tsx   # Live hash chain display + export button
│   ├── VerifyPanel.tsx # Verification controls + tamper simulation
│   └── StatsBar.tsx    # Session statistics display
├── App.tsx             # Main application — wires all flows together
└── index.css           # Tailwind entry
```

## New: AI & Forensics (v2)

| Feature | Where | What it does |
|---|---|---|
| AI object labels | `lib/ai.ts` | MobileNet names the main object in every frame; a change of subject is flagged |
| Replay detector | `lib/forensics.ts` | 64-bit perceptual hash (dHash) finds footage that repeats an earlier clip |
| Frozen-frame detector | `lib/forensics.ts` | Finds feeds that stop changing (looped / paused video) |
| Timing analysis | `lib/forensics.ts` | Finds gaps in webcam capture timestamps (dropped frames) |
| Noise consistency | `lib/forensics.ts` | Finds frames where a region has different sensor noise (local edits) |
| Risk score 0-100 | `components/ForensicsPanel.tsx` | Combines chain, signature, AI and detector results with plain-language reasons |

Use it: capture, click **Verify Chain**, **Run AI Analysis**, then **Run Forensic Scan**.
The score and findings are included in the downloaded report.

## Procedure to Run

### Prerequisites

- Node.js 18+ and npm installed on your machine.
- A webcam (optional — you can also use an uploaded video file).
- A modern browser (Chrome, Firefox, Edge, Safari) that supports the Web Crypto
  API. **Chrome/Edge recommended** for webcam access over localhost.

### Step 1 — Install Dependencies

```bash
npm install
```

This installs only the pre-existing lightweight packages (React, Vite, Tailwind,
lucide-react). No heavy media/crypto libraries are added.

### Step 2 — Start the Development Server

```bash
npm run dev
```

Vite will print a local URL, typically:

```
  ➜  Local:   http://localhost:5173/
```

Open that URL in your browser.

> **Webcam note:** Browsers require HTTPS or `localhost` to access the camera.
> The Vite dev server runs on `localhost`, so webcam access will work. If you
> deploy this, use HTTPS.

### Step 3 — Capture a Video Stream

1. Click **"Use Webcam"** to start your camera, OR click **"Upload Video"** to
   load a video file (`.mp4`, `.webm`, etc.).
2. You'll see the live video preview.
3. Click **"Start Capture"** to begin hash-chain generation. Frames are captured
   every 500ms (configurable in `App.tsx` via `CAPTURE_INTERVAL_MS`).
4. The hash chain builds live in the right panel — each frame shows its SHA-256
   hash and the previous frame's hash it links to.
5. Click **"Stop"** to finish. The chain digest and session manifest are computed.

### Step 4 — Verify Integrity

1. Click **"Verify Chain"**. The system recomputes every SHA-256 link from the
   stored frame bytes and checks them against the recorded hashes.
2. If the chain is intact, you'll see a green **"Chain intact"** banner and every
   frame shows a green shield.
3. The chain digest is compared against the stored digest for an additional
   integrity check.

### Step 5 — Simulate Tampering

1. After capturing at least 2 frames and stopping, click **"Simulate Tamper"**.
2. The system corrupts frame #1's pixel bytes and stored hash, then auto-verifies.
3. You'll see a red **"Tampering detected"** banner identifying frame #1 as the
   first broken link, with a red shield on that frame.

### Step 6 — Export / Import a Chain

- **Export:** Click **"Export Chain"** to download a JSON file containing the
  manifest (session metadata, chain digest, frame count) and all frame records
  (hashes, prevHashes, timestamps).
- **Import:** Click **"Import Chain"** to load a previously exported JSON file.
  Note: exports contain hash records but not raw frame bytes (they would be very
  large), so imported chains can be inspected but full byte-level verification
  requires a live session.

## Configuration

Edit the constants at the top of `src/App.tsx`:

```typescript
const CAPTURE_WIDTH = 320;       // frame width in pixels
const CAPTURE_HEIGHT = 240;      // frame height in pixels
const CAPTURE_INTERVAL_MS = 500; // ms between frame captures
```

Smaller frames / longer intervals = fewer bytes hashed per frame and lighter
CPU usage. Larger frames / shorter intervals = higher fidelity but more memory.

## Build for Production

```bash
npm run build      # outputs to dist/
npm run preview    # serves the production build locally
```

## Technical Notes

- **SHA-256 is computed over raw RGBA pixel bytes** (4 bytes/pixel), not a
  compressed encoding. This ensures any pixel-level modification is detected.
- The Web Crypto API (`crypto.subtle`) performs hashing in the browser's native
  C++ crypto implementation — fast and standards-compliant.
- Frame bytes are stored in memory (`Uint8Array` in a `Map`) for live
  verification. For production use with long streams, you'd persist frames to
  storage (e.g., Supabase) and verify on retrieval.
- The hash chain is conceptually similar to a blockchain's block linking but
  without proof-of-work — the goal is tamper **evidence**, not consensus.
=======
# SentinelHash
SentinelHash – A real-time video integrity monitoring system that uses SHA-256 cryptographic hashing and hash chaining to detect frame-level video tampering and maintain tamper-evident video evidence. Built using React, TypeScript, Vite, and the Web Crypto API.
>>>>>>> 3686a45207d2eb30d523d314d6673e4e26d10293
