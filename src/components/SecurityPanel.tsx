import { KeyRound, ShieldCheck, ShieldAlert, ShieldQuestion } from "lucide-react";
import type { ReferenceStatus, SignatureStatus } from "@/lib/signing";

interface SecurityPanelProps {
  current: SignatureStatus | null;
  reference: ReferenceStatus | null;
}

export function SecurityPanel({ current, reference }: SecurityPanelProps) {
  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-5">
      <div className="flex items-center gap-2 mb-3">
        <KeyRound className="w-5 h-5 text-amber-400" />
        <h2 className="text-lg font-semibold text-slate-100">Signature</h2>
      </div>
      <p className="text-xs text-slate-400 mb-3">
        The chain digest is signed with an ECDSA P-256 key stored on this device. Someone who
        edits frames and recomputes every hash still cannot forge the signature.
      </p>

      <Row title="This capture" status={current} empty="Capture a video to sign it." />
      <Row
        title="Imported reference"
        status={reference?.signature ?? null}
        empty="No reference chain imported."
        extra={
          reference
            ? reference.digestOk
              ? `${reference.frameCount} frames, hashes match the signed digest`
              : `${reference.frameCount} frames, hashes do NOT match the digest: file was modified`
            : undefined
        }
        extraBad={reference ? !reference.digestOk : false}
      />
    </div>
  );
}

function Row({
  title,
  status,
  empty,
  extra,
  extraBad,
}: {
  title: string;
  status: SignatureStatus | null;
  empty: string;
  extra?: string;
  extraBad?: boolean;
}) {
  let icon = <ShieldQuestion className="w-4 h-4 text-slate-500" />;
  let text = empty;
  let tone = "text-slate-400";

  if (status) {
    if (!status.signed) {
      text = "Not signed";
      tone = "text-amber-300";
    } else if (!status.valid) {
      icon = <ShieldAlert className="w-4 h-4 text-rose-400" />;
      text = "INVALID signature: data was changed after signing";
      tone = "text-rose-300";
    } else {
      icon = <ShieldCheck className="w-4 h-4 text-emerald-400" />;
      text = `Valid · key ${status.keyId}${status.thisDevice ? " (this device)" : " (another device)"}`;
      tone = "text-emerald-300";
    }
  }

  return (
    <div className="flex items-start gap-2 py-1.5">
      <span className="mt-0.5">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{title}</p>
        <p className={`text-sm ${tone}`}>{text}</p>
        {extra && <p className={`text-xs ${extraBad ? "text-rose-300" : "text-slate-400"}`}>{extra}</p>}
      </div>
    </div>
  );
}
