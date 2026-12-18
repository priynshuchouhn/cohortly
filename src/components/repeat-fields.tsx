"use client";

import { useState } from "react";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Optional weekly repetition for a new session. Sends nothing unless it is switched on. */
export function RepeatFields() {
  const [on, setOn] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  const [weeks, setWeeks] = useState(12);
  // The form reads this hidden field as JSON. Weekdays are in the browser's timezone, so the offset goes with them.
  const value = on ? JSON.stringify({ weeks, weekdays: days, tzOffset: new Date().getTimezoneOffset() }) : "";
  const count = (days.length || 1) * weeks;
  return (
    <fieldset className="rows">
      <legend>Repeat</legend>
      <label className="check"><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> Repeat every week</label>
      {on && (
        <>
          <div className="weekdays" role="group" aria-label="Days of the week">
            {DAYS.map((day, i) => (
              <label key={day}><input type="checkbox" checked={days.includes(i)} onChange={e => setDays(e.target.checked ? [...days, i] : days.filter(d => d !== i))} />{day}</label>
            ))}
          </div>
          <label className="rubric-row">For how many weeks<span><input type="number" min={1} max={26} value={weeks} onChange={e => setWeeks(Math.min(26, Math.max(1, Number(e.target.value) || 1)))} aria-label="Number of weeks" /></span></label>
          <p className="metric-note" style={{ margin: 0 }}>{days.length ? `Up to ${count} sessions` : `${weeks} sessions, on the same weekday as the start date`}, each at the same time and length. Days before the start date are skipped.</p>
        </>
      )}
      {on && <input type="hidden" name="repeat" data-json="" value={value} readOnly />}
    </fieldset>
  );
}
