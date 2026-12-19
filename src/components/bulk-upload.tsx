"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Download } from "lucide-react";
import { parseCsv } from "@/lib/csv";
import { FileDrop } from "@/components/file-drop";

type Kind = "daily" | "modules" | "curriculum" | "assignments";
type Line = { row: number; cells: string[]; error?: string; note?: string };
type Result = { committed: boolean; valid: number; invalid: number; columns: string[]; rows: Line[] };

const KINDS: Record<Kind, { noun: [string, string]; columns: React.ReactNode; sample: string; file: string }> = {
  daily: {
    noun: ["problem", "problems"], file: "daily-problems-template.csv",
    columns: <>Columns: <strong>title</strong>, and if you like <strong>link</strong>, <strong>difficulty</strong> (easy, medium or hard) and <strong>tags</strong> (separated by |). Problems are given out in the order of the file.</>,
    sample: "title,link,difficulty,tags\nValid Parentheses,https://leetcode.com/problems/valid-parentheses/,easy,stack\nTwo Sum,https://leetcode.com/problems/two-sum/,easy,arrays|hashing\n",
  },
  modules: {
    noun: ["module", "modules"], file: "modules-template.csv",
    columns: <>Columns: <strong>name</strong>, and if you like <strong>position</strong>, <strong>description</strong>, <strong>objectives</strong> (separated by |), <strong>minimum</strong> (solved problems needed, 3 if left empty) and <strong>status</strong> (draft or published). Rows without a position are numbered after the existing modules.</>,
    sample: "name,position,description,objectives,minimum,status\nArrays and Strings,,Core array techniques,Two pointers|Sliding window,3,published\nLinked Lists,,Singly and doubly linked lists,Reversal|Fast and slow pointers,3,draft\n",
  },
  curriculum: {
    noun: ["row", "rows"], file: "curriculum-template.csv",
    columns: <>One row for each module and each thing inside it. Columns: <strong>module</strong>, <strong>type</strong> (module, note, video or practice), <strong>title</strong>, <strong>link</strong>, <strong>difficulty</strong> and <strong>description</strong>. A module that does not exist yet is created; notes need a link and videos a YouTube link.</>,
    sample: "module,type,title,link,difficulty,description\nArrays and Strings,module,,,,Core array techniques\nArrays and Strings,note,Two pointers cheat sheet,https://example.com/two-pointers,,\nArrays and Strings,video,Sliding window explained,https://www.youtube.com/watch?v=dQw4w9WgXcQ,,\nArrays and Strings,practice,Two Sum,https://leetcode.com/problems/two-sum/,easy,\n",
  },
  assignments: {
    noun: ["problem", "problems"], file: "assignments-template.csv",
    columns: <>One row for each problem. Rows with the same <strong>assignment</strong> name become one assignment. Columns: <strong>assignment</strong>, <strong>module</strong> (its name in this cohort&apos;s course), <strong>problem</strong>, and if you like <strong>link</strong>, <strong>difficulty</strong>, <strong>points</strong>, <strong>tags</strong> and <strong>hints</strong> (each separated by |), <strong>deadline</strong> (for example 2026-03-31) and <strong>instructions</strong>. An assignment the cohort already has is skipped.</>,
    sample: "assignment,module,problem,link,difficulty,tags,deadline\nArrays week 1,Arrays and Strings,Two Sum,https://leetcode.com/problems/two-sum/,easy,arrays|hashing,2026-03-31\nArrays week 1,Arrays and Strings,3Sum,https://leetcode.com/problems/3sum/,medium,two pointers,\n",
  },
};

/** Upload a CSV, see what would happen to every row, then add the valid ones. */
export function BulkUpload({ kind, courseId, cohortId }: { kind: Kind; courseId?: string; cohortId?: string }) {
  const router = useRouter();
  const spec = KINDS[kind];
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const count = (n: number) => `${n} ${spec.noun[n === 1 ? 0 : 1]}`;

  async function send(data: Record<string, string>[], commit: boolean) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, courseId, cohortId, rows: data, commit }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Could not read the file");
      setResult(body);
      if (commit) { toast.success(`${count(body.valid)} added`); router.refresh(); }
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : "Could not read the file");
    } finally {
      setBusy(false);
    }
  }

  async function choose(file?: File) {
    setResult(null);
    setRows(null);
    setError("");
    if (!file) return;
    if (file.size > 1_000_000) return setError("That file is larger than 1 MB");
    const parsed = parseCsv(await file.text());
    if (!parsed.length) return setError("The file needs a header line and at least one row");
    setRows(parsed);
    await send(parsed, false);
  }

  function template() {
    const url = URL.createObjectURL(new Blob([spec.sample], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: spec.file }).click();
    URL.revokeObjectURL(url);
  }

  if (result?.committed) {
    return (
      <div className="reveal" role="status">
        <strong>{count(result.valid)} added</strong>
        {result.invalid > 0 && <p>{result.invalid} skipped: {result.rows.filter(r => r.error).map(r => `row ${r.row} (${r.error})`).join("; ")}</p>}
        <div><button type="button" className="button secondary" onClick={() => { setResult(null); setRows(null); }}>Upload another file</button></div>
      </div>
    );
  }
  return (
    <div className="form">
      <p className="prose" style={{ margin: 0 }}>{spec.columns} Nothing is added until you confirm.</p>
      <div><button type="button" className="button secondary small" onClick={template}><Download size={14} aria-hidden="true" /> Download a template</button></div>
      <FileDrop onFile={choose} busy={busy} note={rows ? `${rows.length} ${rows.length === 1 ? "row" : "rows"}` : undefined} />
      {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
      {result && (
        <>
          <p style={{ margin: 0, fontSize: 13 }}><strong>{result.valid}</strong> ready to add{result.invalid > 0 && <> · <strong style={{ color: "#a72d39" }}>{result.invalid}</strong> with problems, which will be skipped</>}</p>
          <div className="table-wrap" style={{ maxHeight: 280 }}>
            <table className="preview-table" style={{ minWidth: 0 }}>
              <thead><tr><th>Row</th>{result.columns.map(c => <th key={c}>{c}</th>)}<th>Result</th></tr></thead>
              <tbody>
                {result.rows.map(r => (
                  <tr key={r.row}><td>{r.row}</td>{r.cells.map((c, i) => <td key={i} style={{ overflowWrap: "anywhere" }}>{c || "—"}</td>)}<td className={r.error ? "bad" : undefined}>{r.error ?? r.note ?? "Ready"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="button" disabled={busy || result.valid === 0} onClick={() => rows && send(rows, true)}>{busy ? "Adding…" : `Add ${count(result.valid)}`}</button>
        </>
      )}
    </div>
  );
}
