"use client";
import { useState } from "react";

/** Uploads the chosen file straight away and carries its id to the form in a hidden input. */
export function FileField({ name, kind, accept, label }: { name: string; kind: "RESOURCE" | "AUDIO"; accept?: string; label: string }) {
  const [id, setId] = useState("");
  const [status, setStatus] = useState("");

  async function upload(file?: File) {
    setId("");
    if (!file) return setStatus("");
    setStatus("Uploading…");
    const data = new FormData();
    data.set("file", file);
    data.set("kind", kind);
    try {
      const r = await fetch("/api/uploads", { method: "POST", body: data });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return setStatus(json.error || "Upload failed.");
      setId(json.id);
      setStatus(`Uploaded ${file.name}`);
    } catch {
      setStatus("Could not reach the server.");
    }
  }

  return (
    <label className="field">{label}
      <input type="file" accept={accept} onChange={e => upload(e.target.files?.[0])} />
      <input type="hidden" name={name} value={id} readOnly />
      {status && <span className="metric-note" role="status">{status}</span>}
    </label>
  );
}
