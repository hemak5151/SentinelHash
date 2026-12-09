import { Activity, Hash, Clock, Gauge } from "lucide-react";
import type { ChainManifest } from "@/lib/hashchain";
import { shortHash } from "@/lib/hashchain";

interface StatsBarProps {
  manifest: ChainManifest | null;
  frameCount: number;
  capturing: boolean;
}

function Stat({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <div className="rounded-xl border border-slate-700/50 bg-slate-900/60 px-4 py-3 flex items-center gap-3">
      <span className={accent}>{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
        <p className="text-sm font-mono text-slate-200 truncate">{value}</p>
      </div>
    </div>
  );
}

export function StatsBar({ manifest, frameCount, capturing }: StatsBarProps) {
  const duration = manifest
    ? ((manifest.endedAt - manifest.startedAt) / 1000).toFixed(1) + "s"
    : capturing
      ? "live"
      : "—";

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <Stat
        icon={<Activity className="w-4 h-4" />}
        label="Frames"
        value={String(frameCount)}
        accent="text-cyan-400"
      />
      <Stat
        icon={<Hash className="w-4 h-4" />}
        label="Chain Digest"
        value={manifest ? shortHash(manifest.chainDigest, 10, 6) : "—"}
        accent="text-emerald-400"
      />
      <Stat
        icon={<Clock className="w-4 h-4" />}
        label="Duration"
        value={duration}
        accent="text-amber-400"
      />
      <Stat
        icon={<Gauge className="w-4 h-4" />}
        label="Interval"
        value={manifest ? `${manifest.intervalMs}ms` : "—"}
        accent="text-violet-400"
      />
    </div>
  );
}
