import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, CircleCheck, CircleHelp, CirclePlay, CodeXml, ExternalLink, EyeOff, FileText, Lightbulb, Link2, ListChecks, LockKeyhole, Target, Users, Check } from "lucide-react";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { FileField } from "@/components/file-field";
import { LocalTime } from "@/components/date-time-input";
import { StatusPill } from "@/components/status-pill";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Assignment, Module, Session, Submission, Upload, Quiz, Cohort, User } from "@/lib/models";
import { eligibility, staffCohortIds, submissionWindow } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { courseFor } from "@/lib/courses";
import { logActivity } from "@/lib/activity";
import { materialUsage } from "@/lib/behaviour";
import { DoneToggle } from "@/components/done-toggle";
import { doneIn, itemsOf, moduleDone } from "@/lib/path";
import { TrackedDetails, TrackedLink, VideoPlayer } from "@/components/track";
import { objectId } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Note = { _id: unknown; title: string; url: string; kind?: string };
type Video = { _id: unknown; title: string; youtubeId: string };
type Question = { _id: unknown; title: string; url?: string; difficulty?: string };
type Problem = { _id: unknown; title?: string; difficulty?: string; points?: number };
type Work = { _id: unknown; title: string; deadline?: Date; extensions?: { studentId: unknown; deadline?: Date }[]; problems?: Problem[]; cohortId?: { name?: string } };
type Class = { _id: unknown; title: string; startsAt: Date; cohortId?: { name?: string }; resources?: (Note & { published?: boolean })[] };

const tone = (difficulty?: string) => (difficulty === "HARD" ? "red" : difficulty === "MEDIUM" ? "amber" : "");

