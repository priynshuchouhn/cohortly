"use client";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, Check, CheckCheck, Send } from "lucide-react";

type Note = { id: string; body: string; mine: boolean; at: string; sending?: boolean };
type Marks = { deliveredTo: string | null; readTo: string | null };

/** Sent, delivered or read, as a word with a tick so it never depends on colour alone. */
function Status({ at, marks }: { at: string; marks: Marks }) {
  const state = marks.readTo && at <= marks.readTo ? "Read" : marks.deliveredTo && at <= marks.deliveredTo ? "Delivered" : "Sent";
  const Icon = state === "Sent" ? Check : CheckCheck;
  return <em className={`chat-status ${state.toLowerCase()}`}><Icon size={14} aria-hidden="true" />{state}</em>;
}
const EVERY = 3_000;
// How often to repeat "I am typing" while the person keeps writing.
const TYPING_EVERY = 3_000;
const noop = () => () => {};

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
function dayLabel(d: Date) {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return "Today";
  if (dayKey(d) === dayKey(yesterday)) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
}
const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const initials = (name: string) => name.split(" ").filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join("");

/** One conversation. New notes from the other person appear on their own while it is open. */
export function Conversation({ other, initial, marks: firstMarks }: { other: { id: string; name: string; note?: string }; initial: Note[]; marks: Marks }) {
  const router = useRouter();
  const [notes, setNotes] = useState(initial);
  const [marks, setMarks] = useState(firstMarks);
  const [body, setBody] = useState("");
  const [typing, setTyping] = useState(false);
  const lastPing = useRef(0);
  // Dates are in the reader's own time zone, which the server does not know.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(initial.at(-1)?.at ?? null);

  useEffect(() => {
    const last = [...notes].reverse().find(n => !n.sending);
    if (last) latest.current = last.at;
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [notes, typing]);

  useEffect(() => {
    let stopped = false;
    async function tick() {
      if (document.visibilityState !== "visible") return;
      const since = latest.current ? `?since=${encodeURIComponent(latest.current)}` : "";
      const r = await fetch(`/api/messages/${other.id}${since}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok || stopped) return;
      const news: { notes: Note[]; marks: Marks; typing: boolean } = await r.json();
      setTyping(news.typing);
      setMarks(was => (was.deliveredTo === news.marks.deliveredTo && was.readTo === news.marks.readTo ? was : news.marks));
      const fresh = news.notes;
      if (!fresh.length) return;
      setNotes(list => { const have = new Set(list.map(n => n.id)); const add = fresh.filter(n => !have.has(n.id)); return add.length ? [...list, ...add] : list; });
      // The list on the left shows the last line of each conversation.
      if (fresh.some(n => !n.mine)) router.refresh();
    }
    const timer = setInterval(tick, EVERY);
    const onVisible = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [other.id, router]);

  function grow() {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  function typed(text: string) {
    setBody(text);
    grow();
    if (!text.trim() || Date.now() - lastPing.current < TYPING_EVERY) return;
    lastPing.current = Date.now();
    void fetch(`/api/messages/${other.id}/typing`, { method: "POST", keepalive: true }).catch(() => null);
  }

  async function send() {
    const text = body.trim();
    if (!text) return;
    const temp = `sending-${Date.now()}`;
    setNotes(list => [...list, { id: temp, body: text, mine: true, at: new Date().toISOString(), sending: true }]);
    setBody("");
    lastPing.current = 0;
    requestAnimationFrame(grow);
    const r = await fetch("/api/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: other.id, body: text }) }).catch(() => null);
    if (!r?.ok) {
      setNotes(list => list.filter(n => n.id !== temp));
      setBody(text);
      return void toast.error((await r?.json().catch(() => null))?.error ?? "Could not send that. Check your connection and try again.");
    }
    const saved: { id: string; at: string } = await r.json();
    setNotes(list => [...list.filter(n => n.id !== temp && n.id !== saved.id), { id: saved.id, body: text, mine: true, at: saved.at }]);
    router.refresh();
  }

  return (
    <div className="chat-talk">
      <header className="chat-head">
        <Link href="/messages" className="chat-back" aria-label="Back to all conversations"><ArrowLeft size={20} /></Link>
        <span className="chat-avatar" aria-hidden="true">{initials(other.name)}</span>
        <div><h2>{other.name}</h2><p>{typing ? <span className="chat-typing-word">typing…</span> : other.note ? `${other.note} · only the two of you can read this` : "Only the two of you can read this"}</p></div>
      </header>
      <div className="chat-notes" ref={scroller} role="log" aria-label={`Conversation with ${other.name}`} aria-live="polite">
        {notes.length === 0 && <p className="chat-empty">No messages yet. Say hello, or ask your question straight away.</p>}
        {ready && notes.map((n, i) => {
          const at = new Date(n.at);
          const before = notes[i - 1];
          const after = notes[i + 1];
          const newDay = !before || dayKey(new Date(before.at)) !== dayKey(at);
          // Notes from one person within a few minutes read as one group with a single time.
          const lastOfGroup = !after || after.mine !== n.mine || new Date(after.at).getTime() - at.getTime() > 5 * 60_000;
          return (
            <Fragment key={n.id}>
              {newDay && <div className="chat-day"><span>{dayLabel(at)}</span></div>}
              <div className={`chat-note${n.mine ? " mine" : ""}${lastOfGroup ? " last" : ""}`}>
                <p>{n.body}</p>
                {lastOfGroup && <span>{n.sending ? "Sending…" : <>{clock(at)}{n.mine && <> · <Status at={n.at} marks={marks} /></>}</>}</span>}
              </div>
            </Fragment>
          );
        })}
        {typing && <div className="chat-note chat-dots" role="status"><p><span className="sr-only">{other.name.split(" ")[0]} is typing</span><i /><i /><i /></p></div>}
      </div>
      <form className="chat-write" onSubmit={e => { e.preventDefault(); void send(); }}>
        <label className="sr-only" htmlFor="chat-body">Your message to {other.name}</label>
        <textarea id="chat-body" ref={field} rows={1} maxLength={4000} placeholder={`Message ${other.name.split(" ")[0]}`} value={body}
          onChange={e => typed(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <button className="button" disabled={!body.trim()} aria-label="Send message"><Send size={18} aria-hidden="true" /><span>Send</span></button>
      </form>
    </div>
  );
}
