import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, CircleCheck, CirclePlay, CodeXml, EyeOff, FileText, Layers, Library, LockKeyhole, Target } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Module, Practice } from "@/lib/models";
import { courseFor, listCourses, type CourseRow } from "@/lib/courses";
import { BulkUpload } from "@/components/bulk-upload";
import { ModuleOrder } from "@/components/module-order";
import { BulkModules } from "@/components/bulk-modules";
import { learningPath } from "@/lib/path";
import { ActionButton } from "@/components/action-button";
import { eligibility } from "@/lib/services";

export const dynamic = "force-dynamic";

type Row = { _id: unknown; name: string; description?: string; objectives?: string[]; order: number; minimumVerified?: number; status?: string; notes?: unknown[]; videos?: unknown[]; practice?: unknown[]; verified?: number; unlocked?: boolean; complete?: boolean };

function ModuleFields({ module: m, nextOrder }: { module?: Row; nextOrder?: number }) {
  return (
    <>
      <label className="field"><span>Name<b className="req" aria-hidden="true">*</b></span><input name="name" minLength={2} required defaultValue={m?.name} /></label>
      <label className="field">Description <textarea name="description" rows={2} defaultValue={m?.description} /></label>
      <label className="field">Objectives <span className="optional">one per line</span><textarea name="objectives" rows={3} data-lines="" defaultValue={m?.objectives?.join("\n")} /></label>
      <div className="form-row">
        <label className="field"><span>Position in path<b className="req" aria-hidden="true">*</b></span><input name="order" type="number" min={1} max={999} required defaultValue={m?.order ?? nextOrder} /></label>
        <label className="field"><span>Verified problems to complete<b className="req" aria-hidden="true">*</b></span><input name="minimumVerified" type="number" min={1} max={100} required defaultValue={m?.minimumVerified ?? 3} /></label>
      </div>
      <label className="field">Visibility
        <select name="status" defaultValue={m?.status ?? "PUBLISHED"}><option value="PUBLISHED">Published</option><option value="DRAFT">Draft (hidden from students)</option></select>
      </label>
    </>
  );
}

function CourseFields({ course }: { course?: CourseRow }) {
  return (
    <>
      <label className="field"><span>Name<b className="req" aria-hidden="true">*</b></span><input name="name" minLength={2} maxLength={80} required defaultValue={course?.name} placeholder="React and web development" /></label>
      <label className="field">Description <textarea name="description" rows={2} maxLength={500} defaultValue={course?.description} /></label>
      <label className="field">Rubric <span className="optional">one criterion per line as Name: marks. Leave blank to use the institution&apos;s rubric.</span>
        <textarea name="rubric" rows={3} data-lines="" defaultValue={course?.rubric?.map(c => `${c.label}: ${c.max}`).join("\n")} placeholder={"Works as specified: 50\nCode quality: 30\nDesign: 20"} />
      </label>
      <label className="field">Level names <span className="optional">up to 10, one per line, lowest first. Leave blank for the defaults.</span>
        <textarea name="levelNames" rows={3} data-lines="" defaultValue={course?.levelNames?.join("\n")} placeholder={"Newcomer\nComponent Crafter\nState Tamer"} />
      </label>
    </>
  );
}

