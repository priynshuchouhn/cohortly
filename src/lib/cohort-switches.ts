import { connectDb } from "./db";
import { Cohort } from "./models";
import type { SessionUser } from "./auth";

/** What a student's cohort lets them use. Staff always have both. */
export async function switchesFor(user: SessionUser): Promise<{ messages: boolean; office: boolean }> {
  if (user.role !== "STUDENT" || !user.cohortId) return { messages: true, office: true };
  await connectDb();
  const cohort = await Cohort.findOne({ _id: user.cohortId, institutionId: user.institutionId }).select("messagesOff officeHoursOff").lean() as { messagesOff?: boolean; officeHoursOff?: boolean } | null;
  return { messages: !cohort?.messagesOff, office: !cohort?.officeHoursOff };
}

/** The cohorts of an institution where private messages are switched off. */
export async function messagesOffCohorts(institutionId: string): Promise<string[]> {
  await connectDb();
  return (await Cohort.find({ institutionId, messagesOff: true }).distinct("_id")).map(String);
}
