"use client";
import { useEffect, useRef, useState } from "react";

type Options = { title?: string; confirmLabel?: string; danger?: boolean };
type Request = Options & { message: string; resolve: (yes: boolean) => void };

let open: ((r: Request) => void) | null = null;

/** Ask a yes/no question in the app's own dialog. Resolves true only when the person confirms. */
export function ask(message: string, options: Options = {}): Promise<boolean> {
  return new Promise(resolve => {
    if (!open) return resolve(window.confirm(message));
    open({ ...options, message, resolve });
  });
}

/** Mounted once in the app shell; shows whichever question was asked last. */
export function ConfirmHost() {
  const ref = useRef<HTMLDialogElement>(null);
  const [request, setRequest] = useState<Request | null>(null);

  useEffect(() => {
    open = r => setRequest(r);
    return () => { open = null; };
  }, []);
  useEffect(() => {
    if (request && !ref.current?.open) ref.current?.showModal();
  }, [request]);

  function answer(yes: boolean) {
    request?.resolve(yes);
    setRequest(null);
    if (ref.current?.open) ref.current.close();
  }

  return (
    <dialog ref={ref} className="modal confirm" role="alertdialog" aria-labelledby="confirm-title" aria-describedby="confirm-text" onClose={() => answer(false)}>
      {request && (
        <>
          <h2 id="confirm-title">{request.title ?? "Are you sure?"}</h2>
          <p id="confirm-text">{request.message}</p>
          <div className="confirm-actions">
            <button type="button" className="button secondary" autoFocus onClick={() => answer(false)}>Cancel</button>
            <button type="button" className={`button${request.danger ? " danger-solid" : ""}`} onClick={() => answer(true)}>{request.confirmLabel ?? "Confirm"}</button>
          </div>
        </>
      )}
    </dialog>
  );
}
