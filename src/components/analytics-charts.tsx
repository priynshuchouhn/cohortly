"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const INK = "#12223b", BLUE = "#315ee7", MUTED = "#667085", LINE = "#dce3ed";
const tooltip = { contentStyle: { borderRadius: 10, border: `1px solid ${LINE}`, fontSize: 12, color: INK }, cursor: { fill: "#f5f7fb" } };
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
