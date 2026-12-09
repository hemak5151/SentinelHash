import { Brain, Loader2 } from "lucide-react";
import { AI_FLOOR, aiFlagged, type AiScore } from "@/lib/ai";

interface AiPanelProps {
  canRun: boolean;
  running: boolean;
  progress: { done: number; total: number } | null;
  scores: AiScore[] | null;
  error: string | null;
  sensitivity: number;
  onSensitivity: (v: number) => void;
  onRun: () => void;
}

export function AiPanel({
  canRun,
  running,
  progress,
  scores,
  error,
  sensitivity,
  onSensitivity,
  onRun,
}: AiPanelProps) {
  const flagged = scores ? aiFlagged(scores, sensitivity) : [];
  const flaggedSet = new Set(flagged.map((f) => f.index));
  const max = scores ? Math.max(0.0001, ...scores.map((s) => s.score)) : 1;

  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-5">
      <div className="flex items-center gap-2 mb-3">
        <Brain className="w-5 h-5 text-violet-400" />
        <h2 className="text-lg font-semibold text-slate-100">AI Scene Analysis</h2>
      </div>
      <p className="text-xs text-slate-400 mb-3">
        A small neural network (MobileNet, running in your browser) turns each frame into a
        feature vector. A sudden jump between neighbouring frames means the scene changed,
        for example inserted footage. The first run downloads the model.
      </p>

      <button
        onClick={onRun}
        disabled={!canRun || running}
        className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-violet-500/90 hover:bg-violet-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-900 font-medium text-sm transition-colors"
      >
        {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
        {running
          ? progress
            ? `Analysing ${progress.done}/${progress.total}…`
            : "Loading model…"
          : "Run AI Analysis"}
      </button>

      {error && <p className="text-xs text-rose-300 mt-3">{error}</p>}

      {scores && (
        <div className="mt-4">
          <label className="flex items-center gap-3 text-xs text-slate-400">
            Sensitivity
            <input
              type="range"
              min={1.5}
              max={8}
              step={0.5}
              value={sensitivity}
              onChange={(e) => onSensitivity(Number(e.target.value))}
              className="flex-1 accent-violet-400"
            />
            <span className="font-mono w-16 text-right">
              {sensitivity <= 3 ? "high" : sensitivity <= 5 ? "medium" : "low"}
            </span>
          </label>

          <p
            className={`text-sm font-medium mt-3 ${
              flagged.length ? "text-violet-300" : "text-emerald-300"
            }`}
          >
            {flagged.length
              ? `Scene break at frame${flagged.length > 1 ? "s" : ""} ${flagged
                  .map((f) => "#" + f.index)
                  .join(", ")}`
              : "No scene breaks found"}
          </p>

          <div className="mt-3 flex items-end gap-[2px] h-16">
            {scores.map((s) => (
              <div
                key={s.index}
                title={`#${s.index}: ${s.score.toFixed(3)}`}
                className={`flex-1 min-w-[2px] rounded-sm ${
                  flaggedSet.has(s.index) ? "bg-violet-400" : "bg-slate-600"
                }`}
                style={{ height: `${Math.max(4, (s.score / max) * 100)}%` }}
              />
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Change between consecutive frames (min flag level {AI_FLOOR}). Tall violet bars are flagged.
          </p>
        </div>
      )}
    </div>
  );
}
