"use client";
import { useEffect, useState } from "react";
import { ActionLabel } from "@/components/action-icon";
import Link from "next/link";
import toast from "react-hot-toast";
import { ArrowLeft, ArrowRight, BookOpen, Check, ClipboardList, Coffee, PencilLine, Play, Settings2, Square, Trash2, Users } from "lucide-react";
import type { Counts, FocusView, Kind, Pick, Status, StudyTaskView } from "@/lib/study";

type Room = { tasks: StudyTaskView[]; counts: Counts; focus: FocusView };
/** What the timer is doing: a focus block the server knows about, or a break that lives only on this page. */
type Run = { phase: "focus" | "break"; endsAt: number; total: number; taskId: string | null };

const FOCUS = [15, 25, 45];
const BREAK = [5, 10, 15];
const COLUMNS: { status: Status; title: string; empty: string }[] = [
  { status: "TODO", title: "To do", empty: "Nothing planned. Add a task above." },
  { status: "DOING", title: "Doing", empty: "Start a timer on a task and it moves here." },
  { status: "DONE", title: "Done", empty: "Finished tasks from the last two weeks show here." },
];
const KINDS: Record<Kind, { label: string; plural: string; Icon: typeof BookOpen }> = {
  TASK: { label: "Own task", plural: "Own tasks", Icon: PencilLine },
  ASSIGNMENT: { label: "Assignment", plural: "Assignments", Icon: ClipboardList },
  NOTES: { label: "Notes", plural: "Notes", Icon: BookOpen },
};
const ORDER: Status[] = ["TODO", "DOING", "DONE"];
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
const spent = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const json = { "content-type": "application/json" };

/** A system notification, for when the page is in another tab or behind another app. */
function notify(title: string, body: string) {
  try {
    if (document.visibilityState !== "visible" && "Notification" in window && Notification.permission === "granted") new Notification(title, { body, tag: "cohortly-study" });
  } catch { /* some phones only allow these from an installed app */ }
}

function chime() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.8);
  } catch { /* sound is a nicety */ }
}

