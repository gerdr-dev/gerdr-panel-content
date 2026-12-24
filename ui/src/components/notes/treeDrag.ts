// Dragging pages in the sidebar, 目录 and 子页面: onto the top or bottom edge of a row puts the page
// before / after it, onto its middle puts it inside. One rule for all three lists.
// Dropped on a conversation, the page's file path goes in its message box (lib/notes.ts dragNote).

import { useState } from "react";
import { run } from "../../lib/gerdr";
import { dragNote, type NoteMeta } from "../../lib/notes";

export type Drop = { id: string; where: "before" | "after" | "inside" };

export function useTreeDrag(kids: Map<string, NoteMeta[]>, byId: Map<string, NoteMeta>, onInside?: (id: string) => void) {
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);

  const where = (e: React.DragEvent): Drop["where"] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return y < 0.28 ? "before" : y > 0.72 ? "after" : "inside";
  };

  const done = async (d: Drop) => {
    const id = drag;
    setDrag(null);
    setDrop(null);
    if (!id || id === d.id) return;
    const target = byId.get(d.id);
    if (!target) return;
    if (d.where === "inside") {
      onInside?.(d.id);
      await run("notes.move", { id, parent: d.id });
      return;
    }
    const sibs = (kids.get(target.parent ?? "") ?? []).filter((s) => s.id !== id);
    const i = sibs.findIndex((s) => s.id === d.id);
    const before = d.where === "before" ? d.id : sibs[i + 1]?.id;
    await run("notes.move", { id, parent: target.parent ?? null, before });
  };

  /** What a row spreads on its element. */
  const rowProps = (n: NoteMeta) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      dragNote(e.dataTransfer, n);
      setDrag(n.id);
    },
    onDragEnd: () => (setDrag(null), setDrop(null)),
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      if (drag && drag !== n.id) setDrop({ id: n.id, where: where(e) });
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      void done({ id: n.id, where: where(e) });
    },
  });

  /** How row `id` looks now: dragged (faded), or the drop's place on it. */
  const look = (id: string) => ({ dragging: drag === id, drop: drop?.id === id ? drop.where : null });

  return { rowProps, look };
}
