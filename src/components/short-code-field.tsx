"use client";
import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { shortCodeFrom } from "@/lib/short-code";

/**
 * The Name and Short code fields of a new cohort. The code writes itself from the name as it is
 * typed; once someone edits the code by hand it is left alone, until they ask for a new one.
 */
export function NameAndShortCode() {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const own = useRef(false);
  // The random ending is chosen once per form, so the code does not flicker with every key press.
  const [seed, setSeed] = useState(() => [Math.random(), Math.random()]);
  const make = (from: string, s = seed) => { let i = 0; return from.trim().length < 2 ? "" : shortCodeFrom(from, () => s[i++ % 2]); };

  function regenerate() {
    const next = [Math.random(), Math.random()];
    own.current = false;
    setSeed(next);
    setCode(make(name, next));
  }

  return (
    <>
      <label className="field"><span>Name<b className="req" aria-hidden="true">*</b></span>
        <input name="name" minLength={2} required placeholder="DSA Autumn 2027" value={name} onChange={e => { setName(e.target.value); if (!own.current) setCode(make(e.target.value)); }} />
      </label>
      <div className="field">
        <label htmlFor="cohort-short-code"><span>Short code<b className="req" aria-hidden="true">*</b></span></label>
        <div className="input-with-button">
          <input id="cohort-short-code" name="code" minLength={2} maxLength={12} required placeholder="Made from the name" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={e => { own.current = true; setCode(e.target.value.toUpperCase()); }} aria-describedby="cohort-short-code-note" />
          <button type="button" className="button secondary" onClick={regenerate} disabled={name.trim().length < 2}><RefreshCw size={14} aria-hidden="true" /> New code</button>
        </div>
        <span className="metric-note" id="cohort-short-code-note">A short label for the cohort in lists and exports. Made from the name; you can change it.</span>
      </div>
    </>
  );
}

/** The short code box when editing a cohort: whatever is typed becomes capitals. */
export function ShortCodeInput({ initial }: { initial: string }) {
  const [code, setCode] = useState(initial.toUpperCase());
  return <input name="code" minLength={2} maxLength={12} required autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} onChange={e => setCode(e.target.value.toUpperCase())} />;
}
