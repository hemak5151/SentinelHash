import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, FileText, Fingerprint, Info, Zap } from "lucide-react";
import { VideoPanel } from "@/components/VideoPanel";
import { ChainView, ExportBar } from "@/components/ChainView";
import { VerifyPanel } from "@/components/VerifyPanel";
import { StatsBar } from "@/components/StatsBar";
import { Timeline } from "@/components/Timeline";
import { FrameInspector } from "@/components/FrameInspector";
import { AiPanel } from "@/components/AiPanel";
import { SecurityPanel } from "@/components/SecurityPanel";
import { aiFlagged, computeAiScores, type AiLabel, type AiScore } from "@/lib/ai";
import { ForensicsPanel } from "@/components/ForensicsPanel";
import {
  computeRisk,
  detectNoiseAnomalies,
  detectRepeats,
  detectTimingAnomalies,
  type Finding,
  type RiskBreakdown,
} from "@/lib/forensics";
import {
  checkManifestSignature,
  signManifest,
  type ReferenceStatus,
  type SignatureStatus,
} from "@/lib/signing";
import { buildReportHtml } from "@/lib/report";
import {
  FrameCapture,
  startWebcam,
  stopStream,
  loadVideoFile,
  type CaptureSource,
} from "@/lib/capture";
import {
  computeChainDigest,
  computeLinkedHash,
  generateSessionId,
  genesisHash,
  verifyChain,
  verifyAgainstReference,
  applyContinuityCheck,
  frameDifference,
  jumpThreshold,
  type ChainManifest,
  type FrameRecord,
  type VerificationResult,
} from "@/lib/hashchain";

