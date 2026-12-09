/** Builds a self-contained, printable HTML tamper report. */

import {
  frameDifference,
  shortHash,
  type ChainManifest,
  type FrameRecord,
  type VerificationResult,
} from "./hashchain";
import { frameDataUrl, heatmapDataUrl } from "./frameImage";
import type { Finding, RiskBreakdown } from "./forensics";
import type { ReferenceStatus, SignatureStatus } from "./signing";

export interface ReportInput {
  manifest: ChainManifest | null;
  verification: VerificationResult;
  frames: FrameRecord[];
  getBytes: (index: number) => Uint8Array | null;
  width: number;
  height: number;
  signature: SignatureStatus | null;
  reference: ReferenceStatus | null;
  usedReference: boolean;
  aiFlags: number[];
  risk?: RiskBreakdown | null;
  findings?: Finding[];
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

const when = (t: number) => (t ? new Date(t).toLocaleString() : "—");

export function buildReportHtml(r: ReportInput): string {
  const v = r.verification;
  const bad = v.frames.filter((f) => !f.ok);
  const m = r.manifest;

  const sig = r.signature
    ? !r.signature.signed
      ? "Not signed"
      : r.signature.valid
        ? `Valid ECDSA P-256 signature (key ${r.signature.keyId})${r.signature.thisDevice ? ", this device" : ""}`
        : "INVALID signature"
    : "—";

  const evidence = bad
    .slice(0, 6)
    .map((f) => {
      const cur = r.getBytes(f.index);
      const prev = r.getBytes(f.index - 1);
      if (!cur) return "";
      const score = prev ? frameDifference(prev, cur) : null;
      return `
      <div class="ev">
        <h3>Frame #${f.index}${score !== null ? ` &middot; change score ${score.toFixed(1)}` : ""}</h3>
        <p class="why">${esc(f.reason ?? "")}</p>
        <div class="imgs">
          ${prev ? `<figure><img src="${frameDataUrl(prev, r.width, r.height)}"/><figcaption>Previous frame</figcaption></figure>` : ""}
          <figure><img src="${frameDataUrl(cur, r.width, r.height)}"/><figcaption>Flagged frame</figcaption></figure>
          ${prev ? `<figure><img src="${heatmapDataUrl(prev, cur, r.width, r.height)}"/><figcaption>Change heatmap</figcaption></figure>` : ""}
        </div>
      </div>`;
    })
    .join("");

  const rows = bad
    .map(
      (f) =>
        `<tr><td>#${f.index}</td><td>${esc(f.reason ?? "")}</td><td class="mono">${esc(shortHash(f.actualHash || "—"))}</td></tr>`,
    )
    .join("");

  return `<!doctype html>
<html><head><meta charset="utf-8"/><title>SentinelHash tamper report</title>
<style>
 body{font-family:system-ui,Segoe UI,Arial,sans-serif;color:#0f172a;max-width:900px;margin:32px auto;padding:0 20px}
 h1{margin:0 0 4px} .sub{color:#64748b;margin:0 0 20px}
 .verdict{padding:14px 18px;border-radius:10px;font-weight:600;font-size:18px;margin:16px 0}
 .bad{background:#fee2e2;color:#991b1b;border:1px solid #fca5a5}
 .ok{background:#dcfce7;color:#166534;border:1px solid #86efac}
 table{border-collapse:collapse;width:100%;margin:10px 0 22px;font-size:14px}
 td,th{border:1px solid #e2e8f0;padding:6px 10px;text-align:left;vertical-align:top}
 th{background:#f1f5f9;width:34%} .mono{font-family:ui-monospace,Consolas,monospace;font-size:12px}
 .ev{border:1px solid #e2e8f0;border-radius:10px;padding:12px 16px;margin:14px 0;page-break-inside:avoid}
 .ev h3{margin:0 0 4px} .why{color:#b91c1c;margin:0 0 10px}
 .imgs{display:flex;gap:10px;flex-wrap:wrap} figure{margin:0}
 img{width:250px;max-width:100%;border:1px solid #cbd5e1;border-radius:6px} figcaption{font-size:12px;color:#64748b;text-align:center}
</style></head><body>
<h1>SentinelHash &mdash; Tamper Report</h1>
<p class="sub">Generated ${esc(new Date().toLocaleString())}</p>
<div class="verdict ${v.valid ? "ok" : "bad"}">${
    v.valid
      ? "Chain intact &mdash; no tampering detected"
      : `Tampering detected &mdash; first broken frame #${v.firstBrokenIndex}`
  }</div>
<table>
 <tr><th>Session</th><td class="mono">${esc(m?.sessionId ?? "—")}</td></tr>
 <tr><th>Source</th><td>${esc(m?.source ?? "—")} &middot; ${r.width}&times;${r.height} &middot; every ${m?.intervalMs ?? "—"} ms</td></tr>
 <tr><th>Captured</th><td>${esc(when(m?.startedAt ?? 0))} &rarr; ${esc(when(m?.endedAt ?? 0))}</td></tr>
 <tr><th>Frames</th><td>${r.frames.length} captured, ${bad.length} flagged</td></tr>
 <tr><th>Chain digest (SHA-256)</th><td class="mono">${esc(v.recomputedDigest)}</td></tr>
 <tr><th>Digest matches ${r.usedReference ? "trusted reference" : "recorded value"}</th><td>${v.digestMatch ? "Yes" : "No"}</td></tr>
 <tr><th>Compared against reference</th><td>${r.usedReference ? `Yes (${r.reference?.frameCount ?? "?"} reference frames)` : "No"}</td></tr>
 <tr><th>Manifest signature</th><td>${esc(sig)}</td></tr>
 <tr><th>Forensic risk score</th><td>${r.risk ? `${r.risk.score}/100 (${r.risk.level}) &mdash; ${esc(r.risk.reasons.join("; "))}` : "not run"}</td></tr>
 <tr><th>Forensic findings</th><td>${r.findings?.length ? r.findings.map((f) => `#${f.index} ${esc(f.kind)}`).join(", ") : "none / not run"}</td></tr>
 <tr><th>AI scene-break flags</th><td>${r.aiFlags.length ? r.aiFlags.map((i) => "#" + i).join(", ") : "none / not run"}</td></tr>
</table>
${bad.length ? `<h2>Flagged frames</h2><table><tr><th>Frame</th><th>Reason</th><th>Recorded hash</th></tr>${rows}</table>` : ""}
${evidence ? `<h2>Evidence</h2>${evidence}` : ""}
</body></html>`;
}
