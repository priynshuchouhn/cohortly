import { Megaphone, Pin } from "lucide-react";
import { Modal } from "./modal";
import { ApiForm } from "./api-form";
import { ActionButton } from "./action-button";
import { LocalTime } from "./date-time-input";
import type { AnnouncementRow } from "@/lib/announce";

type Props = { items: AnnouncementRow[]; viewer: { id: string; role: string }; cohorts: { _id: unknown; name: string }[] };

/** Notices from staff, pinned ones first. Staff can post from here. */
export function Announcements({ items, viewer, cohorts }: Props) {
  const staff = viewer.role !== "STUDENT";
  if (!staff && !items.length) return null;
  return (
    <section className="panel announcements" aria-label="Announcements">
      <div className="panel-head">
        <h2><Megaphone aria-hidden="true" />Announcements</h2>
        {staff && (
          <Modal label="Post announcement" title="Post an announcement" link>
            <ApiForm action="/api/announcements" submitLabel="Post" success="Announcement posted">
              <label className="field">To
                <select name="cohortId" defaultValue={cohorts[0] ? String(cohorts[0]._id) : ""}>
                  {cohorts.map(c => <option key={String(c._id)} value={String(c._id)}>{c.name}</option>)}
                  {viewer.role === "ADMIN" && <option value="">Everyone in the institution</option>}
                </select>
              </label>
              <label className="field"><span>Title<b className="req" aria-hidden="true">*</b></span><input name="title" minLength={3} maxLength={120} required placeholder="No class this Friday" /></label>
              <label className="field"><span>Message<b className="req" aria-hidden="true">*</b></span><textarea name="body" rows={4} minLength={3} maxLength={4000} required /></label>
              <label className="check"><input type="checkbox" name="pinned" /> Pin to the top</label>
              <p className="metric-note" style={{ margin: 0 }}>Students also get this in their inbox, and by email if they have that on.</p>
            </ApiForm>
          </Modal>
        )}
      </div>
      {items.length ? items.map(a => (
        <article key={String(a._id)}>
          <h3>{a.pinned && <Pin aria-label="Pinned" />}{a.title}</h3>
          <p className="prose">{a.body}</p>
          <p className="metric-note">
            {a.authorId?.name ?? "Staff"} · <LocalTime value={new Date(a.createdAt).toISOString()} />{staff ? ` · to ${a.cohortId?.name ?? "everyone"}` : ""}
            {staff && (viewer.role === "ADMIN" || String(a.authorId?._id) === viewer.id) && <> · <ActionButton action={`/api/announcements/${a._id}`} method="DELETE" label="Remove" className="plain-button link" confirm={`Remove "${a.title}"?`} success="Removed" /></>}
          </p>
        </article>
      )) : <div className="empty" style={{ padding: 20 }}>Nothing posted yet. Use this for schedule changes and reminders the whole cohort should see.</div>}
    </section>
  );
}
