"use client";

import { useState } from "react";
import { ActionLabel } from "@/components/action-icon";
import { ask } from "./confirm";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import type { Thread } from "@/lib/engage";

type Props = { targetType: "ASSIGNMENT" | "SESSION"; targetId: string; threads: Thread[]; canModerate: boolean };

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong");
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Questions and answers attached to an assignment or session, visible to its cohort. */
export function Discussion({ targetType, targetId, threads, canModerate }: Props) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    try { await work(); toast.success(done); router.refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Something went wrong"); }
    finally { setBusy(false); }
  }
  const post = (body: string, parentId?: string) => call("/api/discussions", "POST", { targetType, targetId, body, parentId });
  const remove = async (id: string) => { if (await ask("Remove this post?", { danger: true, confirmLabel: "Remove" })) run(() => call(`/api/discussions/${id}`, "DELETE"), "Post removed"); };

  const head = (p: { id: string; author: string; staff: boolean; mine: boolean; createdAt: string }) => (
    <div className="post-head">
      <strong>{p.author}</strong>{p.staff && <span className="pill blue">staff</span>}<span suppressHydrationWarning>{when(p.createdAt)}</span>
      {(p.mine || canModerate) && <button type="button" className="plain-button row-link" onClick={() => remove(p.id)}>Remove</button>}
    </div>
  );

  return (
    <div>
      {threads.length === 0 && <p className="prose" style={{ margin: "0 0 14px" }}>No questions yet. Ask the first one.</p>}
      {threads.map(t => (
        <div className="thread" key={t.id}>
          {head(t)}
          <p className="post-body">{t.body}</p>
          {t.replies.length > 0 && <div className="replies">{t.replies.map(r => <div key={r.id}>{head(r)}<p className="post-body">{r.body}</p></div>)}</div>}
          {replyTo === t.id ? (
            <form className="inline-form" onSubmit={e => { e.preventDefault(); run(async () => { await post(reply, t.id); setReply(""); setReplyTo(null); }, "Reply posted"); }}>
              <textarea autoFocus rows={2} value={reply} minLength={2} maxLength={4000} required aria-label="Your reply" onChange={e => setReply(e.target.value)} />
              <div className="row-actions" style={{ marginTop: 0 }}>
                <button className="button small" disabled={busy}><ActionLabel label="Reply" /></button>
                <button type="button" className="button secondary small" onClick={() => setReplyTo(null)}>Cancel</button>
              </div>
            </form>
          ) : (
            <button type="button" className="plain-button row-link" style={{ marginTop: 8, fontSize: 13 }} onClick={() => { setReplyTo(t.id); setReply(""); }}>Reply</button>
          )}
        </div>
      ))}
      <form className="inline-form" onSubmit={e => { e.preventDefault(); run(async () => { await post(question); setQuestion(""); }, "Question posted"); }}>
        <textarea rows={3} value={question} minLength={2} maxLength={4000} required placeholder="Ask a question. Share your approach, not full solutions." aria-label="Ask a question" onChange={e => setQuestion(e.target.value)} />
        <div><button className="button" disabled={busy}><ActionLabel label="Post question" /></button></div>
      </form>
    </div>
  );
}
