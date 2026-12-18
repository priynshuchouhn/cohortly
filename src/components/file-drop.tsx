"use client";
import { useId, useRef, useState } from "react";
import { FileSpreadsheet, UploadCloud, X } from "lucide-react";

const size = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/**
 * A drop area for one CSV file. It is a real file input underneath, so clicking, the keyboard
 * and screen readers all work; dragging a file onto it is an extra, not the only way.
 */
export function FileDrop({ onFile, busy, note, label = "CSV file" }: { onFile: (file?: File) => void; busy?: boolean; note?: string; label?: string }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState("");

  function take(next?: File) {
    setProblem("");
    if (next && !/\.csv$/i.test(next.name) && !/csv|excel|plain/.test(next.type)) {
      setProblem(`"${next.name}" is not a CSV file. In Excel or Google Sheets, use Save as or Download and pick CSV.`);
      return;
    }
    setFile(next ?? null);
    onFile(next);
  }

  function clear() {
    if (input.current) input.current.value = "";
    take(undefined);
  }

  return (
    <div className="file-drop-wrap">
      <span className="file-drop-label" id={`${id}-label`}>{label}<b className="req" aria-hidden="true">*</b></span>
      {file ? (
        <div className="file-chosen">
          <FileSpreadsheet aria-hidden="true" />
          <div><strong>{file.name}</strong><span>{size(file.size)}{note ? ` · ${note}` : ""}{busy ? " · checking…" : ""}</span></div>
          <button type="button" className="plain-button link" onClick={() => input.current?.click()} disabled={busy}>Replace</button>
          <button type="button" className="plain-button file-remove" onClick={clear} disabled={busy} aria-label={`Remove ${file.name}`}><X size={16} aria-hidden="true" /></button>
        </div>
      ) : (
        <label
          htmlFor={id}
          className={`file-drop${over ? " over" : ""}`}
          onDragOver={e => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
        >
          <UploadCloud aria-hidden="true" />
          <strong>{over ? "Drop the file to check it" : "Drag a CSV file here"}</strong>
          <span>or <u>choose a file</u> from your computer · up to 1 MB</span>
        </label>
      )}
      <input ref={input} id={id} className="file-drop-input" type="file" accept=".csv,text/csv" aria-labelledby={`${id}-label`} onChange={e => take(e.target.files?.[0])} />
      {problem && <p className="error" role="alert" style={{ margin: 0 }}>{problem}</p>}
    </div>
  );
}
