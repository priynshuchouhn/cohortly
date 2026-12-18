"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { parseCsv } from "@/lib/csv";
import { FileDrop } from "@/components/file-drop";

type Row = { row: number; name: string; email: string; role: string; cohort: string; error?: string; temporaryPassword?: string };
type Result = { committed: boolean; valid: number; invalid: number; rows: Row[] };

const SAMPLE = "name,email,role,cohort,leetcode\nAsha Rao,asha@example.com,student,DSA27,asha_codes\n";

/** Upload a CSV, see what would happen to every row, then create the valid ones. */
export function ImportPeople() {
  const router = useRouter();
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(data: Record<string, string>[], commit: boolean) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/people/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rows: data, commit }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Could not read the file");
      setResult(body);
      if (commit) { toast.success(`${body.valid} ${body.valid === 1 ? "account" : "accounts"} created`); router.refresh(); }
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
    if (!file) return;
    if (file.size > 1_000_000) return setError("That file is larger than 1 MB");
    const parsed = parseCsv(await file.text());
    if (!parsed.length) return setError("The file has a header line but no rows");
    setRows(parsed);
    await send(parsed, false);
  }

  function download(name: string, text: string) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    URL.revokeObjectURL(url);
  }
  const quote = (v: string) => `"${v.replaceAll('"', '""')}"`;

  const created = result?.committed ? result.rows.filter(r => r.temporaryPassword) : [];
  return (
    <div className="form">
      {!result?.committed && (
        <>
          <p className="prose" style={{ margin: 0 }}>Columns: <strong>name</strong>, <strong>email</strong>, and optionally <strong>role</strong> (student or instructor), <strong>cohort</strong> (its short code) and <strong>leetcode</strong>. Nothing is created until you confirm. <button type="button" className="plain-button row-link" onClick={() => download("people-template.csv", SAMPLE)}>Download a template</button></p>
          <FileDrop onFile={choose} busy={busy} note={rows ? `${rows.length} ${rows.length === 1 ? "row" : "rows"}` : undefined} />
        </>
      )}
      {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
      {result && !result.committed && (
        <>
          <p style={{ margin: 0, fontSize: 13 }}><strong>{result.valid}</strong> ready to create{result.invalid > 0 && <> · <strong style={{ color: "#a72d39" }}>{result.invalid}</strong> with problems, which will be skipped</>}</p>
          <div className="table-wrap" style={{ maxHeight: 280 }}>
            <table className="preview-table" style={{ minWidth: 0 }}>
              <thead><tr><th>Row</th><th>Name</th><th>Email</th><th>Role</th><th>Cohort</th><th>Result</th></tr></thead>
              <tbody>
                {result.rows.map(r => (
                  <tr key={r.row}><td>{r.row}</td><td>{r.name || "—"}</td><td>{r.email || "—"}</td><td>{r.role?.toLowerCase()}</td><td>{r.cohort || "—"}</td><td className={r.error ? "bad" : undefined}>{r.error ?? "Ready"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="button" disabled={busy || result.valid === 0} onClick={() => rows && send(rows, true)}>{busy ? "Creating…" : `Create ${result.valid} ${result.valid === 1 ? "account" : "accounts"}`}</button>
        </>
      )}
      {result?.committed && (
        <div className="reveal" role="status">
          <strong>{created.length} {created.length === 1 ? "account" : "accounts"} created</strong>
          <p>Each person has a temporary password they must replace at first sign-in. The passwords are shown only now: download the list and share each one privately.</p>
          <div><button type="button" className="button" onClick={() => download("new-accounts.csv", ["name,email,temporary password", ...created.map(r => [r.name, r.email, r.temporaryPassword!].map(quote).join(","))].join("\n"))}>Download passwords</button></div>
          {result.invalid > 0 && <p>{result.invalid} {result.invalid === 1 ? "row was" : "rows were"} skipped: {result.rows.filter(r => r.error).map(r => `row ${r.row} (${r.error})`).join("; ")}</p>}
        </div>
      )}
    </div>
  );
}
