"use client";
import { useState } from "react";
import { Play } from "lucide-react";

const send = (moduleId: string, item: string, label: string) => {
  fetch("/api/track", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ moduleId, item, label }), keepalive: true }).catch(() => undefined);
};

/** A link to a note or practice question that records that it was opened. */
export function TrackedLink({ moduleId, item, label, href, className, children }: { moduleId: string; item: string; label: string; href: string; className?: string; children: React.ReactNode }) {
  return <a className={className} href={href} target="_blank" rel="noreferrer" onClick={() => send(moduleId, item, label)}>{children}</a>;
}

/** Marks a PDF as opened the first time its viewer is expanded. */
export function TrackedDetails({ moduleId, item, label, open, className, children }: { moduleId: string; item: string; label: string; open?: boolean; className?: string; children: React.ReactNode }) {
  const [seen, setSeen] = useState(false);
  return <details className={className} open={open} onToggle={e => { if (e.currentTarget.open && !seen && !open) { setSeen(true); send(moduleId, item, label); } }}>{children}</details>;
}

/** A YouTube video that loads only when played, which is also how we know it was watched. */
export function VideoPlayer({ moduleId, item, youtubeId, title }: { moduleId: string; item: string; youtubeId: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return <iframe src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1`} title={title} allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />;
  }
  return (
    <button type="button" className="video-poster" onClick={() => { setPlaying(true); send(moduleId, item, title); }} aria-label={`Play ${title}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a remote thumbnail that needs no optimisation */}
      <img src={`https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`} alt="" loading="lazy" />
      <span><Play aria-hidden="true" /></span>
    </button>
  );
}
