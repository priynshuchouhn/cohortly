"use client";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Theme tokens, so the charts follow the light and dark themes.
const INK = "var(--ink)", BLUE = "#4f7df0", MUTED = "var(--muted)", LINE = "var(--line)";
const tooltip = { contentStyle: { borderRadius: 10, border: `1px solid ${LINE}`, fontSize: 12, color: INK, background: "var(--surface)" }, cursor: { fill: "var(--surface-2)" } };
const axis = { tick: { fontSize: 11, fill: MUTED }, stroke: LINE };

export function AttendanceChart({ data }: { data: { label: string; title: string; rate: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
        <CartesianGrid stroke={LINE} vertical={false} />
        <XAxis dataKey="label" {...axis} />
        <YAxis domain={[0, 100]} unit="%" {...axis} />
        <Tooltip {...tooltip} formatter={value => [`${value}%`, "Attendance"]} labelFormatter={(_, items) => items?.[0]?.payload?.title ?? ""} />
        <Line type="monotone" dataKey="rate" stroke={BLUE} strokeWidth={2} dot={{ r: 3, fill: BLUE }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function StatusChart({ data }: { data: { status: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} layout="vertical" margin={{ top: 8, right: 16, bottom: 0, left: 40 }}>
        <CartesianGrid stroke={LINE} horizontal={false} />
        <XAxis type="number" allowDecimals={false} {...axis} />
        <YAxis type="category" dataKey="status" width={120} {...axis} />
        <Tooltip {...tooltip} formatter={value => [value, "Submissions"]} />
        <Bar dataKey="count" fill={BLUE} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** A student's marks in the order they were given. */
export function MarksChart({ data }: { data: { label: string; title: string; marks: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
        <CartesianGrid stroke={LINE} vertical={false} />
        <XAxis dataKey="label" {...axis} />
        <YAxis domain={[0, 100]} {...axis} />
        <Tooltip {...tooltip} formatter={value => [`${value}/100`, "Marks"]} labelFormatter={(_, items) => items?.[0]?.payload?.title ?? ""} />
        <Line type="monotone" dataKey="marks" stroke={BLUE} strokeWidth={2} dot={{ r: 4, fill: BLUE, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

// Fixed order, so a cohort keeps its colour whichever others are shown beside it.
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

/** Approved solutions per week, one line per cohort. */
export function TrendChart({ data, series }: { data: Record<string, string | number>[]; series: string[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
        <CartesianGrid stroke={LINE} vertical={false} />
        <XAxis dataKey="week" {...axis} />
        <YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltip} labelFormatter={label => `Week ending ${label}`} />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: INK }} formatter={value => <span style={{ color: INK }}>{value}</span>} />
        {series.slice(0, SERIES.length).map((name, i) => (
          <Line key={name} type="monotone" dataKey={name} stroke={SERIES[i]} strokeWidth={2} dot={{ r: 4, fill: SERIES[i], stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
