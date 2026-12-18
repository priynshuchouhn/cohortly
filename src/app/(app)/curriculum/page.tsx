import { LockKeyhole, CircleCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/modal";
import { ApiForm } from "@/components/api-form";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { Module } from "@/lib/models";
import { eligibility } from "@/lib/services";

export const dynamic = "force-dynamic";

type Row = { _id: unknown; name: string; description?: string; objectives?: string[]; order: number; minimumVerified?: number; status?: string; verified?: number; unlocked?: boolean; complete?: boolean };

function ModuleFields({ module: m, nextOrder }: { module?: Row; nextOrder?: number }) {
  return (
    <>
      <label className="field">Name<input name="name" minLength={2} required defaultValue={m?.name} /></label>
      <label className="field">Description <span className="optional">optional</span><textarea name="description" rows={2} defaultValue={m?.description} /></label>
      <label className="field">Objectives <span className="optional">one per line</span><textarea name="objectives" rows={3} data-lines="" defaultValue={m?.objectives?.join("\n")} /></label>
      <div className="form-row">
        <label className="field">Position in path<input name="order" type="number" min={1} max={999} required defaultValue={m?.order ?? nextOrder} /></label>
        <label className="field">Verified problems to complete<input name="minimumVerified" type="number" min={1} max={100} required defaultValue={m?.minimumVerified ?? 3} /></label>
      </div>
      <label className="field">Visibility
        <select name="status" defaultValue={m?.status ?? "PUBLISHED"}><option value="PUBLISHED">Published</option><option value="DRAFT">Draft (hidden from students)</option></select>
      </label>
    </>
  );
}

export default async function Curriculum() {
  const me = (await currentUser())!;
  await connectDb();
  const student = me.role === "STUDENT";
  // Admins and instructors both shape the curriculum; every change is recorded in the audit log.
  const admin = me.role !== "STUDENT";
  const modules: Row[] = student
    ? await eligibility(me.id, me.institutionId)
    : await Module.find({ institutionId: me.institutionId }).sort({ order: 1 }).lean();
  const nextOrder = modules.reduce((max, m) => Math.max(max, m.order), 0) + 1;
  return (
    <>
      <PageHeader
        title="Curriculum"
        subtitle="A progressive path through core DSA patterns"
        action={admin ? (
          <Modal label="Add module" title="Add module">
            <ApiForm action="/api/modules" submitLabel="Add module" success="Module added"><ModuleFields nextOrder={nextOrder} /></ApiForm>
          </Modal>
        ) : undefined}
      />
      {modules.length === 0 && <div className="panel empty">No modules have been published yet.</div>}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))" }}>
        {modules.map(m => {
          const target = Math.max(1, m.minimumVerified ?? 1);
          const verified = m.verified ?? 0;
          return (
            <article className="panel" key={String(m._id)} style={{ opacity: m.unlocked === false ? 0.65 : 1 }}>
              <div className="panel-head">
                <span className="actions"><span className="pill">Module {m.order}</span>{m.status === "DRAFT" && <span className="pill grey">draft</span>}</span>
                {m.unlocked === false ? <LockKeyhole size={18} aria-label="Locked" /> : m.complete ? <CircleCheck size={20} color="#14805d" aria-label="Complete" /> : null}
                {admin && (
                  <Modal label="Edit" title={`Edit ${m.name}`} link>
                    <ApiForm action={`/api/modules/${m._id}`} method="PATCH" submitLabel="Save changes" success="Module updated"><ModuleFields module={m} /></ApiForm>
                  </Modal>
                )}
              </div>
              <h2>{m.name}</h2>
              <p style={{ color: "var(--muted)", fontSize: 13, lineHeight: 1.6 }}>{m.description}</p>
              {m.objectives?.length ? <ul className="prose" style={{ paddingLeft: 18 }}>{m.objectives.map(o => <li key={o}>{o}</li>)}</ul> : null}
              {student ? (
                <div className="progress-row">
                  <div className="progress-meta"><span>Verified problems</span><strong>{verified}/{target}</strong></div>
                  <div className="track"><span style={{ width: `${Math.min(100, (verified / target) * 100)}%` }} /></div>
                </div>
              ) : (
                <p className="metric-note">{target} verified problems required to complete</p>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
