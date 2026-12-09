import { useRef } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  Upload,
  Loader2,
  FileWarning,
} from "lucide-react";
import type { VerificationResult } from "@/lib/hashchain";

interface VerifyPanelProps {
  verification: VerificationResult | null;
  verifying: boolean;
  onImport: (text: string) => void;
  onVerify: () => void;
  canVerify: boolean;
  onTamper: () => void;
  canTamper: boolean;
}

export function VerifyPanel({
  verification,
  verifying,
  onImport,
  onVerify,
  canVerify,
  onTamper,
  canTamper,
}: VerifyPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => onImport(String(reader.result));
    reader.readAsText(file);
  };

  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-5">
      <div className="flex items-center gap-2 mb-4">
        <ShieldCheck className="w-5 h-5 text-cyan-400" />
        <h2 className="text-lg font-semibold text-slate-100">Verification</h2>
      </div>

      {/* Status banner */}
      {verification ? (
        <div
          className={`rounded-xl p-4 mb-4 border ${
            verification.valid
              ? "border-emerald-500/40 bg-emerald-500/10"
              : "border-rose-500/50 bg-rose-500/10"
          }`}
        >
          <div className="flex items-center gap-3">
            {verification.valid ? (
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
            ) : (
              <ShieldAlert className="w-6 h-6 text-rose-400" />
            )}
            <div>
              <p
                className={`font-semibold ${
                  verification.valid ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {verification.valid
                  ? "Chain intact — no tampering detected"
                  : "Tampering detected — chain broken"}
              </p>
              {verification.firstBrokenIndex !== null && (
                <p className="text-xs text-rose-300/80 mt-0.5">
                  First broken frame: #{verification.firstBrokenIndex}
                  {verification.frames.find(
                    (v) => v.index === verification.firstBrokenIndex,
                  )?.reason
                    ? ` — ${
                        verification.frames.find(
                          (v) => v.index === verification.firstBrokenIndex,
                        )?.reason
                      }`
                    : ""}
                </p>
              )}
              <p className="text-xs text-slate-400 mt-0.5">
                Digest match:{" "}
                {verification.digestMatch ? "yes" : "no"}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-400 mb-4">
          Verify the current capture. It recomputes every SHA-256 link from the raw frame
          bytes, checks for sudden visual jumps, and flags the first modification. To check a
          video against its authentic original, import the original's exported chain first
          (Import Chain), then capture the suspect video and verify.
        </p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={onVerify}
          disabled={!canVerify || verifying}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500/90 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-900 font-medium text-sm transition-colors"
        >
          {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
          Verify Chain
        </button>

        <label className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-700/60 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-100 font-medium text-sm transition-colors cursor-pointer">
          <Upload className="w-4 h-4" />
          Import Chain
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />
        </label>

        <button
          onClick={onTamper}
          disabled={!canTamper}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed text-amber-300 border border-amber-500/40 font-medium text-sm transition-colors ml-auto"
        >
          <FileWarning className="w-4 h-4" />
          Simulate Tamper
        </button>
      </div>
    </div>
  );
}
