import crypto from "crypto";
import { connectDb } from "./db";
import { User } from "./models";
import { letterHtml, letterText, type Letter } from "./mail-html";

/** `text` is always sent. A `letter` adds the branded HTML version and, when `text` is empty, writes the text too. */
export type Email = { to: string; subject: string; text?: string; letter?: Letter };

/** What was "sent" when no mail server is configured. Tests read it; development prints it. */
export const outbox: { to: string; subject: string; text: string }[] = [];
export const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
/** Resend is used when its key is set; otherwise an SMTP server, if one is configured. */
const provider = () => (process.env.RESEND_API_KEY ? "resend" : process.env.SMTP_URL ? "smtp" : null);
export const mailConfigured = () => provider() !== null;
// Resend only accepts a sender on a domain verified in its dashboard. Its shared test sender works
// before that, but delivers to the Resend account owner's own address only.
const sender = () => process.env.MAIL_FROM || (provider() === "resend" ? "Cohortly <onboarding@resend.dev>" : "Cohortly <no-reply@localhost>");

let transport: { sendMail(message: Record<string, unknown>): Promise<unknown> } | undefined;

async function viaResend(message: { from: string; to: string; subject: string; text: string; html?: string }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: message.from, to: [message.to], subject: message.subject, text: message.text, ...(message.html ? { html: message.html } : {}) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    // Resend explains refusals (unverified domain, test sender limits) in the body; the key is never logged.
    const detail = await res.json().then(b => b?.message ?? b?.name, () => undefined);
    throw new Error(`Resend refused the email (${res.status})${detail ? `: ${detail}` : ""}`);
  }
}

/**
 * Sends one email through Resend (RESEND_API_KEY) or an SMTP server (SMTP_URL). With neither, the
 * message is printed to the server log instead, so links can still be followed during development.
 * Never throws: a mail failure must not undo the action that caused it.
 */
export async function sendEmail(input: Email) {
  try {
    const email = { to: input.to, subject: input.subject, text: input.text || (input.letter ? letterText(input.letter) : "") };
    const via = provider();
    if (!via) {
      outbox.push(email);
      if (outbox.length > 200) outbox.shift();
      if (process.env.NODE_ENV !== "test") console.info(`[email not sent: neither RESEND_API_KEY nor SMTP_URL is set]\n  To: ${email.to}\n  Subject: ${email.subject}\n  ${email.text.replaceAll("\n", "\n  ")}`);
      return false;
    }
    const message = { from: sender(), to: email.to, subject: email.subject, text: `${email.text}\n\n—\nCohortly · ${appUrl()}`, html: input.letter ? letterHtml(input.letter, appUrl()) : undefined };
    if (via === "resend") await viaResend(message);
    else {
      transport ??= (await import("nodemailer")).default.createTransport(process.env.SMTP_URL);
      await transport.sendMail(message);
    }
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

const hi = (name: string) => `Hi ${name.split(" ")[0]},`;

export async function sendPasswordReset(user: { _id: unknown; name: string; email: string }) {
  const token = await issuePasswordToken(user._id, 1);
  return sendEmail({ to: user.email, subject: "Reset your Cohortly password", letter: {
    heading: "Reset your password", greeting: hi(user.name),
    paragraphs: ["We received a request to reset the password for your Cohortly account."],
    action: { label: "Choose a new password", url: `${appUrl()}/reset-password?token=${token}` },
    notes: ["This link works once and expires in one hour.", "If you did not ask for this, you can ignore this email. Your password has not changed."],
  } });
}

export async function sendInvite(user: { _id: unknown; name: string; email: string; role: string }, institution: string) {
  const token = await issuePasswordToken(user._id, 72);
  return sendEmail({ to: user.email, subject: `You have been added to ${institution} on Cohortly`, letter: {
    heading: `Welcome to ${institution}`, greeting: hi(user.name),
    paragraphs: [`${institution} has created ${user.role === "INSTRUCTOR" ? "an instructor" : `a ${user.role.toLowerCase()}`} account for you on Cohortly. Choose your password to get started.`],
    action: { label: "Choose your password", url: `${appUrl()}/reset-password?token=${token}&welcome=1` },
    notes: ["This link works once and expires in three days.", `After that, sign in at ${appUrl()}/login with this email address.`],
  } });
}
