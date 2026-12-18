import { AudioRecorder } from "./audio-recorder";

export type ProblemKind = "CODE" | "LINK" | "TEXT";

/** Inputs shared by the first submission and every resubmission. What is asked for depends on the problem. */
export function SolutionFields({ assignmentId, problemId, language, audioRequired, kind = "CODE" }: { assignmentId: string; problemId: string; language?: string; audioRequired?: boolean; kind?: ProblemKind }) {
  return (
    <>
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="problemId" value={problemId} />
      {kind === "CODE" && (
        <>
          <label className="field">Language
            <select name="language" defaultValue={language ?? "PYTHON"} required>
              <option value="PYTHON">Python</option>
              <option value="JAVA">Java</option>
              <option value="CPP">C++</option>
              <option value="JAVASCRIPT">JavaScript</option>
            </select>
          </label>
          <label className="field">Solution code
            <textarea name="code" className="code-input" rows={14} minLength={10} spellCheck={false} required placeholder="Paste your accepted solution" />
          </label>
        </>
      )}
      {kind === "LINK" && (
        <label className="field">Link to your work <span className="optional">a repository or a live site your instructor can open</span>
          <input name="link" type="url" required placeholder="https://github.com/you/project" />
        </label>
      )}
      {kind === "TEXT" && (
        <label className="field">Your answer
          <textarea name="code" rows={12} minLength={10} required placeholder="Write your answer here" />
        </label>
      )}
      <label className="field">{kind === "CODE" ? "Explain your approach" : "Notes for your reviewer"} <span className="optional">optional</span>
        <textarea name="explanation" rows={3} placeholder={kind === "CODE" ? "The idea, and its time and space complexity" : "Anything they should know before they look"} />
      </label>
      <AudioRecorder name="audioUploadId" required={audioRequired} />
      {kind === "CODE" && (
        <label className="field">LeetCode submission link <span className="optional">optional</span>
          <input name="leetcodeUrl" type="url" placeholder="https://leetcode.com/problems/…/submissions/…" />
        </label>
      )}
    </>
  );
}