export default async function ModuleDetail({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const { id } = await params;
  if (!objectId.safeParse(id).success) notFound();
  await connectDb();
  const student = me.role === "STUDENT";
  const mod = await Module.findOne({ _id: id, institutionId: me.institutionId }).lean();
  // Drafts are for staff to prepare; students do not see them.
  if (!mod || (student && mod.status === "DRAFT")) notFound();
  if (student && String(mod.courseId) !== String((await courseFor(me.institutionId, me.cohortId))._id)) notFound();
  await logActivity(me, { type: "MODULE_VIEW", label: mod.name, link: `/curriculum/${id}`, refId: id, quietMinutes: 60 });
  // Staff see how many of their students opened the module and each thing in it.
  let usage: Awaited<ReturnType<typeof materialUsage>> | null = null;
  let doneBy: ((key: string) => number) | null = null;
  if (!student) {
    const allowed = await staffCohortIds(me);
    const cohortIds = await Cohort.find({ institutionId: me.institutionId, courseId: mod.courseId, ...(allowed ? { _id: { $in: allowed } } : {}) }).distinct("_id");
    const studentIds = await User.find({ institutionId: me.institutionId, cohortId: { $in: cohortIds }, role: "STUDENT", status: "ACTIVE" }).distinct("_id");
    usage = await materialUsage(me.institutionId, id, studentIds);
    doneBy = await moduleDone(id, studentIds);
  }
  // A student ticks off what they have finished; the ticks are theirs alone and never affect marks.
  const ticked = student ? await doneIn(me.id, id) : new Set<string>();
  const tick = (key: string, title: string) => (student ? <DoneToggle moduleId={id} item={key} done={ticked.has(key)} title={title} /> : null);
  const learnItems = itemsOf(mod);
  const learnDone = learnItems.filter(i => ticked.has(i.key)).length;
  const openedBy = (key: string) => (usage && usage.students ? <span className="metric-note usage">Opened by {usage.opened(key)} of {usage.students}{doneBy ? ` · done by ${doneBy(key)}` : ""}</span> : null);
  const quizzes: { _id: unknown; title: string; status: string; timeLimitMinutes?: number; questions: unknown[] }[] = await Quiz.find({ institutionId: me.institutionId, moduleId: mod._id, ...(student ? { cohortId: me.cohortId ?? null, status: "PUBLISHED" } : {}) }).select("title status timeLimitMinutes questions._id").sort({ createdAt: 1 }).lean();

  const state = student ? (await eligibility(me.id, me.institutionId)).find((m: { _id: unknown }) => String(m._id) === id) : null;
  const locked = student && state?.unlocked === false;
  const cohortIds = student ? (me.cohortId ? [me.cohortId] : []) : await staffCohortIds(me);
  const scope: Record<string, unknown> = { institutionId: me.institutionId, moduleId: id };
  if (cohortIds) scope.cohortId = { $in: cohortIds };
  const [assignments, sessions]: [Work[], Class[]] = await Promise.all([
    Assignment.find(scope).select("title deadline extensions problems cohortId").populate("cohortId", "name").sort({ deadline: 1 }).lean(),
    Session.find({ ...scope, status: { $ne: "CANCELLED" } }).select("title startsAt resources cohortId").populate("cohortId", "name").sort({ startsAt: 1 }).lean(),
  ]);
  const mine: { _id: unknown; assignmentId: unknown; problemId: unknown; status: string }[] = student
    ? await Submission.find({ studentId: me.id, assignmentId: { $in: assignments.map(a => a._id) } }).select("assignmentId problemId status").lean()
    : [];
  const submission = (a: Work, p: Problem) => mine.find(s => String(s.assignmentId) === String(a._id) && String(s.problemId) === String(p._id));

  const notes: Note[] = mod.notes ?? [];
  const videos: Video[] = mod.videos ?? [];
  const practice: Question[] = mod.practice ?? [];
  const classes = sessions.map(s => ({ ...s, shared: (s.resources ?? []).filter(r => !student || r.published !== false) }));
  const withNotes = classes.filter(s => s.shared.length);
  // Which shared files are PDFs, so they can be read on the page instead of in a new tab.
  const fileId = (url: string) => (url.startsWith("/api/files/") ? url.slice("/api/files/".length) : null);
  const fileIds = [...notes, ...withNotes.flatMap(s => s.shared)].filter(n => n.kind === "FILE").map(n => fileId(n.url)).filter((x): x is string => Boolean(x) && objectId.safeParse(x).success);
  const pdfs = new Set<string>(fileIds.length ? (await Upload.find({ _id: { $in: fileIds }, institutionId: me.institutionId, contentType: "application/pdf" }).distinct("_id")).map(String) : []);
  const isPdf = (n: Note) => n.kind === "FILE" && pdfs.has(fileId(n.url) ?? "");
  const firstPdf = [...notes, ...withNotes.flatMap(s => s.shared)].find(isPdf);
  const viewer = (n: Note) => isPdf(n) && (
    <TrackedDetails className="pdf" open={n === firstPdf} moduleId={id} item={`note:${n.url.slice(-24)}`} label={n.title}>
      <summary>Read here</summary>
      <iframe src={`${n.url}#view=FitH&navpanes=0`} title={n.title} loading="lazy" />
      <p className="metric-note">Not showing? <a className="link" href={n.url} target="_blank" rel="noreferrer">Open the PDF in a new tab</a>. Phones often cannot show PDFs inside a page.</p>
    </TrackedDetails>
  );
  const several = !student && new Set(sessions.map(s => s.cohortId?.name)).size > 1;
  const action = `/api/modules/${id}/materials`;
  const remove = (type: string, item: unknown, title: string) => (
    <ActionButton action={`${action}?type=${type}&item=${item}`} method="DELETE" label="Remove" className="plain-button row-link" confirm={`Remove "${title}"?`} success="Removed" />
  );
  const target = Math.max(1, mod.minimumVerified ?? 1);
  const { lateSubmissionDays } = await getSettings(me.institutionId);

  return (
    <div className="module-page">
      <header className="module-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div className="module-hero-main">
          <Link className="back-link" href="/curriculum"><ChevronLeft aria-hidden="true" />Curriculum</Link>
          <div className="module-hero-title">
            <span className="module-num" aria-hidden="true">{String(mod.order).padStart(2, "0")}</span>
            <div>
              <span className="dash-date">Module {mod.order}</span>
              <h1>{mod.name}</h1>
            </div>
          </div>
          {mod.description && <p>{mod.description}</p>}
          <ul className="dash-chips">
            <li><CirclePlay aria-hidden="true" />{videos.length} {videos.length === 1 ? "video" : "videos"}</li>
            <li><FileText aria-hidden="true" />{notes.length + withNotes.reduce((n, c) => n + c.shared.length, 0)} notes</li>
            <li><CodeXml aria-hidden="true" />{practice.length} practice</li>
            <li><ListChecks aria-hidden="true" />{assignments.length} {assignments.length === 1 ? "assignment" : "assignments"}</li>
            {mod.status === "DRAFT" && <li><EyeOff aria-hidden="true" />Draft, hidden from students</li>}
            {usage && usage.students ? <li><Users aria-hidden="true" />Opened by {usage.viewed} of {usage.students} students</li> : null}
          </ul>
        </div>
        {student && learnItems.length > 0 && (
          <div className="module-hero-side" role="status">
            <div className="ring" style={{ "--p": Math.round((learnDone / learnItems.length) * 100) } as React.CSSProperties} aria-hidden="true"><span>{Math.round((learnDone / learnItems.length) * 100)}%</span></div>
            <div><strong>{learnDone} of {learnItems.length} done</strong><span>{learnDone === learnItems.length ? "You have finished everything in this module" : "Your progress in this module"}</span></div>
          </div>
        )}
        {!student && <div className="dash-actions"><ActionButton action={`/api/modules/${id}`} method="DELETE" label="Delete module" className="button ghost danger" confirm={`Delete "${mod.name}" with its notes, videos and practice questions? This cannot be undone.`} success="Module deleted" redirectTo="/curriculum" /></div>}
      </header>
      {locked && <p className="notice"><LockKeyhole aria-hidden="true" />This module is locked. Finish the module before it to open its assignments. You can still read the notes and watch the videos.</p>}
      <div className="detail-grid">
        <div className="grid" style={{ gap: 16 }}>
          <section className="panel">
            <div className="panel-head">
              <h2><span className="head-icon"><CirclePlay aria-hidden="true" /></span>Videos{videos.length > 0 && <b className="count">{videos.length}</b>}</h2>
              {!student && (
                <Modal label="Add video" title="Add a YouTube video" link>
                  <ApiForm action={action} submitLabel="Add video" success="Video added">
                    <input type="hidden" name="type" value="VIDEO" />
                    <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={2} maxLength={120} required placeholder="Sliding window explained" /></label>
                    <label className="field"><span>YouTube link<b className="req" aria-hidden="true">*</b></span><input name="url" type="url" required placeholder="https://www.youtube.com/watch?v=…" /></label>
                  </ApiForm>
                </Modal>
              )}
            </div>
            {videos.length ? (
              <div className="video-list">
                {videos.map(v => (
                  <figure key={String(v._id)}>
                    <div className="video-frame">
                      <VideoPlayer moduleId={id} item={`video:${v._id}`} youtubeId={v.youtubeId} title={v.title} />
                    </div>
                    <figcaption><span>{v.title}</span>{openedBy(`video:${v._id}`)}{tick(`video:${v._id}`, v.title)}{!student && remove("VIDEO", v._id, v.title)}</figcaption>
                  </figure>
                ))}
              </div>
            ) : <div className="empty">{student ? "No videos for this module yet." : "No videos yet. Add a YouTube link and it plays right here on the page."}</div>}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2><span className="head-icon"><FileText aria-hidden="true" /></span>Notes</h2>
              {!student && (
                <Modal label="Add notes" title="Add notes" link>
                  <ApiForm action={action} submitLabel="Add notes" success="Notes added">
                    <input type="hidden" name="type" value="NOTE" />
                    <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={2} maxLength={120} required placeholder="Week 2 class notes" /></label>
                    <FileField name="uploadId" kind="RESOURCE" label="File (PDF, image, text, zip, slides or document)" accept=".pdf,.png,.jpg,.jpeg,.txt,.md,.zip,.pptx,.docx" />
                    <label className="field">Link <span className="optional">instead of a file</span><input name="url" type="url" placeholder="https://…" /></label>
                  </ApiForm>
                </Modal>
              )}
            </div>
            <div className="problem-list">
              {notes.map(n => (
                <div className="note" key={String(n._id)}>
                <div className="problem">
                  <div className="with-icon">
                    {n.kind === "FILE" ? <FileText aria-hidden="true" /> : <Link2 aria-hidden="true" />}
                    <div><TrackedLink className="row-link" moduleId={id} item={`note:${n.url.slice(-24)}`} label={n.title} href={n.url}>{n.title}</TrackedLink>{openedBy(`note:${n.url.slice(-24)}`)}<span className="metric-note">{isPdf(n) ? "PDF" : n.kind === "FILE" ? "File" : "Link"}</span></div>
                  </div>
                  {tick(`note:${n.url.slice(-24)}`, n.title)}
                  {!student && remove("NOTE", n._id, n.title)}
                </div>
                {viewer(n)}
                </div>
              ))}
              {withNotes.map(s => (
                <div className="session-notes" key={String(s._id)}>
                  <h3><Link className="row-link" href={`/sessions/${s._id}`}>{s.title}</Link><span className="metric-note"> · <LocalTime value={new Date(s.startsAt).toISOString()} />{several && s.cohortId?.name ? ` · ${s.cohortId.name}` : ""}</span></h3>
                  {s.shared.map(r => (
                    <div className="note" key={String(r._id)}>
                    <div className="problem">
                      <div className="with-icon">
                        {r.kind === "FILE" ? <FileText aria-hidden="true" /> : <Link2 aria-hidden="true" />}
                        <div><a className="row-link" href={r.url} target="_blank" rel="noreferrer">{r.title}</a><span className="metric-note">{isPdf(r) ? "PDF" : r.kind === "FILE" ? "File" : "Link"}{r.published === false ? " · hidden from students" : ""}</span></div>
                      </div>
                    </div>
                    {viewer(r)}
                    </div>
                  ))}
                </div>
              ))}
              {!notes.length && !withNotes.length && <div className="empty" style={{ padding: 24 }}>{student ? "No notes have been shared for this module yet." : "No notes yet. Upload them here, or add them to a session of this module and they appear here too."}</div>}
            </div>
            {!student && sessions.length > 0 && <p className="metric-note" style={{ margin: "12px 0 0" }}>Notes for one class? Open the session and add them under Resources: {sessions.map((s, i) => <span key={String(s._id)}>{i > 0 && ", "}<Link className="link" href={`/sessions/${s._id}`}>{s.title}</Link></span>)}.</p>}
          </section>

          {quizzes.length > 0 && (
            <section className="panel">
              <div className="panel-head"><h2><span className="head-icon"><CircleHelp aria-hidden="true" /></span>Quizzes</h2>{!student && <Link className="link" href="/quizzes">Manage quizzes</Link>}</div>
              {quizzes.map(q => (
                <p className="quiz-row" key={String(q._id)}>
                  <Link className="link" href={`/quizzes/${q._id}`}>{q.title}</Link>
                  <span className="metric-note">{q.questions.length} {q.questions.length === 1 ? "question" : "questions"}{q.timeLimitMinutes ? ` · ${q.timeLimitMinutes} min` : ""}{!student && q.status === "DRAFT" ? " · draft" : ""}</span>
                </p>
              ))}
            </section>
          )}
          <section className="panel">
            <div className="panel-head">
              <h2><span className="head-icon"><ListChecks aria-hidden="true" /></span>Assignments{assignments.length > 0 && <b className="count">{assignments.length}</b>}</h2>
              {!student && <Link className="link" href="/assignments">Manage assignments</Link>}
            </div>
            {assignments.length ? assignments.map(a => {
              const window = submissionWindow(a, student ? me.id : "", lateSubmissionDays);
              const deadline = window.deadline;
              return (
                <div className="session-notes" key={String(a._id)}>
                  <h3>
                    <Link className="row-link" href={student ? "/assignments" : `/assignments/${a._id}`}>{a.title}</Link>
                    <span className="metric-note"> · {deadline ? <>due <LocalTime value={deadline.toISOString()} /></> : "no deadline"}{several && a.cohortId?.name ? ` · ${a.cohortId.name}` : ""}</span>
                  </h3>
                  {(a.problems ?? []).map(p => {
                    const sent = student ? submission(a, p) : undefined;
                    return (
                      <div className="problem" key={String(p._id)}>
                        <div><strong>{p.title}</strong><span className="metric-note">{p.difficulty?.toLowerCase()} · {p.points ?? 0} points</span></div>
                        {student && (sent
                          ? <Link href={`/submissions/${sent._id}`}><StatusPill status={sent.status} /></Link>
                          : locked ? <span className="pill grey">Locked</span>
                          : !window.open ? <span className="pill grey">Deadline passed</span>
                          : <Link className="button small" href={`/submissions/new?assignment=${a._id}&problem=${p._id}`}>Submit solution</Link>)}
                      </div>
                    );
                  })}
                </div>
              );
            }) : <div className="empty">{student ? "No assignments have been set for this module yet." : "No assignments use this module yet. Create one from Assignments and pick this module."}</div>}
          </section>
        </div>

        <aside className="grid" style={{ gap: 16 }}>
          {student && state && (
            <section className="panel">
              <div className="panel-head"><h2><span className="head-icon"><Target aria-hidden="true" /></span>Your progress</h2>{state.complete ? <CircleCheck size={20} color="var(--ok)" aria-label="Complete" /> : null}</div>
              <div className="progress-row">
                <div className="progress-meta"><span>Approved solutions</span><strong>{state.verified}/{target}</strong></div>
                <div className="track"><span style={{ width: `${Math.min(100, (state.verified / target) * 100)}%` }} /></div>
              </div>
              <p className="metric-note" style={{ margin: "10px 0 0" }}>{state.complete ? "Module complete. The next one is open." : `${state.remaining} more approved ${state.remaining === 1 ? "solution" : "solutions"} to finish this module.`}</p>
            </section>
          )}
          <section className="panel">
            <div className="panel-head"><h2><span className="head-icon"><Lightbulb aria-hidden="true" /></span>What you will learn</h2></div>
            {mod.objectives?.length ? <ul className="module-goals" style={{ margin: 0 }}>{mod.objectives.map((o: string) => <li key={o}><Check aria-hidden="true" />{o}</li>)}</ul> : <p className="prose" style={{ margin: 0 }}>No objectives listed.</p>}
            {!student && <p className="metric-note" style={{ margin: "12px 0 0" }}>{target} approved {target === 1 ? "solution" : "solutions"} needed to complete. Edit this from the Curriculum page.</p>}
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2><span className="head-icon"><CodeXml aria-hidden="true" /></span>Practice questions{practice.length > 0 && <b className="count">{practice.length}</b>}</h2>
              {!student && (
                <Modal label="Add question" title="Add a practice question" link>
                  <ApiForm action={action} submitLabel="Add question" success="Question added">
                    <input type="hidden" name="type" value="PRACTICE" />
                    <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={2} maxLength={120} required placeholder="Longest Substring Without Repeating Characters" /></label>
                    <label className="field">Link <input name="url" type="url" placeholder="https://leetcode.com/problems/…" /></label>
                    <label className="field">Difficulty
                      <select name="difficulty" defaultValue="EASY"><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select>
                    </label>
                  </ApiForm>
                </Modal>
              )}
            </div>
            <div className="problem-list">
              {practice.map(q => (
                <div className="problem" key={String(q._id)}>
                  <div>
                    {q.url ? <TrackedLink className="row-link" moduleId={id} item={`practice:${q._id}`} label={q.title} href={q.url}>{q.title} <ExternalLink size={13} aria-hidden="true" /></TrackedLink> : <strong>{q.title}</strong>}
                    <span className={`pill ${tone(q.difficulty)}`} style={{ marginTop: 6 }}>{(q.difficulty ?? "EASY").toLowerCase()}</span>
                    {openedBy(`practice:${q._id}`)}
                  </div>
                  {tick(`practice:${q._id}`, q.title)}
                  {!student && remove("PRACTICE", q._id, q.title)}
                </div>
              ))}
              {!practice.length && <div className="empty" style={{ padding: 24 }}>{student ? "No practice questions yet." : "No practice questions yet. These are ungraded extras for students to try."}</div>}
            </div>
            {practice.length > 0 && <p className="metric-note" style={{ margin: "12px 0 0" }}>Practice is not graded and does not count toward the module.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
