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
          <label className="field"><span>Language<b className="req" aria-hidden="true">*</b></span><select name="language" defaultValue={language ?? "PYTHON"} required>
              <option value="PYTHON">Python</option>
              <option value="JAVA">Java</option>
              <option value="CPP">C++</option>
              <option value="JAVASCRIPT">JavaScript</option>
            </select>
          </label>
          <label className="field"><span>Solution code<b className="req" aria-hidden="true">*</b></span><textarea name="code" className="code-input" rows={14} minLength={10} spellCheck={false} required placeholder="Paste your accepted solution" />
          </label>
        </>
      )}
      {kind === "LINK" && (
        <label className="field"><span>Link to your work<b className="req" aria-hidden="true">*</b></span><span className="optional">a repository or a live site your instructor can open</span>
          <input name="link" type="url" required placeholder="https://github.com/you/project" />
        </label>
      )}
      {kind === "TEXT" && (
        <label className="field"><span>Your answer<b className="req" aria-hidden="true">*</b></span><textarea name="code" rows={12} minLength={10} required placeholder="Write your answer here" />
        </label>
      )}
      <label className="field">{kind === "CODE" ? "Explain your approach" : "Notes for your reviewer"} 
        <textarea name="explanation" rows={3} placeholder={kind === "CODE" ? "The idea, and its time and space complexity" : "Anything they should know before they look"} />
      </label>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ padding: 0, fontWeight: 600, fontSize: 14, marginBottom: 6 }}>How sure are you that this is right? </legend>
        <span className="segmented">
          <label><input type="radio" name="confidence" value="GUESSED" />Guessing</label>
          <label><input type="radio" name="confidence" value="UNSURE" />Not sure</label>
          <label><input type="radio" name="confidence" value="SURE" />Sure</label>
        </span>
      </fieldset>
      <AudioRecorder name="audioUploadId" required={audioRequired} />
      {kind === "CODE" && (
        <label className="field">LeetCode submission link 
          <input name="leetcodeUrl" type="url" placeholder="https://leetcode.com/problems/…/submissions/…" />
        </label>
      )}
    </>
  );
}
