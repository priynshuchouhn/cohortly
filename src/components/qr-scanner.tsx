"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, CameraOff, RefreshCw, ScanLine, ScanQrCode, SwitchCamera } from "lucide-react";
import { MarkAttendance } from "./mark-attendance";

type Facing = "environment" | "user";
const FACING_KEY = "cohortly:camera";

type State = "idle" | "starting" | "scanning" | "denied" | "unavailable";

/** Pulls the attendance token out of a scanned code. Only this site's own check-in links are accepted. */
function tokenFrom(text: string) {
  try {
    const url = new URL(text, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname !== "/attend") return null;
    return url.searchParams.get("token");
  } catch {
    return null;
  }
}

/** Opens the camera straight away, reads the instructor's QR code and checks the student in without leaving the app. */
export function QrScanner() {
  const video = useRef<HTMLVideoElement>(null);
  // The camera opens as soon as the page does; the browser asks for permission the first time.
  const [state, setState] = useState<State>("starting");
  const [token, setToken] = useState<string | null>(null);
  const [hint, setHint] = useState("");
  // "environment" is the rear camera, "user" the front one. The last choice is remembered on this device.
  const [facing, setFacing] = useState<Facing>("environment");
  const [cameras, setCameras] = useState(1);
  const restored = useRef(false);

  useEffect(() => {
    if (state !== "starting" && state !== "scanning") return;
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });

    const tick = () => {
      if (stopped) return;
      const el = video.current;
      if (el && context && el.readyState >= 2 && el.videoWidth) {
        // A reduced frame is plenty for a QR code and keeps phones cool.
        const scale = Math.min(1, 640 / el.videoWidth);
        canvas.width = Math.round(el.videoWidth * scale);
        canvas.height = Math.round(el.videoHeight * scale);
        context.drawImage(el, 0, 0, canvas.width, canvas.height);
        const found = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
        if (found?.data) {
          const scanned = tokenFrom(found.data);
          if (scanned) { setToken(scanned); setState("idle"); return; }
          setHint("That is not a Cohortly attendance code.");
        }
      }
      frame = requestAnimationFrame(tick);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setState("unavailable");
      if (!restored.current) {
        restored.current = true;
        // Changing the side restarts this effect, so stop here and let that run open the camera.
        if (localStorage.getItem(FACING_KEY) === "user" && facing !== "user") return setFacing("user");
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false });
        if (stopped) return stream.getTracks().forEach(t => t.stop());
        if (video.current) { video.current.srcObject = stream; await video.current.play().catch(() => {}); }
        setState("scanning");
        // Device names are only readable once access is granted, so count cameras here.
        navigator.mediaDevices.enumerateDevices().then(all => { if (!stopped) setCameras(all.filter(d => d.kind === "videoinput").length); }).catch(() => {});
        frame = requestAnimationFrame(tick);
      } catch (error) {
        setState((error as DOMException)?.name === "NotAllowedError" ? "denied" : "unavailable");
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(t => t.stop());
    };
    // The camera starts once per page open or press of the button; moving to "scanning" must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state === "starting" || state === "scanning", facing]);

  if (token) {
    return (
      <>
        <MarkAttendance token={token} />
        <p style={{ textAlign: "center" }}><button type="button" className="button secondary" onClick={() => { setToken(null); setHint(""); setState("starting"); }}><RefreshCw aria-hidden="true" />Scan again</button></p>
      </>
    );
  }

  const live = state === "starting" || state === "scanning";
  return (
    <div className="panel scanner">
      {live ? (
        <>
          <div className="scanner-view"><video ref={video} playsInline muted aria-label="Camera view" className={facing === "user" ? "mirrored" : undefined} /><span className={`scanner-frame${state === "scanning" ? " on" : ""}`} aria-hidden="true" /></div>
          <p className={`scanner-hint${hint ? " warn" : ""}`} role="status"><ScanLine aria-hidden="true" />{hint || (state === "starting" ? "Starting the camera…" : "Hold the code on the classroom screen inside the frame.")}</p>
          <div className="scanner-actions">
            {cameras > 1 && (
              <button type="button" className="button secondary" onClick={() => { const next: Facing = facing === "user" ? "environment" : "user"; localStorage.setItem(FACING_KEY, next); setHint(""); setFacing(next); }}>
                <SwitchCamera aria-hidden="true" />{facing === "user" ? "Use rear camera" : "Use front camera"}
              </button>
            )}
            <button type="button" className="button secondary" onClick={() => setState("idle")}><CameraOff aria-hidden="true" />Stop camera</button>
          </div>
        </>
      ) : (
        <>
          <span className={`checkin-badge${state === "idle" ? "" : " off"}`} aria-hidden="true">{state === "idle" ? <ScanQrCode /> : <CameraOff />}</span>
          <h2>Scan the code in the room</h2>
          <p className="prose" style={{ margin: 0, textAlign: "center" }} role={state === "idle" ? undefined : "alert"}>
            {state === "denied" ? "Camera access is blocked for this site. Allow it in your browser's site settings, or scan the code with your phone's own camera app."
              : state === "unavailable" ? "This device or browser cannot open a camera here. Scan the code with your phone's own camera app instead: it opens this page and checks you in."
              : "Your instructor shows a QR code at the start of the session. Scan it here to be marked present."}
          </p>
          <button type="button" className="button" onClick={() => { setHint(""); setState("starting"); }}><Camera aria-hidden="true" />{state === "idle" ? "Open camera" : "Try again"}</button>
          <p className="metric-note" style={{ margin: 0 }}>Codes change every few seconds, so a photo of one will not work.</p>
        </>
      )}
    </div>
  );
}
