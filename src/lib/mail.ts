import crypto from "crypto";
import { connectDb } from "./db";
import { User } from "./models";

export type Email = { to: string; subject: string; text: string };

/** What was "sent" when no mail server is configured. Tests read it; development prints it. */
export const outbox: Email[] = [];
export const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
export const mailConfigured = () => Boolean(process.env.SMTP_URL);

let transport: { sendMail(message: Record<string, unknown>): Promise<unknown> } | undefined;

/**
 * Sends one email through the SMTP server in SMTP_URL. Without one, the message is printed to the
 * server log instead, so links can still be followed during development. Never throws: a mail
 * failure must not undo the action that caused it.
 */
export async function sendEmail(email: Email) {
  try {
    if (!mailConfigured()) {
      outbox.push(email);
      if (outbox.length > 200) outbox.shift();
      if (process.env.NODE_ENV !== "test") console.info(`[email not sent: SMTP_URL is not set]\n  To: ${email.to}\n  Subject: ${email.subject}\n  ${email.text.replaceAll("\n", "\n  ")}`);
      return false;
    }
    transport ??= (await import("nodemailer")).default.createTransport(process.env.SMTP_URL);
    await transport.sendMail({ from: process.env.MAIL_FROM || "Cohortly <no-reply@localhost>", to: email.to, subject: email.subject, text: `${email.text}\n\n—\nCohortly · ${appUrl()}` });
    return true;
  } catch (error) {
    console.error("Could not send email", error);
    return false;
  }
}

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** A single-use link token for setting a password. Only its hash is stored. */
export async function issuePasswordToken(userId: unknown, hours: number) {
  await connectDb();
  const token = crypto.randomBytes(32).toString("hex");
  await User.updateOne({ _id: userId }, { resetTokenHash: hash(token), resetTokenExpires: new Date(Date.now() + hours * 3_600_000) });
  return token;
}

export async function userForPasswordToken(token: string) {
  await connectDb();
  return User.findOne({ resetTokenHash: hash(token), resetTokenExpires: { $gt: new Date() }, status: "ACTIVE" }).select("+resetTokenHash");
}

export async function sendPasswordReset(user: { _id: unknown; name: string; email: string }) {
  const token = await issuePasswordToken(user._id, 1);
  return sendEmail({ to: user.email, subject: "Reset your Cohortly password", text: `Hi ${user.name.split(" ")[0]},\n\nUse this link to choose a new password. It works once and expires in one hour.\n\n${appUrl()}/reset-password?token=${token}\n\nIf you did not ask for this, you can ignore this email. Your password has not changed.` });
}

export async function sendInvite(user: { _id: unknown; name: string; email: string; role: string }, institution: string) {
  const token = await issuePasswordToken(user._id, 72);
  return sendEmail({ to: user.email, subject: `You have been added to ${institution} on Cohortly`, text: `Hi ${user.name.split(" ")[0]},\n\n${institution} has created a ${user.role.toLowerCase()} account for you on Cohortly.\n\nChoose your password to get started. This link works once and expires in three days.\n\n${appUrl()}/reset-password?token=${token}&welcome=1\n\nAfter that, sign in at ${appUrl()}/login with this email address.` });
}