const CAPTURE_WIDTH = 320;
const CAPTURE_HEIGHT = 240;
// Lower = more frames from the same video (500 -> ~2 fps, 200 -> ~5 fps)
const CAPTURE_INTERVAL_MS = 200;

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const captureRef = useRef<FrameCapture | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // frameRecord[i] = FrameRecord; frameBytes[i] = raw RGBA Uint8Array
  const [frameRecords, setFrameRecords] = useState<FrameRecord[]>([]);
  const frameRecordsRef = useRef<FrameRecord[]>([]);
  const frameBytesRef = useRef<Map<number, Uint8Array>>(new Map());

  const [source, setSource] = useState<CaptureSource | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [manifest, setManifest] = useState<ChainManifest | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const sessionStartRef = useRef<number>(0);
  // Frames already tampered with in this session (prevents re-flipping the
  // same bytes, which could undo an earlier tamper)
  const tamperedRef = useRef<Set<number>>(new Set());
  // Trusted reference chain (imported from the authentic recording)
  const referenceRef = useRef<{ frames: FrameRecord[]; manifest: ChainManifest } | null>(null);
  const [referenceStatus, setReferenceStatus] = useState<ReferenceStatus | null>(null);
  const [signatureStatus, setSignatureStatus] = useState<SignatureStatus | null>(null);

  // Real-time alert while capturing
  const liveScoresRef = useRef<number[]>([]);
  const [liveAlert, setLiveAlert] = useState<{ index: number; score: number; count: number } | null>(null);

  // Timeline / inspector selection
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null);

  // AI scene analysis
  const [aiScores, setAiScores] = useState<AiScore[] | null>(null);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiProgress, setAiProgress] = useState<{ done: number; total: number } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSensitivity, setAiSensitivity] = useState(3);
  const [aiLabels, setAiLabels] = useState<AiLabel[] | null>(null);

  // Forensic scan
  const [findings, setFindings] = useState<Finding[]>([]);
  const [risk, setRisk] = useState<RiskBreakdown | null>(null);

  const appendFrame = useCallback((rec: FrameRecord, bytes: Uint8Array) => {
    // Real-time check: compare with the previous frame as it arrives
    const prev = frameBytesRef.current.get(rec.index - 1);
    if (prev) {
      const score = frameDifference(prev, bytes);
      if (score !== null) {
        const scores = liveScoresRef.current;
        if (scores.length >= 3 && score > jumpThreshold(scores)) {
          setLiveAlert((a) =>
            a ? { ...a, count: a.count + 1 } : { index: rec.index, score, count: 1 },
          );
        }
        scores.push(score);
      }
    }
    frameRecordsRef.current = [...frameRecordsRef.current, rec];
    frameBytesRef.current.set(rec.index, bytes);
    setFrameRecords(frameRecordsRef.current);
  }, []);

  const handleStartWebcam = async () => {
    setLoading(true);
    setVerification(null);
    try {
      if (!videoRef.current) return;
      const stream = await startWebcam(videoRef.current, CAPTURE_WIDTH, CAPTURE_HEIGHT);
      streamRef.current = stream;
      setSource("webcam");
    } catch (e) {
      alert("Could not access webcam: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setLoading(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    setLoading(true);
    setVerification(null);
    try {
      if (!videoRef.current) return;
      await loadVideoFile(videoRef.current, file);
      setSource("file");
    } catch (e) {
      alert("Could not load video: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setLoading(false);
    }
  };

  const resetChain = () => {
    frameRecordsRef.current = [];
    frameBytesRef.current = new Map();
    tamperedRef.current = new Set();
    liveScoresRef.current = [];
    setLiveAlert(null);
    setSelectedFrame(null);
    setSignatureStatus(null);
    setAiScores(null);
    setAiLabels(null);
    setFindings([]);
    setRisk(null);
    setAiError(null);
    setFrameRecords([]);
    setManifest(null);
    setVerification(null);
  };

  const handleStartCapture = async () => {
    const video = videoRef.current;
    if (!video) return;
    resetChain();
    sessionStartRef.current = Date.now();

    // Uploaded files are captured by seeking to exact timestamps (see capture.ts)

    const capture = new FrameCapture({
      source: source ?? "webcam",
      videoEl: source === "file" ? video : undefined,
      stream: source === "webcam" ? streamRef.current : null,
      width: CAPTURE_WIDTH,
      height: CAPTURE_HEIGHT,
      intervalMs: CAPTURE_INTERVAL_MS,
      onFrame: appendFrame,
      onComplete: async () => {
        await finalizeCapture(source ?? "webcam");
        captureRef.current = null;
        setCapturing(false);
      },
      onError: (err) => {
        alert("Capture error: " + err.message);
        setCapturing(false);
      },
    });
    captureRef.current = capture;
    capture.start();
    setCapturing(true);
  };

  // Builds the manifest (incl. chain digest) once capture has fully stopped.
  const finalizeCapture = async (src: CaptureSource) => {
    const records = frameRecordsRef.current;
    if (records.length === 0) return;
    const digest = await computeChainDigest(records);
    const m: ChainManifest = {
      sessionId: generateSessionId(),
      startedAt: sessionStartRef.current,
      endedAt: Date.now(),
      genesisHash: genesisHash(),
      frameCount: records.length,
      chainDigest: digest,
      source: src,
      width: CAPTURE_WIDTH,
      height: CAPTURE_HEIGHT,
      intervalMs: CAPTURE_INTERVAL_MS,
    };
    // Sign the manifest with this device's ECDSA key (falls back to unsigned)
    let finalManifest = m;
    try {
      finalManifest = await signManifest(m);
    } catch (e) {
      console.warn("Signing failed, continuing unsigned:", e);
    }
    setManifest(finalManifest);
    setSignatureStatus(await checkManifestSignature(finalManifest));
  };

  const handleStopCapture = () => {
    // stop() waits for in-flight hashes, then fires onComplete -> finalizeCapture
    captureRef.current?.stop();
  };

  const handleVerify = async () => {
    setVerifying(true);
    try {
      const records = frameRecordsRef.current;
      const getBytes = (idx: number) => frameBytesRef.current.get(idx) ?? null;
      const ref = referenceRef.current;
      const base = ref
        ? // A trusted reference is loaded: compare this video against it
          await verifyAgainstReference(records, getBytes, {
            frames: ref.frames,
            chainDigest: ref.manifest.chainDigest,
          })
        : await verifyChain(records, getBytes, manifest?.chainDigest ?? "");
      // Also flag sudden visual jumps (inserted / replaced footage)
      const result = applyContinuityCheck(base, records, getBytes);
      setVerification(result);
    } finally {
      setVerifying(false);
    }
  };

  const handleExport = () => {
    const records = frameRecordsRef.current;
    if (!manifest || records.length === 0) return;
    const payload = {
      manifest,
      frames: records,
      exportedAt: Date.now(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hashchain_${manifest.sessionId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Import = load a TRUSTED reference chain (exported from the authentic
  // recording). The next Verify compares the captured video against it.
  const handleImport = async (text: string) => {
    try {
      const parsed = JSON.parse(text);
      if (!parsed.manifest || !Array.isArray(parsed.frames)) {
        throw new Error("Invalid chain file");
      }
      const refFrames = parsed.frames as FrameRecord[];
      const refManifest = parsed.manifest as ChainManifest;

      // Is the reference file itself intact? (hashes vs digest, plus signature)
      const digestOk = (await computeChainDigest(refFrames)) === refManifest.chainDigest;
      const signature = await checkManifestSignature(refManifest);

      referenceRef.current = { frames: refFrames, manifest: refManifest };
      setReferenceStatus({ frameCount: refFrames.length, signature, digestOk });
      setVerification(null);

      const warnings: string[] = [];
      if (!digestOk) warnings.push("The hashes in this file do not match its chain digest: the file was modified.");
      if (signature.signed && !signature.valid) warnings.push("The signature is INVALID: the file was changed after signing.");
      if (!signature.signed) warnings.push("This reference is not signed, so it cannot be authenticated.");

      alert(
        `Reference chain loaded (${refFrames.length} frames).\n\n` +
          (warnings.length ? "WARNING:\n- " + warnings.join("\n- ") + "\n\n" : "") +
          "Now upload the video you want to check, click Start Capture, then Verify Chain.",
      );
    } catch (e) {
      alert("Could not import: " + (e instanceof Error ? e.message : String(e)));
    }
  };

  const handleTamper = async () => {
    const records = frameRecordsRef.current;
    if (records.length < 2) return;

    // Pick a random frame that has not been tampered with yet
    const candidates = records.filter((r) => !tamperedRef.current.has(r.index));
    if (candidates.length === 0) {
      alert("All frames are already tampered. Start a new capture for a clean chain.");
      return;
    }
    const rec = candidates[Math.floor(Math.random() * candidates.length)];

    const original = frameBytesRef.current.get(rec.index);
    if (!original || original.length === 0) {
      alert(`No stored bytes for frame #${rec.index}, so it cannot be tampered.`);
      return;
    }

    // Modify 64 bytes in the middle of the frame (+1 each, never undone by a
    // repeat click). The stored hash is untouched, so the verifier must catch
    // the change by recomputing SHA-256.
    const tampered = new Uint8Array(original);
    const mid = Math.floor(tampered.length / 2);
    for (let i = mid; i < Math.min(mid + 64, tampered.length); i++) {
      tampered[i] = (tampered[i] + 1) & 0xff;
    }
    frameBytesRef.current.set(rec.index, tampered);
    tamperedRef.current.add(rec.index);

    // Diagnostic: does the modified frame really hash differently?
    const recomputed = await computeLinkedHash(rec.prevHash, tampered);
    console.log(
      `[tamper] frame #${rec.index} modified; hash changed: ${recomputed !== rec.hash}`,
    );

    setVerification(null);
    setVerifying(true);
    try {
      const result = await verifyChain(
        records,
        (idx) => frameBytesRef.current.get(idx) ?? null,
        manifest?.chainDigest ?? "",
      );
      console.log("[tamper] verifyChain result:", result);
      setVerification(result);
    } finally {
      setVerifying(false);
    }
  };

  // After Verify, jump the inspector to the first broken frame
  useEffect(() => {
    if (verification && verification.firstBrokenIndex !== null) {
      setSelectedFrame(verification.firstBrokenIndex);
    }
  }, [verification]);

  const getBytes = (idx: number) => frameBytesRef.current.get(idx) ?? null;
  const aiFlagSet = new Set(aiScores ? aiFlagged(aiScores, aiSensitivity).map((f) => f.index) : []);

  const handleRunAi = async () => {
    setAiRunning(true);
    setAiError(null);
    setAiProgress(null);
    try {
      const scores = await computeAiScores(
        frameRecordsRef.current,
        getBytes,
        CAPTURE_WIDTH,
        CAPTURE_HEIGHT,
        (done, total) => setAiProgress({ done, total }),
      );
      setAiScores(scores.scores);
      setAiLabels(scores.labels);
    } catch (e) {
      setAiError(
        "AI analysis failed (the model is downloaded on first use, so an internet connection is needed): " +
          (e instanceof Error ? e.message : String(e)),
      );
    } finally {
      setAiRunning(false);
      setAiProgress(null);
    }
  };

  const handleForensics = () => {
    const records = frameRecordsRef.current;
    const found: Finding[] = [
      ...detectRepeats(records, getBytes, CAPTURE_WIDTH, CAPTURE_HEIGHT),
      ...(manifest?.source === "webcam" ? detectTimingAnomalies(records, CAPTURE_INTERVAL_MS) : []),
      ...detectNoiseAnomalies(records, getBytes, CAPTURE_WIDTH, CAPTURE_HEIGHT),
    ].sort((a, b) => a.index - b.index);
    setFindings(found);
    setRisk(
      computeRisk({
        verification,
        signatureOk: signatureStatus?.signed ? signatureStatus.valid : null,
        aiFlagCount: aiFlagSet.size,
        findings: found,
        frameCount: records.length,
      }),
    );
  };

  const handleReport = () => {
    if (!verification) return;
    const html = buildReportHtml({
      manifest,
      verification,
      frames: frameRecordsRef.current,
      getBytes,
      width: CAPTURE_WIDTH,
      height: CAPTURE_HEIGHT,
      signature: signatureStatus,
      reference: referenceStatus,
      usedReference: referenceRef.current !== null,
      aiFlags: [...aiFlagSet].sort((a, b) => a - b),
      risk,
      findings,
    });
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tamper_report_${manifest?.sessionId ?? "session"}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    return () => {
      captureRef.current?.stop();
      stopStream(streamRef.current);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Background accent */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl" />
      </div>

      <div className="relative max-w-6xl mx-auto px-4 py-8 md:py-12">
        {/* Header */}
        <header className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-500 flex items-center justify-center">
              <Fingerprint className="w-6 h-6 text-slate-900" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
                SentinelHash
              </h1>
              <p className="text-sm text-slate-400">
                Tamper-evident video stream integrity via SHA-256 hash chains
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2 mt-4 rounded-xl border border-slate-700/40 bg-slate-900/40 p-3 text-xs text-slate-400">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-cyan-400" />
            <p>
              Each video frame's raw pixel bytes are hashed with SHA-256 and
              linked to the previous frame's hash, forming a chain. Modifying,
              reordering, or removing any frame breaks the chain at that point
              and every subsequent hash fails to verify. Uses only native browser
              cryptography (Web Crypto API) — no external crypto libraries.
            </p>
          </div>
        </header>

        {/* Stats */}
        <div className="mb-6">
          <StatsBar manifest={manifest} frameCount={frameRecords.length} capturing={capturing} />
        </div>

        {/* Real-time alert */}
        {liveAlert && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-rose-500/50 bg-rose-500/10 px-4 py-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-rose-300">
                Possible tampering detected {capturing ? "live" : "during capture"}
              </p>
              <p className="text-xs text-rose-300/80 mt-0.5">
                Sudden visual jump at frame #{liveAlert.index} (change score {liveAlert.score.toFixed(1)})
                {liveAlert.count > 1 ? ` · ${liveAlert.count} jumps so far` : ""}. Click Verify Chain for the full result.
              </p>
            </div>
          </div>
        )}

        {/* Main grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
          <VideoPanel
            source={source}
            capturing={capturing}
            videoRef={videoRef}
            onStartWebcam={handleStartWebcam}
            onUploadFile={handleUploadFile}
            onStartCapture={handleStartCapture}
            onStopCapture={handleStopCapture}
            loading={loading}
          />
          <ChainView frames={frameRecords} verification={verification} />
        </div>

        {/* Verify + Export */}
        <div className="grid grid-cols-1 gap-5 mb-5">
          <VerifyPanel
            verification={verification}
            verifying={verifying}
            onImport={handleImport}
            onVerify={handleVerify}
            canVerify={frameRecords.length > 0 && !capturing}
            onTamper={handleTamper}
            canTamper={frameRecords.length >= 2 && !capturing}
          />
        </div>

        {/* Timeline */}
        <div className="mb-5">
          <Timeline
            frames={frameRecords}
            verification={verification}
            aiFlags={aiFlagSet}
            selected={selectedFrame}
            onSelect={setSelectedFrame}
          />
        </div>

        {/* Inspector + AI + signature */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
          <FrameInspector
            index={selectedFrame}
            getBytes={getBytes}
            width={CAPTURE_WIDTH}
            height={CAPTURE_HEIGHT}
            verdict={verification?.frames.find((v) => v.index === selectedFrame)}
          />
          <div className="space-y-5">
            <AiPanel
              canRun={frameRecords.length >= 4 && !capturing}
              running={aiRunning}
              progress={aiProgress}
              scores={aiScores}
              error={aiError}
              sensitivity={aiSensitivity}
              onSensitivity={setAiSensitivity}
              onRun={handleRunAi}
            />
            <ForensicsPanel
              risk={risk}
              findings={findings}
              labels={aiLabels}
              canRun={frameRecords.length >= 4 && !capturing}
              onRun={handleForensics}
              onSelect={setSelectedFrame}
            />
            <SecurityPanel current={signatureStatus} reference={referenceStatus} />
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 mb-8">
          <button
            onClick={handleReport}
            disabled={!verification || capturing}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-700/60 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-100 font-medium text-sm transition-colors"
          >
            <FileText className="w-4 h-4" />
            Download Report
          </button>
          <ExportBar onExport={handleExport} disabled={capturing} frameCount={frameRecords.length} />
        </div>

        {/* How it works */}
        <section className="rounded-2xl border border-slate-700/60 bg-slate-900/40 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-semibold">How It Works</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-4 text-sm">
            <div className="space-y-1.5">
              <p className="font-semibold text-cyan-300">1. Capture</p>
              <p className="text-slate-400">
                Frames are grabbed from your webcam or an uploaded video at a
                fixed interval. Each frame's raw RGBA pixel bytes become the
                hashed payload.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-emerald-300">2. Chain</p>
              <p className="text-slate-400">
                Each frame hash is computed as SHA-256(prevHash ‖ frameBytes).
                The first frame links to a genesis hash of all zeros. This
                makes every frame dependent on all prior frames.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-amber-300">3. Verify</p>
              <p className="text-slate-400">
                Verification recomputes every link from the stored frame bytes
                and compares against the recorded hashes. The first mismatch
                pinpoints where tampering occurred.
              </p>
            </div>
          </div>
          <div className="mt-4 rounded-lg bg-slate-800/50 p-3 font-mono text-xs text-slate-300 overflow-x-auto">
            <p className="text-slate-500">// Hash chain formula</p>
            <p>frame[0].hash = SHA256( "0"×64 ‖ frame[0].bytes )</p>
            <p>frame[n].hash = SHA256( frame[n-1].hash ‖ frame[n].bytes )</p>
            <p className="text-slate-500 mt-1">// Chain digest</p>
            <p>digest = SHA256( frame[0].hash ‖ frame[1].hash ‖ … ‖ frame[N].hash )</p>
          </div>
        </section>

        <footer className="mt-8 text-center text-xs text-slate-600">
          SentinelHash — built with native Web Crypto API · SHA-256 · no external crypto dependencies
        </footer>
      </div>
    </div>
  );
}
