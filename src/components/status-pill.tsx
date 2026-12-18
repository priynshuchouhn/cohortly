/** Plain-language names for where a submission stands, so nobody has to decode an internal status. */
const LABELS: Record<string, { text: string; tone: string }> = {
  SUBMITTED: { text: "Waiting for review", tone: "blue" },
  AWAITING_INSTRUCTOR_REVIEW: { text: "Waiting for review", tone: "blue" },
  RESUBMITTED: { text: "Resubmitted, waiting for review", tone: "blue" },
  AWAITING_PEER_REVIEW: { text: "With a classmate for review", tone: "blue" },
  APPROVED: { text: "Approved", tone: "" },
  CHANGES_REQUESTED: { text: "Changes needed", tone: "amber" },
  REJECTED: { text: "Not accepted", tone: "red" },
};

export const statusText = (status: string) => LABELS[status]?.text ?? status.toLowerCase().replaceAll("_", " ");

export function StatusPill({ status }: { status: string }) {
  return <span className={`pill ${LABELS[status]?.tone ?? "grey"}`}>{statusText(status)}</span>;
}
