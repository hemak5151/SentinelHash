import { Video, Upload, Camera, Square, Loader2 } from "lucide-react";

interface VideoPanelProps {
  source: "webcam" | "file" | null;
  capturing: boolean;
  videoRef: React.RefObject<HTMLVideoElement>;
  onStartWebcam: () => void;
  onUploadFile: (file: File) => void;
  onStartCapture: () => void;
  onStopCapture: () => void;
  loading: boolean;
}

export function VideoPanel({
  source,
  capturing,
  videoRef,
  onStartWebcam,
  onUploadFile,
  onStartCapture,
  onStopCapture,
  loading,
}: VideoPanelProps) {
  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-5">
      <div className="flex items-center gap-2 mb-4">
        <Video className="w-5 h-5 text-cyan-400" />
        <h2 className="text-lg font-semibold text-slate-100">Video Source</h2>
        <span
          className={`ml-auto text-xs px-2.5 py-1 rounded-full font-medium ${
            capturing
              ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
              : source
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                : "bg-slate-700/40 text-slate-400 border border-slate-600/40"
          }`}
        >
          {capturing ? "CAPTURING" : source ? "READY" : "IDLE"}
        </span>
      </div>

      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-700/50">
        <video
          ref={videoRef}
          className="w-full h-full object-cover"
          playsInline
          muted
        />
        {!source && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 gap-2">
            <Camera className="w-10 h-10 opacity-50" />
            <p className="text-sm">No video source selected</p>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={onStartWebcam}
          disabled={capturing || loading}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500/90 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-900 font-medium text-sm transition-colors"
        >
          <Camera className="w-4 h-4" />
          Use Webcam
        </button>

        <label className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-700/60 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-100 font-medium text-sm transition-colors cursor-pointer">
          <Upload className="w-4 h-4" />
          Upload Video
          <input
            type="file"
            accept="video/*"
            className="hidden"
            disabled={capturing || loading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
              e.target.value = "";
            }}
          />
        </label>

        {!capturing ? (
          <button
            onClick={onStartCapture}
            disabled={!source || loading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500/90 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-900 font-medium text-sm transition-colors ml-auto"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Start Capture
          </button>
        ) : (
          <button
            onClick={onStopCapture}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-500/90 hover:bg-rose-400 text-white font-medium text-sm transition-colors ml-auto"
          >
            <Square className="w-4 h-4" />
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
