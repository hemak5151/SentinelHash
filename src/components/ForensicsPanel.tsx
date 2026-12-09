import { Radar, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import type { Finding, RiskBreakdown } from "@/lib/forensics";
import type { AiLabel } from "@/lib/ai";
import { labelChanges, smoothLabels } from "@/lib/ai";

interface Props {
  risk: RiskBreakdown | null;
  findings: Finding[];
  labels: AiLabel[] | null;
  canRun: boolean;
  onRun: () => void;
  onSelect: (i: number) => void;
}

export function ForensicsPanel({
  risk,
  findings,
  labels,
  canRun,
  onRun,
  onSelect,
}: Props) {
  const tone =
    risk?.level === "high"
      ? "text-rose-300 border-rose-500/50 bg-rose-500/10"
      : risk?.level === "medium"
        ? "text-amber-300 border-amber-500/50 bg-amber-500/10"
        : "text-emerald-300 border-emerald-500/40 bg-emerald-500/10";
  const changes = labels ? labelChanges(labels) : [];
  const smooth = labels ? smoothLabels(labels) : [];
  const dominant = (() => {
    if (!labels || labels.length === 0) return null;
    const n = new Map<string, number>();
    smooth.forEach((l) => n.set(l.label, (n.get(l.label) ?? 0) + 1));
    const [name, count] = [...n.entries()].sort((a, b) => b[1] - a[1])[0];
    return { name, pct: Math.round((count / smooth.length) * 100) };
  })();

  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-5">
      <div className="flex items-center gap-2 mb-3">
        <Radar className="w-5 h-5 text-fuchsia-400" />
        <h2 className="text-lg font-semibold text-slate-100">
          Forensic Risk Score
        </h2>
      </div>
      <p className="text-xs text-slate-400 mb-3">
        Combines the hash chain, signature, AI scene analysis and four offline
        detectors: replayed footage, frozen frames, timing gaps and uneven
        sensor noise.
      </p>
      <button
        onClick={onRun}
        disabled={!canRun}
        className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-fuchsia-500/90 hover:bg-fuchsia-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-900 font-medium text-sm transition-colors"
      >
        <Radar className="w-4 h-4" />
        Run Forensic Scan
      </button>

      {risk && (
        <div className={`mt-4 rounded-xl border p-4 ${tone}`}>
          <div className="flex items-center gap-3">
            {risk.level === "high" ? (
              <ShieldAlert className="w-6 h-6" />
            ) : risk.level === "medium" ? (
              <ShieldQuestion className="w-6 h-6" />
            ) : (
              <ShieldCheck className="w-6 h-6" />
            )}
            <div>
              <p className="text-2xl font-bold leading-none">
                {risk.score}
                <span className="text-sm font-medium">/100</span>
              </p>
              <p className="text-xs uppercase tracking-wider mt-1">
                {risk.level} risk
              </p>
            </div>
          </div>
          <ul className="mt-3 text-xs space-y-1 list-disc list-inside">
            {risk.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {findings.length > 0 && (
        <div className="mt-4 space-y-1.5 max-h-48 overflow-y-auto pr-1">
          {findings.map((f, i) => (
            <button
              key={i}
              onClick={() => onSelect(f.index)}
              className="w-full text-left rounded-lg border border-slate-700/50 bg-slate-800/40 hover:bg-slate-800 px-3 py-2 text-xs"
            >
              <span className="font-mono text-fuchsia-300">#{f.index}</span>{" "}
              <span className="uppercase text-slate-500">{f.kind}</span>
              <span className="block text-slate-300">{f.detail}</span>
            </button>
          ))}
        </div>
      )}

      {labels && dominant && (
        <div className="mt-4">
          <p className="text-xs text-slate-500 mb-1">
            Main object recognised by the AI
          </p>
          <p className="text-sm text-slate-200">
            <span className="font-semibold text-fuchsia-300">
              {dominant.name}
            </span>{" "}
            in {dominant.pct}% of frames
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Occasional one-off mislabels are smoothed out. Only a lasting change
            of subject is reported.
          </p>
          {changes.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {changes.map((l) => (
                <button
                  key={l.index}
                  onClick={() => onSelect(l.index)}
                  className="rounded-full bg-violet-500/20 border border-violet-500/40 px-2 py-0.5 text-[11px] text-violet-200 hover:bg-violet-500/30"
                >
                  Subject changed at #{l.index} →{" "}
                  {smooth.find((s) => s.index === l.index)?.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-emerald-300 mt-2">
              No lasting subject change found
            </p>
          )}
        </div>
      )}
    </div>
  );
}
