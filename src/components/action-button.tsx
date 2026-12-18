"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

type Props = {
  action: string;
  method?: "POST" | "PATCH" | "DELETE";
  body?: unknown;
  label: React.ReactNode;
  /** Asked before the request is sent. */
  confirm?: string;
  success?: string;
  redirectTo?: string;
  className?: string;
  title?: string;
  disabled?: boolean;
};

/** A button that performs one API call and refreshes the page data. */
export function ActionButton({ action, method = "POST", body, label, confirm, success, redirectTo, className = "button secondary", title, disabled }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run() {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    try {
      const r = await fetch(action, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return void toast.error(json.error || "That did not work. Try again.");
      if (success) toast.success(success);
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return <button type="button" className={className} title={title} disabled={busy || disabled} onClick={run}>{label}</button>;
}
