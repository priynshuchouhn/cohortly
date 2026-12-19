"use client";
import { useRef } from "react";
import { X } from "lucide-react";
import { ActionLabel } from "./action-icon";

/** A button that opens its children in a native modal dialog. */
export function Modal({ label, title, secondary, link, children }: { label: React.ReactNode; title: string; secondary?: boolean; link?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={link ? "plain-button row-link" : `button ${secondary ? "secondary" : ""}`} onClick={() => ref.current?.showModal()}><ActionLabel label={label} /></button>
      <dialog ref={ref} className="modal" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="plain-button" aria-label="Close" onClick={() => ref.current?.close()}><X size={20} /></button>
        </div>
        {children}
      </dialog>
    </>
  );
}
