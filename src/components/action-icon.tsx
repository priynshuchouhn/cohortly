import { createElement } from "react";
import { CalendarPlus, KeyRound, Save, Users, Check, Copy, Download, Eye, EyeOff, MessageSquare, Pencil, Plus, RefreshCw, RotateCcw, Send, Trash2, Upload, UserPlus, X, type LucideIcon } from "lucide-react";

/** The icon for a button, chosen from the verb its label starts with. Order matters: the first match wins. */
const RULES: [RegExp, LucideIcon][] = [
  [/^(delete|remove)\b/i, Trash2],
  [/^(edit|rename|hints)\b/i, Pencil],
  [/^(upload|import)\b/i, Upload],
  [/^(download|export)\b|\bcsv$/i, Download],
  [/^unpublish\b/i, EyeOff],
  [/^publish\b/i, Eye],
  [/^(approve|mark|solved)\b/i, Check],
  [/^(decline|cancel|close)\b/i, X],
  [/^(reopen|restore)\b/i, RotateCcw],
  [/^sync\b/i, RefreshCw],
  [/^book\b/i, CalendarPlus],
  [/^copy\b/i, Copy],
  [/^post\b/i, Send],
  [/^assign\b/i, UserPlus],
  [/^(answer|help answer|leave feedback)\b/i, MessageSquare],
  [/^save\b/i, Save],
  [/^(send|submit|reply)\b/i, Send],
  [/^reset password\b/i, KeyRound],
  [/^(set|give)\b/i, Check],
  [/^pair\b/i, Users],
  [/^(add|new|create|schedule|ask|open slots|start a)\b/i, Plus],
];

export function iconFor(label: string): LucideIcon | null {
  return RULES.find(([pattern]) => pattern.test(label.trim()))?.[1] ?? null;
}

/** A text label with its action icon in front, when the label names a known action. */
export function ActionLabel({ label }: { label: React.ReactNode }) {
  const icon = typeof label === "string" ? iconFor(label) : null;
  if (!icon) return <>{label}</>;
  return <span className="action-label">{createElement(icon, { size: 15, "aria-hidden": true })}{label}</span>;
}
