"use client";

const pad = (n: number) => String(n).padStart(2, "0");
const local = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** A date-time field pre-filled in the viewer's own timezone, which the server cannot know. */
export function DateTimeInput({ name, value, required, clearable }: { name: string; value?: string; required?: boolean; clearable?: boolean }) {
  return (
    <input
      name={name}
      type="datetime-local"
      required={required}
      data-empty={clearable ? "null" : undefined}
      ref={el => { if (el && value && !el.dataset.filled) { el.value = local(value); el.dataset.filled = "1"; } }}
    />
  );
}

/** A timestamp shown in the viewer's timezone. */
export function LocalTime({ value, date = true, time = true }: { value: string; date?: boolean; time?: boolean }) {
  const d = new Date(value);
  const text = [date && d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }), time && d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })].filter(Boolean).join(", ");
  return <time dateTime={value} suppressHydrationWarning>{text}</time>;
}
