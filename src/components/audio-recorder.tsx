"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

const MAX_SECONDS = 180;

/** Records a spoken explanation in the browser, uploads it, and carries its id to the form. */
export function AudioRecorder({ name, required }: { name: string; required?: boolean }) {
  const [state, setState] = useState<"idle" | "recording" | "uploading" | "ready" | "error">("idle");
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState("");
  const [id, setId] = useState("");
  const [preview, setPreview] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const stop = () => { clearInterval(timer.current); if (recorder.current?.state === "recording") recorder.current.stop(); };
  useEffect(() => () => { clearInterval(timer.current); recorder.current?.stream.getTracks().forEach(t => t.stop()); }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function start() {
    setMessage("");
    setId("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setState("error");
      return setMessage("This browser cannot record audio.");
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      recorder.current = rec;
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        setPreview(URL.createObjectURL(blob));
        setState("uploading");
        const data = new FormData();
        data.set("file", new File([blob], "explanation", { type: blob.type }));
        data.set("kind", "AUDIO");
        try {
          const r = await fetch("/api/uploads", { method: "POST", body: data });
          const json = await r.json().catch(() => ({}));
          if (!r.ok) { setState("error"); return setMessage(json.error || "Upload failed. Record again."); }
          setId(json.id);
          setState("ready");
        } catch {
          setState("error");
          setMessage("Could not reach the server. Record again.");
        }
      };
      rec.start();
      setSeconds(0);
      setState("recording");
      timer.current = setInterval(() => setSeconds(s => { if (s + 1 >= MAX_SECONDS) stop(); return s + 1; }), 1000);
    } catch {
      setState("error");
      setMessage("Microphone access was blocked. Allow it in your browser and try again.");
    }
  }

  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className="field">
      <span>Spoken explanation {!required && <span className="optional">optional</span>}</span>
      <input type="hidden" name={name} value={id} readOnly />
      <div className="recorder">
        {state === "recording" ? (
          <button type="button" className="button" onClick={stop}><Square size={14} /> Stop · {clock}</button>
        ) : (
          <button type="button" className="button secondary" onClick={start} disabled={state === "uploading"}><Mic size={14} /> {id ? "Record again" : "Record"}</button>
        )}
        {preview && state !== "recording" && <audio controls src={preview} />}
      </div>
      <span className="metric-note" role="status">
        {state === "uploading" ? "Uploading…" : state === "ready" ? "Recording attached." : message || `Up to ${MAX_SECONDS / 60} minutes. Explain your approach as you would to a classmate.`}
      </span>
    </div>
  );
}
