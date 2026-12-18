import type { Metadata } from "next";
import { PolicyShell } from "@/components/policy-shell";

export const metadata: Metadata = { title: "Cookies and storage — Cohortly", description: "What Cohortly stores in your browser, and how it uses the camera and microphone." };

export default function CookiesPage() {
  return (
    <PolicyShell slug="cookie-policy">
        <p>Cohortly uses only what it needs to work. There are no advertising or analytics cookies.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th scope="col">What</th><th scope="col">Why</th><th scope="col">How long</th></tr></thead>
            <tbody>
              <tr><td>Sign-in cookie</td><td>Keeps you signed in. It cannot be read by scripts on the page.</td><td>Until you sign out or it expires</td></tr>
              <tr><td>Device preferences</td><td>Remembers small choices on this device, such as which camera to use for check-in and which celebrations you have already seen.</td><td>Until you clear your browser data</td></tr>
              <tr><td>Offline files</td><td>If you add Cohortly to your home screen, the browser keeps a copy of the app so it opens quickly.</td><td>Until you remove the app</td></tr>
            </tbody>
          </table>
        </div>
        <p>The camera is used only on the check-in page, to read the attendance code. Nothing from the camera is saved or sent anywhere. The microphone is used only when you choose to record a spoken explanation.</p>
    </PolicyShell>
  );
}
