"use client";
import { useId, useRef, useState } from "react";
import { FileText, UploadCloud, X } from "lucide-react";

const MAX_BYTES = 8 * 1024 * 1024;
const size = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/**
 * A drop area for one file. The file is uploaded as soon as it is chosen or dropped, and its id is carried
 * to the form in a hidden input. It is a real file input underneath, so clicking and the keyboard work too.
 */
export function FileField({ name, kind, accept, label }: { name: string; kind: "RESOURCE" | "AUDIO"; accept?: string; label: string }) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [id, setId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const allowed = accept?.split(",").map(a => a.trim().toLowerCase()).filter(a => a.startsWith("."));

  async function upload(next?: File) {
    setId("");
    setProblem("");
    setStatus("");
    setFile(null);
    if (!next) return;
    // The picker filters by type, but a dropped file can be anything, so both are checked here.
    if (allowed?.length && !allowed.some(ext => next.name.toLowerCase().endsWith(ext))) return setProblem(`"${next.name}" is not an accepted type. Use ${allowed.join(", ")}.`);
    if (next.size > MAX_BYTES) return setProblem(`"${next.name}" is ${size(next.size)}. Files can be at most 8 MB.`);
    setFile(next);
    setBusy(true);
    setStatus("uploading…");
    const data = new FormData();
    data.set("file", next);
    data.set("kind", kind);
    try {
      const r = await fetch("/api/uploads", { method: "POST", body: data });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) { setFile(null); return setProblem(json.error || "Upload failed. Try again."); }
      setId(json.id);
      setStatus("uploaded");
    } catch {
      setFile(null);
      setProblem("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    if (input.current) input.current.value = "";
    void upload(undefined);
  }

  return (
    <div className="file-drop-wrap">
      <span className="file-drop-label" id={`${inputId}-label`}>{label}</span>
      {file ? (
        <div className="file-chosen">
          <FileText aria-hidden="true" />
          <div><strong>{file.name}</strong><span role="status">{size(file.size)} · {status}</span></div>
          <button type="button" className="plain-button link" onClick={() => input.current?.click()} disabled={busy}>Replace</button>
          <button type="button" className="plain-button file-remove" onClick={clear} disabled={busy} aria-label={`Remove ${file.name}`}><X size={16} aria-hidden="true" /></button>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          className={`file-drop${over ? " over" : ""}`}
          onDragOver={e => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files?.[0]); }}
        >
          <UploadCloud aria-hidden="true" />
          <strong>{over ? "Drop the file to upload it" : "Drag a file here"}</strong>
          <span>or <u>choose a file</u> from your computer · up to 8 MB</span>
        </label>
      )}
      <input ref={input} id={inputId} className="file-drop-input" type="file" accept={accept} aria-labelledby={`${inputId}-label`} onChange={e => upload(e.target.files?.[0])} />
      <input type="hidden" name={name} value={id} readOnly />
      {problem && <p className="error" role="alert" style={{ margin: 0 }}>{problem}</p>}
    </div>
  );
}