export function StudyRoom({ initial, picks }: { initial: Room; picks: { assignments: Pick[]; notes: Pick[] } }) {
  const [tasks, setTasks] = useState(initial.tasks);
  const [counts, setCounts] = useState(initial.counts);
  const [run, setRun] = useState<Run | null>(initial.focus ? { phase: "focus", endsAt: initial.focus.endsAt, total: initial.focus.minutes * 60_000, taskId: initial.focus.taskId } : null);
  const [now, setNow] = useState(0);
  const [focusMin, setFocusMin] = useState(initial.focus?.minutes ?? 25);
  const [breakMin, setBreakMin] = useState(5);
  const [chosen, setChosen] = useState<string>(initial.focus?.taskId ?? "");
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("TASK");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dragOver, setDragOver] = useState<Status | null>(null);

  async function load() {
    const r = await fetch("/api/study", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const room: Room = await r.json();
    setTasks(room.tasks);
    setCounts(room.counts);
  }
  async function send(url: string, method: string, body?: unknown) {
    const r = await fetch(url, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
    if (!r?.ok) { toast.error((await r?.json().catch(() => null))?.error ?? "Could not save. Try again."); return null; }
    return r.json();
  }

  // The others-studying counts and the board stay fresh while the tab is in view.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 20_000);
    return () => clearInterval(t);
  }, []);

  // The countdown. When a block runs out it hands over: focus to break, break to idle.
  useEffect(() => {
    if (!run) { document.title = "Study room · Cohortly"; return; }
    const tick = () => {
      const t = Date.now();
      setNow(t);
      document.title = `${clock(run.endsAt - t)} ${run.phase === "focus" ? "Focus" : "Break"} · Cohortly`;
      if (t < run.endsAt) return;
      clearInterval(timer);
      chime();
      if (run.phase === "focus") {
        void fetch("/api/study/focus", { method: "DELETE" }).then(load);
        toast.success(`Focus block done. Take ${breakMin} minutes off.`);
        notify("Focus block done", `Take ${breakMin} minutes off.`);
        setRun({ phase: "break", endsAt: t + breakMin * 60_000, total: breakMin * 60_000, taskId: run.taskId });
      } else {
        toast("Break over. Ready for another block?");
        notify("Break over", "Ready for another focus block?");
        setRun(null);
      }
    };
    const timer = setInterval(tick, 500);
    tick();
    return () => clearInterval(timer);
  }, [run, breakMin]);

  async function start(taskId: string | null) {
    // Asked once, on the first Start, so the end of a block can reach a student who has switched tabs.
    try { if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission(); } catch { /* not supported */ }
    setBusy(true);
    const f = await send("/api/study/focus", "POST", { taskId, minutes: focusMin });
    setBusy(false);
    if (!f) return;
    setChosen(taskId ?? "");
    setNow(Date.now());
    setRun({ phase: "focus", endsAt: f.endsAt, total: f.minutes * 60_000, taskId: f.taskId });
    void load();
  }
  async function stop() {
    if (run?.phase === "focus") {
      const r = await send("/api/study/focus", "DELETE");
      if (r?.minutes) toast.success(`${spent(r.minutes)} added to your task.`);
    }
    setRun(null);
    void load();
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const [kind, refId] = source.split(":");
    if (kind === "TASK" && title.trim().length < 2) return void toast.error("Say what you are going to study");
    setBusy(true);
    const made = await send("/api/study", "POST", { kind, refId, title: title.trim() || undefined });
    setBusy(false);
    if (!made) return;
    setTasks(list => [made, ...list]);
    setTitle("");
    setSource("TASK");
  }
  async function move(task: StudyTaskView, status: Status) {
    if (task.status === status) return;
    setTasks(list => list.map(t => (t.id === task.id ? { ...t, status } : t)));
    const saved = await send(`/api/study/${task.id}`, "PATCH", { status });
    if (!saved) return void load();
    if (status === "DONE" && run?.phase === "focus" && run.taskId === task.id) setRun(null);
    void load();
  }
  async function remove(task: StudyTaskView) {
    setTasks(list => list.filter(t => t.id !== task.id));
    if (run?.taskId === task.id) setRun(null);
    if (!(await send(`/api/study/${task.id}`, "DELETE"))) void load();
  }

  const open = tasks.filter(t => t.status !== "DONE");
  const picked = open.some(t => t.id === chosen) ? chosen : "";
  const current = tasks.find(t => t.id === run?.taskId);
  const left = run ? Math.max(0, run.endsAt - (now || run.endsAt - run.total)) : focusMin * 60_000;
  const share = run ? 1 - left / run.total : 0;
  const others = counts.TASK + counts.ASSIGNMENT + counts.NOTES;
  const R = 54, C = 2 * Math.PI * R;

  return (
    <div className="study">
      <div className="study-top">
        <section className={`panel study-timer${run ? ` ${run.phase}` : ""}`} aria-label="Timer">
          <div className="study-dial">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r={R} className="ring" />
              <circle cx="60" cy="60" r={R} className="ring-on" strokeDasharray={C} strokeDashoffset={C * (1 - share)} transform="rotate(-90 60 60)" />
            </svg>
            <div><strong role="timer" aria-live="off">{clock(left)}</strong><span>{run ? (run.phase === "focus" ? "Focus" : "Break") : "Ready"}</span></div>
          </div>
          {run ? (
            <>
              <p className="study-on">{run.phase === "break" ? <><Coffee size={16} aria-hidden="true" /> On a break. Step away from the screen.</> : <>Working on <strong>{current?.title ?? "free focus"}</strong></>}</p>
              <div className="study-buttons">
                <button type="button" className="button secondary" onClick={stop}><Square size={15} aria-hidden="true" /> {run.phase === "focus" ? "Stop early" : "Skip break"}</button>
                {run.phase === "focus" && current && <button type="button" className="button" onClick={() => move(current, "DONE")}><Check size={15} aria-hidden="true" /> Mark done</button>}
              </div>
            </>
          ) : editing ? (
            <div className="study-controls">
              <fieldset className="study-choice"><legend>Focus</legend><div className="segmented">{FOCUS.map(m => <label key={m}><input type="radio" name="focus" checked={focusMin === m} onChange={() => setFocusMin(m)} />{m} min</label>)}</div></fieldset>
              <fieldset className="study-choice"><legend>Break</legend><div className="segmented">{BREAK.map(m => <label key={m}><input type="radio" name="break" checked={breakMin === m} onChange={() => setBreakMin(m)} />{m} min</label>)}</div></fieldset>
              <label className="field">Work on
                <select value={picked} onChange={e => setChosen(e.target.value)}>
                  <option value="">Nothing in particular</option>
                  {open.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </label>
              <div className="study-buttons"><button type="button" className="button secondary" onClick={() => setEditing(false)}>Done</button></div>
            </div>
          ) : (
            <>
              <p className="study-on">{focusMin} min focus, {breakMin} min break{picked ? <> on <strong>{open.find(t => t.id === picked)?.title}</strong></> : null}</p>
              <div className="study-buttons">
                <button type="button" className="button" disabled={busy} onClick={() => start(picked || null)}><Play size={15} aria-hidden="true" /> Start</button>
                <button type="button" className="button secondary" onClick={() => setEditing(true)}><Settings2 size={15} aria-hidden="true" /> Change</button>
              </div>
            </>
          )}
        </section>

        <section className="panel study-now" aria-label="Studying now">
          <div className="panel-head"><h2><span className="head-icon"><Users aria-hidden="true" /></span>Studying now</h2><span className="live-tag"><i aria-hidden="true" />live</span></div>
          <p className="study-count"><strong>{others}</strong><span>{others === 1 ? "other student is" : "other students are"} in a focus block{run?.phase === "focus" ? ", plus you" : ""}</span></p>
          <ul className="study-kinds">
            {(Object.keys(KINDS) as Kind[]).map(k => { const { plural, Icon } = KINDS[k]; return <li key={k}><Icon size={16} aria-hidden="true" /><span>{plural}</span><b>{counts[k]}</b></li>; })}
          </ul>
          <p className="metric-note" style={{ margin: 0 }}>Only numbers are shared. Nobody sees who is studying or what your tasks are.</p>
        </section>
      </div>

      <form className="panel study-add" onSubmit={add}>
        <label className="field">Add to your board
          <select value={source} onChange={e => setSource(e.target.value)}>
            <option value="TASK">My own task</option>
            {picks.assignments.length > 0 && <optgroup label="An assignment">{picks.assignments.map(p => <option key={p.id} value={`ASSIGNMENT:${p.id}`}>{p.title}</option>)}</optgroup>}
            {picks.notes.length > 0 && <optgroup label="Notes from a module">{picks.notes.map(p => <option key={p.id} value={`NOTES:${p.id}`}>{p.title}</option>)}</optgroup>}
          </select>
        </label>
        <label className="field">{source === "TASK" ? "What will you study?" : "Your goal for it"}
          <input value={title} maxLength={120} onChange={e => setTitle(e.target.value)} placeholder={source === "TASK" ? "Revise binary search templates" : "Leave blank to use its name"} />
        </label>
        <button className="button" disabled={busy}><ActionLabel label="Add task" /></button>
      </form>

      <div className="kanban">
        {COLUMNS.map(col => {
          const list = tasks.filter(t => t.status === col.status);
          return (
            <section key={col.status} className={`kanban-col kanban-${col.status.toLowerCase()}${dragOver === col.status ? " over" : ""}`} aria-label={col.title}
              onDragOver={e => { e.preventDefault(); setDragOver(col.status); }} onDragLeave={() => setDragOver(null)}
              onDrop={e => { e.preventDefault(); setDragOver(null); const t = tasks.find(x => x.id === e.dataTransfer.getData("text/plain")); if (t) void move(t, col.status); }}>
              <h2>{col.title}<span>{list.length}</span></h2>
              {list.length === 0 ? <p className="kanban-empty">{col.empty}</p> : list.map(t => {
                const i = ORDER.indexOf(t.status);
                const { label, Icon } = KINDS[t.kind];
                const timing = run?.phase === "focus" && run.taskId === t.id;
                return (
                  <article key={t.id} className={`kanban-card${timing ? " timing" : ""}`} draggable onDragStart={e => e.dataTransfer.setData("text/plain", t.id)}>
                    <div className="kanban-head"><p className="kanban-title">{t.title}</p><button type="button" className="icon-button kanban-delete" onClick={() => remove(t)} aria-label={`Delete "${t.title}"`}><Trash2 size={16} aria-hidden="true" /></button></div>
                    <p className="kanban-meta"><span><Icon size={13} aria-hidden="true" /> {label}</span>{t.minutes > 0 && <span>{spent(t.minutes)} focused</span>}{timing && <span className="pill blue">Timing</span>}</p>
                    <div className="kanban-actions">
                      {i > 0 && <button type="button" className="icon-button" onClick={() => move(t, ORDER[i - 1])} aria-label={`Move "${t.title}" back to ${COLUMNS[i - 1].title}`}><ArrowLeft size={16} aria-hidden="true" /></button>}
                      {i < 2 && <button type="button" className="icon-button" onClick={() => move(t, ORDER[i + 1])} aria-label={`Move "${t.title}" to ${COLUMNS[i + 1].title}`}><ArrowRight size={16} aria-hidden="true" /></button>}
                      {t.status !== "DONE" && !run && <button type="button" className="button secondary" disabled={busy} onClick={() => start(t.id)}><Play size={14} aria-hidden="true" /> Focus</button>}
                      {t.href && <Link className="link" href={t.href}>Open</Link>}
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
