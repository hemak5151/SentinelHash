import { useEffect, useRef } from "react";
import { ScanSearch } from "lucide-react";
import { frameDifference, type FrameVerdict } from "@/lib/hashchain";
import { drawFrame, drawImageData, heatmapImageData } from "@/lib/frameImage";

interface FrameInspectorProps {
  index: number | null;
  getBytes: (index: number) => Uint8Array | null;
  width: number;
  height: number;
  verdict?: FrameVerdict;
}

export function FrameInspector({ index, getBytes, width, height, verdict }: FrameInspectorProps) {
  const prevRef = useRef<HTMLCanvasElement>(null);
  const curRef = useRef<HTMLCanvasElement>(null);
  const heatRef = useRef<HTMLCanvasElement>(null);

  const cur = index !== null ? getBytes(index) : null;
  const prev = index !== null && index > 0 ? getBytes(index - 1) : null;
  const score = cur && prev ? frameDifference(prev, cur) : null;

  useEffect(() => {
    if (cur && curRef.current) drawFrame(curRef.current, cur, width, height);
    if (prev && prevRef.current) drawFrame(prevRef.current, prev, width, height);
    if (cur && prev && heatRef.current) {
      drawImageData(heatRef.current, heatmapImageData(prev, cur, width, height));
    }
  });

  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-5">
      <div className="flex items-center gap-2 mb-3">
        <ScanSearch className="w-5 h-5 text-cyan-400" />
        <h2 className="text-lg font-semibold text-slate-100">Frame Inspector</h2>
        {index !== null && (
          <span className="ml-auto text-xs font-mono text-slate-400">
            frame #{index}
            {score !== null ? ` · change ${score.toFixed(1)}` : ""}
          </span>
        )}
      </div>

      {!cur ? (
        <p className="text-sm text-slate-500 py-6 text-center">
          Click a cell in the timeline to inspect a frame. After Verify, the first
          tampered frame opens automatically with a heatmap of what changed.
        </p>
      ) : (
        <>
          {verdict && !verdict.ok && verdict.reason && (
            <p className="text-xs text-rose-300 mb-3">{verdict.reason}</p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Shot label="Previous frame" canvasRef={prevRef} empty={!prev} />
            <Shot label="Selected frame" canvasRef={curRef} />
            <Shot label="Change heatmap" canvasRef={heatRef} empty={!prev} />
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            Red areas in the heatmap are pixels that differ from the previous frame.
          </p>
        </>
      )}
    </div>
  );
}

function Shot({
  label,
  canvasRef,
  empty,
}: {
  label: string;
  canvasRef: React.RefObject<HTMLCanvasElement>;
  empty?: boolean;
}) {
  return (
    <div>
      {empty ? (
        <div className="aspect-[4/3] rounded-md border border-slate-700/50 bg-slate-800/40 flex items-center justify-center text-[11px] text-slate-500">
          none
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className="w-full aspect-[4/3] rounded-md border border-slate-700/50 bg-black"
        />
      )}
      <p className="text-[11px] text-slate-400 text-center mt-1">{label}</p>
    </div>
  );
}
