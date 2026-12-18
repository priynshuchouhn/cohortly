"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Send } from "lucide-react";

/** The reply box under a conversation. Enter sends; Shift+Enter starts a new line. */
export function MessageBox({ to }: { to: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  // Land on the newest message, like any chat.
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, []);

  async function send() {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    const r = await fetch("/api/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to, body: text }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return void toast.error((await r?.json().catch(() => null))?.error ?? "Could not send that. Check your connection and try again.");
    setBody("");
    router.refresh();
  }

  return (
    <form className="msg-box" onSubmit={e => { e.preventDefault(); void send(); }}>
      <label className="sr-only" htmlFor="msg-body">Your message</label>
      <textarea id="msg-body" rows={2} maxLength={4000} placeholder="Write a message" value={body} onChange={e => setBody(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
      <button className="button" disabled={busy || !body.trim()}><Send size={16} aria-hidden="true" /> {busy ? "Sending…" : "Send"}</button>
      <div ref={end} />
    </form>
  );
}
