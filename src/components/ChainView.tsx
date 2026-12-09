import { useEffect, useRef } from "react";
import { Link2, ShieldCheck, ShieldAlert, Download } from "lucide-react";
import { shortHash, type FrameRecord, type VerificationResult } from "@/lib/hashchain";

interface ChainViewProps {
  frames: FrameRecord[];
  verification: VerificationResult | null;
}

export function ChainView({ frames, verification }: ChainViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [frames.length]);

  const verdictFor = (idx: number) =>
    verification?.frames.find((v) => v.index === idx);

  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-5 flex flex-col h-full">
      <div className="flex items-center gap-2 mb-3">
        <Link2 className="w-5 h-5 text-cyan-400" />
        <h2 className="text-lg font-semibold text-slate-100">Hash Chain</h2>
        <span className="ml-auto text-xs text-slate-400">
          {frames.length} frame{frames.length !== 1 ? "s" : ""}
        </span>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto space-y-1.5 min-h-[200px] max-h-[420px] pr-1"
      >
        {frames.length === 0 && (
          <p className="text-sm text-slate-500 text-center py-10">
            Captured frames will appear here as a linked hash chain.
          </p>
        )}
        {frames.map((f) => {
          const v = verdictFor(f.index);
          const status = v ? (v.ok ? "ok" : "bad") : "idle";
          return (
            <div
              key={f.index}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-mono border transition-colors ${
                status === "ok"
                  ? "border-emerald-500/40 bg-emerald-500/5"
                  : status === "bad"
                    ? "border-rose-500/50 bg-rose-500/10"
                    : "border-slate-700/40 bg-slate-800/40"
              }`}
            >
              <span className="text-slate-500 w-8 shrink-0">#{f.index}</span>
              {status === "ok" ? (
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : status === "bad" ? (
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <Link2 className="w-4 h-4 text-slate-600 shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <div className="text-slate-200 truncate">
                  {shortHash(f.hash)}
                </div>
                <div className="text-slate-500 truncate">
                  prev: {shortHash(f.prevHash, 8, 6)}
                </div>
              </div>
              {v?.reason && (
                <span className="text-rose-300 text-[10px] shrink-0 max-w-[120px] truncate">
                  {v.reason}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface ExportBarProps {
  onExport: () => void;
  disabled: boolean;
  frameCount: number;
}

export function ExportBar({ onExport, disabled, frameCount }: ExportBarProps) {
  return (
    <button
      onClick={onExport}
      disabled={disabled || frameCount === 0}
      className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-700/60 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-100 font-medium text-sm transition-colors"
    >
      <Download className="w-4 h-4" />
      Export Chain ({frameCount})
    </button>
  );
}
