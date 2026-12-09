import { Rows3 } from "lucide-react";
import type { FrameRecord, VerificationResult } from "@/lib/hashchain";

interface TimelineProps {
  frames: FrameRecord[];
  verification: VerificationResult | null;
  aiFlags: Set<number>;
  selected: number | null;
  onSelect: (index: number) => void;
}

export function Timeline({ frames, verification, aiFlags, selected, onSelect }: TimelineProps) {
  const verdictFor = (idx: number) => verification?.frames.find((v) => v.index === idx);

  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-5">
      <div className="flex items-center gap-2 mb-3">
        <Rows3 className="w-5 h-5 text-cyan-400" />
        <h2 className="text-lg font-semibold text-slate-100">Frame Timeline</h2>
        <span className="ml-auto flex items-center gap-3 text-[11px] text-slate-400">
          <Legend color="bg-slate-600" label="unverified" />
          <Legend color="bg-emerald-500" label="intact" />
          <Legend color="bg-rose-500" label="tampered" />
          <Legend color="bg-violet-400" label="AI flag" />
        </span>
      </div>

      {frames.length === 0 ? (
        <p className="text-sm text-slate-500 py-4 text-center">
          One cell per captured frame will appear here.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {frames.map((f) => {
            const v = verdictFor(f.index);
            const color = v ? (v.ok ? "bg-emerald-500/80" : "bg-rose-500") : "bg-slate-600";
            return (
              <button
                key={f.index}
                onClick={() => onSelect(f.index)}
                title={`#${f.index}${v?.reason ? " — " + v.reason : ""}${aiFlags.has(f.index) ? " (AI flag)" : ""}`}
                className={`relative h-7 w-3.5 rounded-sm ${color} transition-transform hover:scale-110 ${
                  selected === f.index ? "ring-2 ring-white" : ""
                }`}
              >
                {aiFlags.has(f.index) && (
                  <span className="absolute -top-1 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-violet-400" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`inline-block h-2.5 w-2.5 rounded-sm ${color}`} />
      {label}
    </span>
  );
}
