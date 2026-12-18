/** The parts of an email. Both the HTML and the plain-text version are made from this, so they never disagree. */
export type Letter = {
  /** One line shown large at the top; defaults to the subject. */
  heading: string;
  /** "Hi Asha," — optional. */
  greeting?: string;
  paragraphs: string[];
  /** The one thing to do: drawn as a button, and written out as a link in plain text. */
  action?: { label: string; url: string };
  /** Small print under the button: expiry, what to do if this was not you. */
  notes?: string[];
};

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Addresses typed inside a paragraph become links; everything else is escaped. */
const rich = (s: string) => escape(s).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, url => `<a href="${url}" style="color:#0f766e;">${url}</a>`);

export function letterText(letter: Letter) {
  return [letter.greeting, ...letter.paragraphs, letter.action ? `${letter.action.label}: ${letter.action.url}` : undefined, ...(letter.notes ?? [])].filter(Boolean).join("\n\n");
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/**
 * Table layout with inline styles, because mail apps ignore most modern CSS. The logo is drawn with
 * a coloured cell and a letter, not an image: images are blocked by default in many inboxes.
 */
export function letterHtml(letter: Letter, site: string) {
  const p = (text: string, style: string) => `<p style="margin:0 0 16px;${style}">${rich(text)}</p>`;
  const body = [
    letter.greeting ? p(letter.greeting, "font-size:16px;line-height:24px;color:#1f2937;") : "",
    ...letter.paragraphs.map(t => p(t, "font-size:16px;line-height:24px;color:#1f2937;")),
    letter.action ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td bgcolor="#0f766e" style="border-radius:8px;"><a href="${escape(letter.action.url)}" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:16px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:8px;">${escape(letter.action.label)}</a></td></tr></table>` : "",
    ...(letter.notes ?? []).map(t => p(t, "font-size:14px;line-height:21px;color:#5b6676;")),
    letter.action ? `<p style="margin:16px 0 0;font-size:13px;line-height:20px;color:#5b6676;">If the button does not work, copy this address into your browser:<br><a href="${escape(letter.action.url)}" style="color:#0f766e;word-break:break-all;">${escape(letter.action.url)}</a></p>` : "",
  ].join("");
  const preview = escape(letter.paragraphs[0] ?? letter.heading);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escape(letter.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f6f8;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f6f8" style="background-color:#f5f6f8;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;font-family:${FONT};">
<tr><td style="padding:0 4px 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="36" height="36" align="center" valign="middle" bgcolor="#0f766e" style="border-radius:9px;font-family:${FONT};font-size:21px;font-weight:700;line-height:36px;color:#ffffff;">C</td>
<td style="padding-left:10px;font-family:${FONT};font-size:18px;font-weight:700;color:#0f172a;">Cohortly</td>
</tr></table>
</td></tr>
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e3e7ed;border-radius:12px;padding:32px 28px;font-family:${FONT};">
<h1 style="margin:0 0 20px;font-family:${FONT};font-size:22px;line-height:30px;font-weight:700;color:#0f172a;">${escape(letter.heading)}</h1>
${body}
</td></tr>
<tr><td align="center" style="padding:20px 8px 0;font-family:${FONT};font-size:13px;line-height:20px;color:#5b6676;">
Sent by Cohortly &middot; <a href="${escape(site)}" style="color:#5b6676;">${escape(site.replace(/^https?:\/\//, ""))}</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
