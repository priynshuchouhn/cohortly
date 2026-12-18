"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";

/** Shows a QR code that is replaced before each attendance token expires, and keeps the roster fresh. */
export function AttendanceQr({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [src, setSrc] = useState<string | null>(null);
  const [message, setMessage] = useState("Preparing attendance code…");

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
          const image = await QRCode.toDataURL(url, { width: 640, margin: 1 });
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
    <div className="qr-stage">
      {/* A generated data URL; next/image adds nothing here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="Attendance QR code" /> : <div className="empty">{message}</div>}
      {src && <p className="metric-note">Students scan this with their phone camera while signed in. The code changes every few seconds.</p>}
    </div>
  );
}
