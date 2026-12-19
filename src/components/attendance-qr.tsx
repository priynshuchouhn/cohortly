"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Maximize2, Minimize2 } from "lucide-react";

/** Shows a QR code that is replaced before each attendance token expires, and keeps the roster fresh. */
export function AttendanceQr({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [src, setSrc] = useState<string | null>(null);
  const [message, setMessage] = useState("Preparing attendance code…");
  const [full, setFull] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  // Leaving full screen with Escape or the browser's own control puts the page back as it was.
  useEffect(() => {
    const sync = () => { if (!document.fullscreenElement) setFull(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("fullscreenchange", sync); document.removeEventListener("keydown", escape); };
  }, []);

  async function toggleFull() {
    if (full) {
      setFull(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      return;
    }
    // Where the browser has no full screen for page elements (iPhone), the code still fills the window.
    setFull(true);
    await stage.current?.requestFullscreen?.().catch(() => undefined);
  }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    async function refresh() {
      let wait = 10;
      try {
        const r = await fetch("/api/attendance/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId }) });
        const json = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (r.ok) {
          const url = `${window.location.origin}/attend?token=${encodeURIComponent(json.token)}`;
          const image = await QRCode.toDataURL(url, { width: 1024, margin: 1 });
          if (cancelled) return;
          setSrc(image);
          setMessage("");
          // Swap the code a few seconds before it expires so a slow scan still lands on a valid one.
          wait = Math.max(3, json.expiresIn - 5);
        } else {
          setSrc(null);
          setMessage(json.error || "Attendance is not available for this session.");
        }
      } catch {
        if (cancelled) return;
        setSrc(null);
        setMessage("Could not reach the server. Retrying…");
      }
      router.refresh();
      timer = setTimeout(refresh, wait * 1000);
    }
    refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [sessionId, router]);

  return (
    <div className={`qr-stage${full ? " full" : ""}`} ref={stage}>
      {/* A generated data URL; next/image adds nothing here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="Attendance QR code" /> : <div className="empty">{message}</div>}
      {src && <button type="button" className="button secondary" onClick={toggleFull}>{full ? <><Minimize2 aria-hidden="true" />Exit full screen</> : <><Maximize2 aria-hidden="true" />Full screen</>}</button>}
      {src && <p className="metric-note">Students scan this with their phone camera while signed in. The code changes every few seconds.</p>}
    </div>
  );
}
