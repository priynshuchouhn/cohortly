import { AudioRecorder } from "./audio-recorder";

/** Inputs shared by the first submission and every resubmission. */
export function SolutionFields({ assignmentId, problemId, language, audioRequired }: { assignmentId: string; problemId: string; language?: string; audioRequired?: boolean }) {
  return (
    <>
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="problemId" value={problemId} />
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
      <label className="field">Explain your approach <span className="optional">optional</span>
        <textarea name="explanation" rows={3} placeholder="The idea, and its time and space complexity" />
      </label>
      <AudioRecorder name="audioUploadId" required={audioRequired} />
      <label className="field">LeetCode submission link <span className="optional">optional</span>
        <input name="leetcodeUrl" type="url" placeholder="https://leetcode.com/problems/…/submissions/…" />
      </label>
    </>
  );
}
