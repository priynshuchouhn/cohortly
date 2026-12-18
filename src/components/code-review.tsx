"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

export type LineComment = { id: string; line: number; text: string; author: string };

/** Code with line numbers. Comments sit under the line they refer to; staff click a line number to add one. */
export function CodeReview({ submissionId, versionId, code, comments, canComment }: { submissionId: string; versionId: string; code: string; comments: LineComment[]; canComment: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = code.split("\n");

  async function save(line: number) {
    setBusy(true);
    try {
      const res = await fetch(`/api/submissions/${submissionId}/comments`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ versionId, line, text }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save the comment");
      toast.success(`Comment added on line ${line}`);
      setOpen(null);
      setText("");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the comment");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="code-review">
      {lines.map((content, index) => {
        const line = index + 1;
        const here = comments.filter(c => c.line === line);
        return (
          <div key={line}>
            <div className={`code-line${here.length ? " has-comment" : ""}`}>
              {canComment
                ? <button type="button" className="line-no" title={`Comment on line ${line}`} aria-label={`Comment on line ${line}`} onClick={() => { setOpen(open === line ? null : line); setText(""); }}>{line}</button>
                : <span className="line-no">{line}</span>}
              <code>{content || " "}</code>
            </div>
            {here.map(c => <div className="line-comment" key={c.id}><strong>{c.author}</strong>{c.text}</div>)}
            {open === line && (
              <div className="line-comment editing">
                <textarea autoFocus rows={2} value={text} maxLength={2000} placeholder={`Comment on line ${line}`} aria-label={`Comment on line ${line}`} onChange={e => setText(e.target.value)} />
                <div className="row-actions">
                  <button type="button" className="button" disabled={busy || !text.trim()} onClick={() => save(line)}>{busy ? "Saving…" : "Add comment"}</button>
                  <button type="button" className="button secondary" onClick={() => setOpen(null)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
