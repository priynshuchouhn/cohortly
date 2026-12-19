"use client";

import { useEffect, useState } from "react";
import { ask } from "./confirm";
import toast from "react-hot-toast";

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };

/** Install prompt and push notifications for the device this page is open on. */
export function DeviceSettings({ vapidKey }: { vapidKey?: string }) {
  const [state, setState] = useState<"loading" | "unsupported" | "blocked" | "off" | "on">("loading");
  const [busy, setBusy] = useState(false);
  const [installer, setInstaller] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setInstaller(event as BeforeInstallPromptEvent); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    (async () => {
      setStandalone(window.matchMedia("(display-mode: standalone)").matches);
      setIos(/iPad|iPhone|iPod/.test(navigator.userAgent));
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      if (Notification.permission === "denied") return setState("blocked");
      setState((await registration.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  async function enable() {
    if (!vapidKey) return;
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") { setState(Notification.permission === "denied" ? "blocked" : "off"); return; }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
      const res = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
      if (!res.ok) { await subscription.unsubscribe(); throw new Error((await res.json().catch(() => ({}))).error ?? "Could not turn notifications on"); }
      setState("on");
      toast.success("Notifications are on for this device");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not turn notifications on");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
        await subscription.unsubscribe();
      }
      setState("off");
      toast.success("Notifications are off for this device");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div>
        <strong style={{ fontSize: 13 }}>Home screen app</strong>
        <p className="prose" style={{ margin: "4px 0 8px" }}>
          {standalone ? "Cohortly is installed on this device." : ios ? "In Safari, tap Share, then Add to Home Screen." : installer ? "Install Cohortly so it opens like an app." : "Use your browser's Install or Add to Home Screen option to keep Cohortly on this device."}
        </p>
        {installer && !standalone && <button type="button" className="button secondary" onClick={() => installer.prompt().then(() => setInstaller(null))}>Install Cohortly</button>}
      </div>
      <div>
        <strong style={{ fontSize: 13 }}>Push notifications</strong>
        <p className="prose" style={{ margin: "4px 0 8px" }} aria-live="polite">
          {!vapidKey ? "Push notifications are not set up on this server. Everything still arrives in your inbox."
            : state === "loading" ? "Checking this device…"
            : state === "unsupported" ? (ios ? "On iPhone and iPad, add Cohortly to your Home Screen first, then open it from there to turn notifications on." : "This browser does not support push notifications.")
            : state === "blocked" ? "Notifications are blocked for this site. Allow them in your browser's site settings, then reload."
            : state === "on" ? "This device gets a notification for feedback, deadlines, sessions and replies."
            : "Get feedback, deadline and session alerts on this device."}
        </p>
        {vapidKey && state === "off" && <button type="button" className="button" disabled={busy} onClick={enable}>{busy ? "Turning on…" : "Turn on notifications"}</button>}
        {vapidKey && state === "on" && <button type="button" className="button secondary" disabled={busy} onClick={disable}>Turn off on this device</button>}
      </div>
    </div>
  );
}

/** Creates the private calendar link and lets the user copy it. */
export function CalendarLink({ exists }: { exists: boolean }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    if (exists && !(await ask("Create a new link? Calendars using the old link will stop updating.", { title: "Replace the calendar link?", confirmLabel: "Create new link" }))) return;
    setBusy(true);
    try {
      const res = await fetch("/api/calendar", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not create the link");
      setUrl(data.url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the link");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 10 }}>
      <p className="prose" style={{ margin: 0 }}>Subscribe in Google Calendar, Apple Calendar or Outlook to see your sessions and deadlines there. The link is private to you: anyone who has it can see your schedule.</p>
      {url ? (
        <>
          <div className="copy-row">
            <input readOnly value={url} aria-label="Calendar link" onFocus={e => e.currentTarget.select()} />
            <button type="button" className="button" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Link copied"))}>Copy</button>
          </div>
          <p className="metric-note" style={{ margin: 0 }}>Copy it now. It is not shown again, but you can always create a new one. Calendar apps refresh every few hours.</p>
        </>
      ) : (
        <div><button type="button" className="button secondary" disabled={busy} onClick={create}>{exists ? "Replace calendar link" : "Create calendar link"}</button>{exists && <span className="metric-note" style={{ marginLeft: 10 }}>You already have a link in use.</span>}</div>
      )}
    </div>
  );
}