export default async function Curriculum({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const me = await currentUser();
  if (!me) redirect("/login");
  await connectDb();
  const student = me.role === "STUDENT";
  // Admins and instructors both shape the curriculum; every change is recorded in the audit log.
  const admin = me.role !== "STUDENT";
  const courses = await listCourses(me.institutionId);
  const requested = (await searchParams).course;
  const course = student ? await courseFor(me.institutionId, me.cohortId) : courses.find(c => String(c._id) === requested) ?? courses[0];
  const courseId = String(course._id);
  const modules: Row[] = student
    ? await eligibility(me.id, me.institutionId)
    : await Module.find({ institutionId: me.institutionId, courseId }).sort({ order: 1 }).lean();
  const pool: { _id: unknown; title: string; url?: string; difficulty: string }[] = admin ? await Practice.find({ institutionId: me.institutionId, courseId }).sort({ createdAt: 1, _id: 1 }).lean() : [];
  const path = student ? await learningPath(me) : null;
  const learnt = (moduleId: unknown) => path?.modules.find(p => p.id === String(moduleId));
  const nextOrder = modules.reduce((max, m) => Math.max(max, m.order), 0) + 1;
  // Students see the modules open to them and the next locked one, not the whole road ahead.
  const firstLocked = modules.findIndex(m => m.unlocked === false);
  const shown = student && firstLocked >= 0 ? modules.slice(0, firstLocked + 1) : modules;
  const later = modules.length - shown.length;
  const cards = shown.map(m => {
    const target = Math.max(1, m.minimumVerified ?? 1);
    const verified = m.verified ?? 0;
    const state = m.status === "DRAFT" ? "draft" : m.unlocked === false ? "locked" : m.complete ? "complete" : "active";
    return {
      id: String(m._id), name: m.name, node: (
        <article className={`panel module-card ${state}`} key={String(m._id)}>
          <div className="module-top">
            <span className="module-num" aria-label={`Module ${m.order}`}>{String(m.order).padStart(2, "0")}</span>
            <span className="actions">
              {state === "locked" && <span className="module-state"><LockKeyhole aria-hidden="true" />Locked</span>}
              {state === "complete" && <span className="module-state"><CircleCheck aria-hidden="true" />Complete</span>}
              {state === "active" && student && <span className="module-state">{verified > 0 || (learnt(m._id)?.done ?? 0) > 0 ? "In progress" : "Ready to start"}</span>}
              {state === "draft" && <span className="module-state"><EyeOff aria-hidden="true" />Draft</span>}
              {admin && (
                <Modal label="Edit" title={`Edit ${m.name}`} link>
                  <ApiForm action={`/api/modules/${m._id}`} method="PATCH" submitLabel="Save changes" success="Module updated"><ModuleFields module={m} /></ApiForm>
                </Modal>
              )}
            </span>
          </div>
          <h2><Link className="row-link" href={`/curriculum/${m._id}`}>{m.name}</Link></h2>
          {m.description && <p className="module-desc">{m.description}</p>}
          {m.objectives?.length ? <ul className="module-goals">{m.objectives.map(o => <li key={o}><Check aria-hidden="true" />{o}</li>)}</ul> : null}
          {student ? (
            <div className="progress-row">
              <div className="progress-meta"><span>Approved solutions</span><strong>{verified}/{target}</strong></div>
              <div className="track"><span style={{ width: `${Math.min(100, (verified / target) * 100)}%` }} /></div>
              {(learnt(m._id)?.total ?? 0) > 0 && <>
                <div className="progress-meta"><span>Notes, videos and practice</span><strong>{learnt(m._id)!.done}/{learnt(m._id)!.total}</strong></div>
                <div className="track learn"><span style={{ width: `${(learnt(m._id)!.done / learnt(m._id)!.total) * 100}%` }} /></div>
              </>}
            </div>
          ) : (
            <ul className="module-counts">
              <li><FileText aria-hidden="true" />{m.notes?.length ?? 0} {m.notes?.length === 1 ? "note" : "notes"}</li>
              <li><CirclePlay aria-hidden="true" />{m.videos?.length ?? 0} {m.videos?.length === 1 ? "video" : "videos"}</li>
              <li><CodeXml aria-hidden="true" />{m.practice?.length ?? 0} practice</li>
              <li><Target aria-hidden="true" />{target} to complete</li>
            </ul>
          )}
          <p className="module-open"><Link className={`button small${state === "active" && student ? "" : " secondary"}`} href={`/curriculum/${m._id}`}>{student ? "Open module" : "Notes, videos and practice"}<ArrowRight aria-hidden="true" /></Link></p>
        </article>
      ),
    };
  });
  return (
    <>
      <PageHeader
        title={courses.length > 1 || !student ? `Curriculum: ${course.name}` : "Curriculum"}
        subtitle={student ? "Work through the modules in order. Open one for its notes, videos, practice and assignments." : "The modules students work through in order. Open one to add notes, videos and practice questions."}
        action={admin ? (
          <div className="actions">
            <Modal label="Upload curriculum" title={`Upload curriculum for ${course.name}`} secondary><BulkUpload kind="curriculum" courseId={courseId} /></Modal>
            <Modal label="Upload modules" title={`Upload modules for ${course.name}`} secondary><BulkUpload kind="modules" courseId={courseId} /></Modal>
            {modules.length > 0 && (
              <Modal label="Bulk action" title={`Bulk action: ${course.name}`} secondary>
                <BulkModules modules={modules.map(m => ({ id: String(m._id), name: m.name, order: m.order, draft: m.status === "DRAFT", items: (m.notes?.length ?? 0) + (m.videos?.length ?? 0) + (m.practice?.length ?? 0) }))} />
              </Modal>
            )}
            <Modal label="Add module" title="Add module">
              <ApiForm action="/api/modules" submitLabel="Add module" success="Module added"><input type="hidden" name="courseId" value={courseId} /><ModuleFields nextOrder={nextOrder} /></ApiForm>
            </Modal>
          </div>
        ) : undefined}
      />
      {!student && (
        <div className="course-bar">
          <nav className="chips" aria-label="Course" style={{ margin: 0 }}>
            {courses.map(c => <Link key={String(c._id)} href={`/curriculum?course=${c._id}`} className={String(c._id) === courseId ? "active" : undefined}>{c.name}</Link>)}
          </nav>
          {me.role === "ADMIN" && (
            <span className="actions">
              <Modal label="Edit course" title={`Edit ${course.name}`} link>
                <ApiForm action={`/api/courses/${courseId}`} method="PATCH" submitLabel="Save changes" success="Course updated"><CourseFields course={course} /></ApiForm>
              </Modal>
              {courses.length > 1 && <ActionButton action={`/api/courses/${courseId}`} method="DELETE" label="Delete course" className="plain-button row-link" confirm={`Delete the course "${course.name}" with its ${modules.length} ${modules.length === 1 ? "module" : "modules"} and ${pool.length} daily ${pool.length === 1 ? "problem" : "problems"}? This cannot be undone.`} success="Course deleted" redirectTo="/curriculum" />}
              <Modal label="New course" title="New course" link>
                <ApiForm action="/api/courses" submitLabel="Create course" success="Course created"><CourseFields /></ApiForm>
              </Modal>
            </span>
          )}
        </div>
      )}
      {!student && <p className="metric-note" style={{ margin: "-4px 0 16px" }}>{course.description ? `${course.description} ` : ""}Drag a module by the handle at its top to change the order. A course has its own modules, daily problems, rubric and level names. Each cohort studies one course; set that when you create or edit the cohort.</p>}
      {path && path.total > 0 && (
        <section className="course-hero" role="status" aria-label="Your course progress">
          <div className="dash-glow" aria-hidden="true" />
          <div className="ring" style={{ "--p": path.percent } as React.CSSProperties} aria-hidden="true"><span>{path.percent}%</span></div>
          <div className="course-hero-copy">
            <span className="dash-date"><Library aria-hidden="true" />{course.name}</span>
            <h2>{path.current?.next ? <>Next up: {path.current.next.title}</> : "You have finished the course material"}</h2>
            <p>{path.done} of {path.total} notes, videos and practice questions done · {modules.filter(m => m.complete).length} of {modules.length} modules complete{path.current ? ` · now in ${path.current.name}` : ""}</p>
          </div>
          {path.current && <div className="dash-actions"><Link className="button" href={`/curriculum/${path.current.id}`}>{path.done ? "Continue" : "Start learning"}<ArrowRight aria-hidden="true" /></Link></div>}
        </section>
      )}
      {!student && modules.length > 0 && (
        <ul className="stat-strip" aria-label="Course summary">
          <li><span><Layers aria-hidden="true" /></span><strong>{modules.length}</strong>{modules.length === 1 ? "module" : "modules"}</li>
          <li><span><CircleCheck aria-hidden="true" /></span><strong>{modules.filter(m => m.status !== "DRAFT").length}</strong>published</li>
          <li><span><EyeOff aria-hidden="true" /></span><strong>{modules.filter(m => m.status === "DRAFT").length}</strong>in draft</li>
          <li><span><FileText aria-hidden="true" /></span><strong>{modules.reduce((n, m) => n + (m.notes?.length ?? 0) + (m.videos?.length ?? 0) + (m.practice?.length ?? 0), 0)}</strong>notes, videos and questions</li>
        </ul>
      )}
      {modules.length === 0 && <div className="panel empty">No modules have been published yet.</div>}
      {student ? <><div className="grid module-grid">{cards.map(c => c.node)}</div>{later > 0 && <p className="metric-note" style={{ margin: "14px 0 0" }}>{later} more {later === 1 ? "module opens" : "modules open"} as you finish the ones above.</p>}</> : <div className="module-grid"><ModuleOrder courseId={courseId} items={cards} /></div>}
      {admin && (
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-head">
            <h2>Daily problems</h2>
            <div className="actions">
            <Modal label="Upload CSV" title="Upload daily problems" secondary><BulkUpload kind="daily" courseId={courseId} /></Modal>
            <Modal label="Add problem" title="Add a daily problem">
              <ApiForm action="/api/practice" submitLabel="Add problem" success="Added to the daily pool">
                <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={2} maxLength={120} required placeholder="Valid Parentheses" /></label>
                <input type="hidden" name="courseId" value={courseId} />
                <label className="field">Link <span className="optional">for example a LeetCode problem page</span><input name="url" type="url" placeholder="https://leetcode.com/problems/valid-parentheses/" /></label>
                <label className="field">Difficulty
                  <select name="difficulty" defaultValue="EASY"><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select>
                </label>
              </ApiForm>
            </Modal>
            </div>
          </div>
          <p className="prose" style={{ marginTop: 0 }}>Each cohort gets one of these a day, in order, and the list repeats when it runs out. Students mark it solved themselves for a little XP; it does not affect marks or leaderboard points.</p>
          {pool.length ? (
            <div className="table-wrap"><table>
              <thead><tr><th>Problem</th><th>Difficulty</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {pool.map(p => (
                  <tr key={String(p._id)}>
                    <td>{p.url ? <a className="row-link" href={p.url} target="_blank" rel="noreferrer">{p.title}</a> : p.title}</td>
                    <td><span className={`pill ${p.difficulty === "EASY" ? "" : p.difficulty === "MEDIUM" ? "amber" : "red"}`}>{p.difficulty.toLowerCase()}</span></td>
                    <td style={{ textAlign: "right" }}><ActionButton action={`/api/practice/${p._id}`} method="DELETE" label="Remove" className="plain-button link" confirm={`Remove "${p.title}" from the daily pool?`} success="Removed" /></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ) : <div className="empty">No daily problems yet. Add five or more so students get a fresh one each day.</div>}
        </section>
      )}
    </>
  );
}
