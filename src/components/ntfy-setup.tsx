"use client";
import { useState } from "react";
import { ask } from "./confirm";
import toast from "react-hot-toast";

/** Phone notifications through the free ntfy app: shows the person's private channel and how to subscribe to it. */
export function NtfySetup({ initial, server, enabled }: { initial?: string; server: string; enabled: boolean }) {
  const [topic, setTopic] = useState(initial);
  const [busy, setBusy] = useState(false);
  const host = server.replace(/^https?:\/\//, "");
  const custom = host !== "ntfy.sh";

  async function connect(rotate = false) {
    if (rotate && !(await ask("Make a new channel? The old one stops working and you will need to subscribe again.", { title: "Replace your channel?", confirmLabel: "Make new channel" }))) return;
    setBusy(true);
    try {
      const r = await fetch("/api/account/ntfy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rotate }) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return void toast.error(json.error ?? "Could not set that up.");
      setTopic(json.topic);
      if (json.delivered) toast.success(topic && !rotate ? "Test notification sent" : "Channel ready. Subscribe to it in the ntfy app.");
      else toast.error("Channel saved, but the ntfy server could not be reached.");
    } finally { setBusy(false); }
  }
  async function disconnect() {
    setBusy(true);
    try {
      const r = await fetch("/api/account/ntfy", { method: "DELETE" });
      if (!r.ok) return void toast.error("Could not turn that off.");
      setTopic(undefined);
      toast.success("ntfy notifications off");
    } finally { setBusy(false); }
  }

  if (!enabled) return <p className="metric-note" style={{ margin: 0 }}>ntfy is turned off on this server.</p>;
  if (!topic) {
    return (
      <>
        <p className="metric-note" style={{ margin: "0 0 12px" }}>Get feedback, reminders and announcements on your phone with ntfy, a free app that needs no account.</p>
        <button className="button secondary" onClick={() => connect()} disabled={busy}>{busy ? "Setting up…" : "Set up ntfy"}</button>
      </>
    );
  }
  return (
    <div className="ntfy">
      <ol>
        <li>Install <b>ntfy</b> from the <a className="link" href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noreferrer">Play Store</a>, <a className="link" href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noreferrer">App Store</a> or <a className="link" href="https://f-droid.org/packages/io.heckel.ntfy/" target="_blank" rel="noreferrer">F-Droid</a>. No sign-up is needed.</li>
        <li>Open it and tap <b>+</b> (Subscribe to topic).</li>
        <li>Paste your channel ID below as the topic name{custom ? <>, turn on <b>Use another server</b> and enter <code>{server}</code></> : null}, then tap <b>Subscribe</b>.</li>
        <li>Tap <b>Send a test</b> here. It should arrive within a few seconds.</li>
      </ol>
      <label className="field">Your channel ID
        <span className="copy-row">
          <input readOnly value={topic} onFocus={e => e.currentTarget.select()} aria-describedby="ntfy-secret" />
          <button type="button" className="button secondary" onClick={() => navigator.clipboard.writeText(topic).then(() => toast.success("Channel ID copied"), () => toast.error("Could not copy. Select it and copy by hand."))}>Copy</button>
        </span>
      </label>
      <p className="metric-note" id="ntfy-secret" style={{ margin: "6px 0 12px" }}>Keep this private. Anyone who has it can read your notifications. On a computer you can also open <a className="link" href={`${server}/${topic}`} target="_blank" rel="noreferrer">{host}/{topic.slice(0, 14)}…</a></p>
      <p style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: 0 }}>
        <button className="button secondary" onClick={() => connect()} disabled={busy}>Send a test</button>
        <button className="plain-button link" onClick={() => connect(true)} disabled={busy}>Make a new channel</button>
        <button className="plain-button link" onClick={disconnect} disabled={busy}>Turn off</button>
      </p>
    </div>
  );
}
