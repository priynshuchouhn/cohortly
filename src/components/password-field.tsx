"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/** A password input with a button that shows or hides what was typed. */
export function PasswordField({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  const hintId = hint ? `${input.name}-hint` : undefined;
  return (
    <label className="field">
      <span>{label}<b className="req" aria-hidden="true">*</b></span>
      <span className="password-wrap">
        <input {...input} type={shown ? "text" : "password"} aria-describedby={hintId} />
        <button type="button" className="password-toggle" onClick={() => setShown(s => !s)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown}>
          {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </span>
      {hint && <span className="optional" id={hintId}>{hint}</span>}
    </label>
  );
}
