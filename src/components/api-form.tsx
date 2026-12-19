"use client";
import { Check, Copy } from "lucide-react";
import { ActionLabel } from "./action-icon";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

type Props = {
  /** API path the form sends JSON to. */
  action: string;
  method?: "POST" | "PATCH" | "PUT";
  submitLabel: string;
  /** Toast shown when the request succeeds. */
  success: string;
  /** Where to go afterwards. Without it, the enclosing dialog closes and the page data refreshes. */
  redirectTo?: string;
  /** A response field to show once before finishing, such as a temporary password. */
  reveal?: { field: string; label: string; note: string };
  children: React.ReactNode;
};

/** Posts its named inputs as JSON and reports validation errors from the API. */
export function ApiForm({ action, method = "POST", submitLabel, success, redirectTo, reveal, children }: Props) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body: Record<string, unknown> = {};
    // A dotted name such as "points.easy" becomes a nested object.
    const put = (name: string, value: unknown) => {
      const parts = name.split(".");
      let target = body;
      for (const part of parts.slice(0, -1)) target = (target[part] ??= {}) as Record<string, unknown>;
      target[parts[parts.length - 1]] = value;
    };
    for (const el of Array.from(form.elements) as (HTMLInputElement | HTMLSelectElement)[]) {
      if (!el.name || el.type === "file") continue;
      if (el instanceof HTMLInputElement && el.type === "checkbox") { put(el.name, el.checked); continue; }
      // Only the chosen radio in a group counts.
      if (el instanceof HTMLInputElement && el.type === "radio" && !el.checked) continue;
      if (el instanceof HTMLSelectElement && el.multiple) { put(el.name, Array.from(el.selectedOptions, o => (el.dataset.number !== undefined ? Number(o.value) : o.value))); continue; }
      // data-lines turns a textarea into a list, one entry per line.
      if (el.dataset.lines !== undefined) { put(el.name, el.value.split("\n").map(line => line.trim()).filter(Boolean)); continue; }
      if (el.value === "") {
        // data-empty="null" lets an edit form clear an optional value instead of leaving it unchanged.
        if (el.dataset.empty === "null") put(el.name, null);
        continue;
      }
      // Local date-times are sent as absolute instants so the server's timezone does not matter.
      put(el.name,
        el.dataset.json !== undefined ? JSON.parse(el.value)
        : el.type === "datetime-local" ? new Date(el.value).toISOString()
        : el.type === "number" || el.dataset.number !== undefined ? Number(el.value)
        : el.value);
    }
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      const r = await fetch(action, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(json.error || "Something went wrong. Try again.");
        setFieldErrors(json.fields || {});
        return;
      }
      toast.success(success);
      if (method === "POST") form.reset();
      router.refresh();
      if (reveal && json[reveal.field]) return setRevealed(String(json[reveal.field]));
      if (redirectTo) router.push(redirectTo);
      else form.closest("dialog")?.close();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!revealed) return;
    let done = false;
    try {
      await navigator.clipboard.writeText(revealed);
      done = true;
    } catch {
      // Browsers that block the clipboard API (older ones, or pages inside a frame) still allow the older way.
      const area = document.createElement("textarea");
      area.value = revealed;
      area.style.cssText = "position:fixed;opacity:0";
      // Inside an open dialog, only elements within it can take focus.
      (document.querySelector("dialog[open]") ?? document.body).appendChild(area);
      area.select();
      try { done = document.execCommand("copy"); } catch { done = false; }
      area.remove();
    }
    if (!done) return void toast.error("Could not copy. Select the text and copy it yourself.");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (revealed && reveal) {
    return (
      <div className="form">
        <div className="reveal">
          <span>{reveal.label}</span>
          <div className="reveal-row">
            <code>{revealed}</code>
            <button type="button" className="button secondary small" onClick={copy} aria-live="polite">
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p>{reveal.note}</p>
        </div>
        <button
          type="button"
          className="button"
          onClick={e => { const dialog = e.currentTarget.closest("dialog"); setRevealed(null); dialog?.close(); }}
        >
          Done
        </button>
      </div>
    );
  }

  const details = Object.entries(fieldErrors).filter(([, messages]) => messages?.length);
  return (
    <form className="form" onSubmit={submit}>
      {error && (
        <div className="error" role="alert">
          {error}
          {details.length > 0 && <ul>{details.map(([name, messages]) => <li key={name}>{name}: {messages.join(", ")}</li>)}</ul>}
        </div>
      )}
      {children}
      <button className="button" disabled={busy}>{busy ? "Saving…" : <ActionLabel label={submitLabel} />}</button>
    </form>
  );
}
