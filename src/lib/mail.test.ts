import { afterEach, describe, expect, it, vi } from "vitest";
import { mailConfigured, outbox, sendEmail } from "./mail";

const email = { to: "student@example.com", subject: "Hello", text: "Body" };

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.MAIL_FROM;
});

describe("sending email", () => {
  it("keeps the message in the outbox when nothing is configured", async () => {
    delete process.env.SMTP_URL;
    expect(mailConfigured()).toBe(false);
    const before = outbox.length;
    expect(await sendEmail(email)).toBe(false);
    expect(outbox.length).toBe(before + 1);
  });

  it("sends through Resend when its key is set", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.MAIL_FROM = "Cohortly <hello@college.example>";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(mailConfigured()).toBe(true);
    expect(await sendEmail(email)).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.authorization).toBe("Bearer re_test_key");
    expect(JSON.parse(init.body)).toMatchObject({ from: "Cohortly <hello@college.example>", to: ["student@example.com"], subject: "Hello" });
  });

  it("uses Resend's test sender without MAIL_FROM and never throws when Resend refuses", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ message: "The domain is not verified" }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await sendEmail(email)).toBe(false);
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body).from).toBe("Cohortly <onboarding@resend.dev>");
    expect(String(logged.mock.calls[0][1])).toContain("not verified");
    expect(String(logged.mock.calls[0][1])).not.toContain("re_test_key");
    logged.mockRestore();
  });
});

describe("html emails", () => {
  it("sends an HTML version alongside the plain text, with the link as a button", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendEmail({ to: "a@example.com", subject: "Hi", letter: { heading: "New <assignment>", paragraphs: ["Two Sum & friends"], action: { label: "Open in Cohortly", url: "https://x.test/a?b=1&c=2" } } });
    const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(sent.text).toContain("Open in Cohortly: https://x.test/a?b=1&c=2");
    expect(sent.html).toContain('href="https://x.test/a?b=1&amp;c=2"');
    expect(sent.html).toContain("New &lt;assignment&gt;");
    expect(sent.html).toContain("Two Sum &amp; friends");
    expect(sent.html).not.toContain("<assignment>");
  });
});

describe("which notices are emailed", () => {
  it("emails personal notices to everyone, and cohort-wide ones only to people who said yes", async () => {
    const { emailAudience, EMAIL_GROUP_LIMIT } = await import("./notify");
    delete process.env.EMAIL_BROADCASTS;
    expect(emailAudience(1, {})).not.toHaveProperty("emailReminders");
    expect(emailAudience(EMAIL_GROUP_LIMIT, {})).not.toHaveProperty("emailReminders");
    expect(emailAudience(EMAIL_GROUP_LIMIT + 1, {})).toMatchObject({ emailReminders: true });
    expect(emailAudience(1, { bulk: true })).toMatchObject({ emailReminders: true });
    process.env.EMAIL_BROADCASTS = "on";
    expect(emailAudience(100, {})).toMatchObject({ emailReminders: { $ne: false } });
    delete process.env.EMAIL_BROADCASTS;
  });
});
