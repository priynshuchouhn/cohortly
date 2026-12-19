"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { GripHorizontal } from "lucide-react";

type Item = { id: string; name: string; node: React.ReactNode };

const moveTo = (ids: string[], id: string, index: number) => {
  const rest = ids.filter(x => x !== id);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id);
  return rest;
};

/** The staff view of a course's modules: drag one by its handle, or focus the handle and press an arrow key, to change the order. */
export function ModuleOrder({ courseId, items }: { courseId: string; items: Item[] }) {
  const router = useRouter();
  const saved = items.map(i => i.id);
  const savedKey = saved.join(",");
  const [seen, setSeen] = useState(savedKey);
  const [order, setOrder] = useState(saved);
  const [dragging, setDragging] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(order);
  const dropped = useRef(false);
  // The server's order wins whenever it changes: after a save, or when a module is added or deleted.
  if (seen !== savedKey) { setSeen(savedKey); setOrder(saved); }
  const byId = new Map(items.map(i => [i.id, i]));
  const shown = order.filter(id => byId.has(id));

  function arrange(next: string[]) { latest.current = next; setOrder(next); }

  async function save(next: string[]) {
    if (next.join(",") === savedKey) return;
    setBusy(true);
    const r = await fetch("/api/modules", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ courseId, ids: next }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) {
      const body = await r?.json().catch(() => null);
      arrange(saved);
      return void toast.error(body?.error ?? "Could not save the new order. Try again.");
    }
    toast.success("Order saved");
    router.refresh();
  }

  function onKey(e: React.KeyboardEvent, id: string) {
    const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
    if (!step || busy) return;
    e.preventDefault();
    const index = shown.indexOf(id) + step;
    if (index < 0 || index >= shown.length) return;
    const next = moveTo(shown, id, index);
    arrange(next);
    void save(next);
  }

  return (
    <div
      className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))" }}
      // Letting go anywhere in the grid, the gaps included, keeps the new order; anywhere else, or Escape, puts it back.
      onDragOver={e => { if (dragging) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } }}
      onDrop={e => { if (dragging) { e.preventDefault(); dropped.current = true; } }}
    >
      {shown.map(id => {
        const item = byId.get(id)!;
        return (
          <div
            key={id}
            className={`reorder-item${dragging === id ? " dragging" : ""}`}
            onDragOver={() => { if (dragging && dragging !== id) arrange(moveTo(shown, dragging, shown.indexOf(id))); }}
          >
            <span
              className="reorder-handle" role="button" tabIndex={0} draggable={!busy} aria-disabled={busy}
              aria-label={`Move ${item.name}. Drag it, or press an arrow key.`} title="Drag to reorder"
              onKeyDown={e => onKey(e, id)}
              onDragStart={e => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", item.name);
                const card = e.currentTarget.parentElement;
                if (card) e.dataTransfer.setDragImage(card, card.clientWidth / 2, 12);
                latest.current = shown;
                dropped.current = false;
                setDragging(id);
              }}
              onDragEnd={() => {
                setDragging(null);
                if (dropped.current) void save(latest.current);
                else arrange(saved);
              }}
            >
              <GripHorizontal size={16} aria-hidden="true" />
            </span>
            {item.node}
          </div>
        );
      })}
    </div>
  );
}
