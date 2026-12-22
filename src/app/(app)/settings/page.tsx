import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Bell, Building2, CalendarDays, ClipboardCheck, KeyRound, ListChecks, Mail, Plug, MonitorSmartphone, ScrollText, Settings, ShieldCheck, Smartphone, Trophy, UserCog } from "lucide-react";
import { ApiForm } from "@/components/api-form";
import { ActionButton } from "@/components/action-button";
import { Modal } from "@/components/modal";
import { LocalTime } from "@/components/date-time-input";
import { listApiKeys } from "@/lib/api-keys";
import { ENDPOINTS } from "@/lib/erp";
import { CalendarLink, DeviceSettings } from "@/components/device-settings";
import { currentUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { getSettings } from "@/lib/settings";
import { EmailToggle } from "@/components/email-toggle";
import { mailConfigured } from "@/lib/mail";
import { NtfySetup } from "@/components/ntfy-setup";
import { ntfyEnabled, ntfyServer } from "@/lib/ntfy";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  await connectDb();
  const [settings, account] = await Promise.all([getSettings(me.institutionId), User.findById(me.id).select("+calendarToken").lean()]);
  const admin = me.role === "ADMIN";
  const apiKeys = admin ? await listApiKeys(me) : [];
  // The example shows the address this page was opened at, so it is right on every deployment.
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host") ?? ""}`;
  const num = (name: string, label: string, value: number, min: number, max: number, hint?: string) => (
    <label className="field numeric-field"><span>{label}<b className="req" aria-hidden="true">*</b></span><span className={`optional${hint ? "" : " optional-empty"}`}>{hint || "No additional rule"}</span><input name={name} type="number" min={min} max={max} step={1} required defaultValue={value} /></label>
  );

  return (
    <div className="dash settings-shell">
      <header className="dash-hero">
        <div className="dash-glow" aria-hidden="true" />
        <div>
          <span className="dash-date"><Settings aria-hidden="true" />Settings</span>
          <h1>{admin ? settings.name : "Your settings"}</h1>
          <p>{admin ? "How Cohortly reaches you, and the rules shared across your institution." : "How Cohortly reaches you on this device, and your calendar."}</p>
        </div>
        {admin && <div className="dash-actions export-actions"><Link className="button ghost" href="/audit"><ScrollText aria-hidden="true" />Audit log</Link></div>}
      </header>
      <div className="settings-page">
        <section className="settings-group" aria-labelledby="personal-settings-heading">
          <div className="settings-group-head">
            <span className="group-icon" aria-hidden="true"><UserCog /></span><div><h2 id="personal-settings-heading">Your connections</h2><p>Choose how Cohortly reaches you on this device.</p></div>
          </div>
          <div className="settings-grid settings-grid-personal">
            <section className="panel settings-card">
              <div className="panel-head"><h2><span className="head-icon"><MonitorSmartphone aria-hidden="true" /></span>This device</h2></div>
              <DeviceSettings vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY : undefined} />
            </section>
            <section className="panel settings-card">
              <div className="panel-head"><h2><span className="head-icon"><Smartphone aria-hidden="true" /></span>Phone notifications with ntfy</h2></div>
              <NtfySetup initial={(await User.findById(me.id).select("+ntfyTopic").lean())?.ntfyTopic} server={ntfyServer()} enabled={ntfyEnabled()} />
            </section>
            <section className="panel settings-card">
              <div className="panel-head"><h2><span className="head-icon"><Mail aria-hidden="true" /></span>Email</h2></div>
              <EmailToggle initial={account?.emailNotifications !== false} reminders={account?.emailReminders === true} configured={mailConfigured()} />
            </section>
            <section className="panel settings-card">
              <div className="panel-head"><h2><span className="head-icon"><CalendarDays aria-hidden="true" /></span>Calendar feed</h2></div>
              <CalendarLink exists={Boolean(account?.calendarToken)} />
            </section>
          </div>
        </section>

        {admin && (
          <section className="settings-group" aria-labelledby="institution-settings-heading">
            <div className="settings-group-head">
              <span className="group-icon" aria-hidden="true"><ShieldCheck /></span><div><h2 id="institution-settings-heading">Institution policy</h2><p>Rules shared across every cohort and course.</p></div>
            </div>
            <div className="settings-grid settings-grid-admin">
            <section className="panel settings-card settings-card-wide settings-card-institution">
              <div className="panel-head"><h2><span className="head-icon"><Building2 aria-hidden="true" /></span>Institution</h2></div>
              <ApiForm action="/api/institution" method="PATCH" submitLabel="Save" success="Settings saved">
                <label className="field"><span>Name<b className="req" aria-hidden="true">*</b></span><input name="name" minLength={2} maxLength={120} required defaultValue={settings.name} /></label>
              </ApiForm>
            </section>
            <section className="panel settings-card">
              <div className="panel-head"><h2><span className="head-icon"><ClipboardCheck aria-hidden="true" /></span>Attendance</h2></div>
              <ApiForm action="/api/institution" method="PATCH" submitLabel="Save attendance rules" success="Attendance rules saved">
                {num("attendanceTokenSeconds", "QR code lifetime, in seconds", settings.attendanceTokenSeconds, 5, 120, "Shorter is harder to share")}
                <div className="form-row">
                  {num("attendanceOpensBeforeMinutes", "Check-in opens, minutes before start", settings.attendanceOpensBeforeMinutes, 0, 120)}
                  {num("lateAfterMinutes", "Marked late after, minutes", settings.lateAfterMinutes, 0, 120)}
                </div>
              </ApiForm>
            </section>
            <section className="panel settings-card">
              <div className="panel-head"><h2><span className="head-icon"><Bell aria-hidden="true" /></span>Reminders</h2></div>
              <ApiForm action="/api/institution" method="PATCH" submitLabel="Save reminders" success="Reminders saved">
                {num("reminderHours", "Remind students before a deadline, hours", settings.reminderHours, 1, 168)}
                {num("staleReviewDays", "Nudge instructors when a submission has waited, days", settings.staleReviewDays, 1, 30)}
                <p className="metric-note" style={{ margin: 0 }}>Everyone is also reminded an hour before each session.</p>
              </ApiForm>
            </section>
            <section className="panel settings-card">
              <div className="panel-head"><h2><span className="head-icon"><Trophy aria-hidden="true" /></span>Points and late work</h2></div>
              <ApiForm action="/api/institution" method="PATCH" submitLabel="Save scoring" success="Scoring saved">
                <div className="form-row form-row-three">
                  {num("points.easy", "Easy", settings.points.easy, 0, 1000)}
                  {num("points.medium", "Medium", settings.points.medium, 0, 1000)}
                  {num("points.hard", "Hard", settings.points.hard, 0, 1000)}
                </div>
                <p className="metric-note" style={{ margin: 0 }}>Default points for new problems. Existing problems keep their points.</p>
                <div className="form-row">
                  {num("lateSubmissionDays", "Accept late work for, days", settings.lateSubmissionDays, 0, 60, "0 closes at the deadline")}
                  {num("latePenaltyPercent", "Late penalty, % of points", settings.latePenaltyPercent, 0, 100)}
                </div>
              </ApiForm>
            </section>
            <section className="panel settings-card">
              <div className="panel-head"><h2><span className="head-icon"><ListChecks aria-hidden="true" /></span>Evaluation rubric</h2></div>
              <ApiForm action="/api/institution" method="PATCH" submitLabel="Save rubric" success="Rubric saved">
                <label className="field"><span>Criteria<b className="req" aria-hidden="true">*</b></span><span className="optional">one per line, written as “Label: maximum score”</span>
                  <textarea name="rubric" data-lines="" rows={5} required defaultValue={settings.rubric.map(c => `${c.label}: ${c.max}`).join("\n")} />
                </label>
                <p className="metric-note" style={{ margin: 0 }}>The final mark is the total scaled to 100. Past evaluations keep the rubric they were given with.</p>
              </ApiForm>
            </section>
            </div>
          </section>
        )}

        {admin && (
          <section className="settings-group" aria-labelledby="integration-settings-heading">
            <div className="settings-group-head">
              <span className="group-icon" aria-hidden="true"><Plug /></span><div><h2 id="integration-settings-heading">Integrations</h2><p>Let your ERP or another system read students, attendance, marks and progress.</p></div>
            </div>
            <div className="settings-grid settings-grid-admin">
              <section className="panel settings-card">
                <div className="panel-head"><h2><span className="head-icon"><KeyRound aria-hidden="true" /></span>API keys{apiKeys.length > 0 && <b className="count">{apiKeys.length}</b>}</h2>
                  <Modal label="Create API key" title="Create API key">
                    <ApiForm action="/api/api-keys" submitLabel="Create key" success="API key created"
                      reveal={{ field: "key", label: "Your new API key", note: "Copy it now and give it to whoever is setting up the integration. It is shown only once; if it is lost, revoke it and create another." }}>
                      <label className="field"><span>What is it for?<b className="req" aria-hidden="true">*</b></span><input name="name" required minLength={2} maxLength={60} placeholder="College ERP" /></label>
                      <p className="metric-note" style={{ margin: 0 }}>A key can read every cohort and student in your institution. It cannot change anything.</p>
                    </ApiForm>
                  </Modal>
                </div>
                {apiKeys.length === 0
                  ? <p className="prose" style={{ margin: 0 }}>No keys yet. Create one for each system that connects, so you can switch one off without affecting the others.</p>
                  : <div className="problem-list">{apiKeys.map(k => (
                    <div className="problem" key={k.id}>
                      <div><strong>{k.name}</strong><span className="metric-note"><code>{k.prefix}…</code> · {k.lastUsedAt ? <>last used <LocalTime value={new Date(k.lastUsedAt).toISOString()} /></> : "never used"}</span></div>
                      <ActionButton action={`/api/api-keys/${k.id}`} method="DELETE" label="Revoke" className="plain-button row-link" confirm={`Revoke the key "${k.name}"? Any system using it stops working straight away.`} success="Key revoked" />
                    </div>
                  ))}</div>}
              </section>
              <section className="panel settings-card">
                <div className="panel-head"><h2><span className="head-icon"><Plug aria-hidden="true" /></span>How to connect</h2></div>
                <p className="prose" style={{ marginTop: 0 }}>Send the key with every request. All endpoints are read-only and return JSON.</p>
                <pre className="api-example"><code>{`curl ${base}/api/v1/students \\\n  -H "Authorization: Bearer YOUR_KEY"`}</code></pre>
                <ul className="api-endpoints">
                  {ENDPOINTS.map(e => <li key={e.path}><code>GET {e.path}</code><span>{e.about}</span><span className="metric-note">Filters: {e.filters}</span></li>)}
                </ul>
                <p className="metric-note" style={{ marginBottom: 0 }}>Lists return <code>data</code>, <code>total</code> and <code>hasMore</code>; ask for more with <code>page</code> and <code>limit</code> (up to 500). Dates are ISO 8601 in UTC. Each key may make 120 requests a minute.</p>
              </section>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
