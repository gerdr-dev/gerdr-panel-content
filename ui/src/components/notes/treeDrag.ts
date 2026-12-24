// Dragging pages in the sidebar, 目录 and 子页面: onto the top or bottom edge of a row puts the page
// before / after it, onto its middle puts it inside. One rule for all three lists. Onto a pane it opens split there, onto
// a conversation's message box its file's path goes in: Gerdr's own drag (core useDragPage), which this list's sorting is
// part of. A finger, or an older Gerdr, has the browser's drag instead, for sorting only.

import { useId, useState } from "react";
import { run } from "../../lib/gerdr";
import { notePath, untitled, type NoteMeta } from "../../lib/notes";
import { useDragPage } from "../../lib/place";

export type Drop = { id: string; where: "before" | "after" | "inside" };

const finger = window.matchMedia("(pointer: coarse)").matches;

export function useTreeDrag(kids: Map<string, NoteMeta[]>, byId: Map<string, NoteMeta>, onInside?: (id: string) => void) {
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const start = useDragPage();
  // Rows of this list, not of another one on screen (the tree beside a page's 子页面)
  const list = useId();

  const where = (el: Element, clientY: number): Drop["where"] => {
    const r = el.getBoundingClientRect();
    const y = (clientY - r.top) / r.height;
    return y < 0.28 ? "before" : y > 0.72 ? "after" : "inside";
  };

  const done = async (id: string | null, d: Drop) => {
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

  const press = (e: React.PointerEvent<HTMLElement>, n: NoteMeta) => {
    let at: Drop | null = null;
    start!(e, {
      path: notePath(n.id),
      title: untitled(n),
      text: n.path,
      own: {
        over: (el, _x, y) => {
          const row = el?.closest<HTMLElement>("[data-page-row]");
          const id = row?.dataset.pageList === list ? row.dataset.pageRow! : undefined;
          at = id && id !== n.id ? { id, where: where(row!, y) } : null;
          setDrag(n.id);
          setDrop(at);
          return !!id; // over itself too: let go there, nothing happens
        },
        drop: () => void (at && done(n.id, at)),
        end: () => (setDrag(null), setDrop(null)),
      },
    });
  };

  /** What a row spreads on its element. */
  const rowProps = (n: NoteMeta) =>
    start && !finger
      ? { "data-page-row": n.id, "data-page-list": list, onPointerDown: (e: React.PointerEvent<HTMLElement>) => press(e, n) }
      : {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            e.stopPropagation();
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", n.title);
            setDrag(n.id);
          },
          onDragEnd: () => (setDrag(null), setDrop(null)),
          onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            if (drag && drag !== n.id) setDrop({ id: n.id, where: where(e.currentTarget, e.clientY) });
          },
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            void done(drag, { id: n.id, where: where(e.currentTarget, e.clientY) });
          },
        };

  /** How row `id` looks now: dragged (faded), or the drop's place on it. */
  const look = (id: string) => ({ dragging: drag === id, drop: drop?.id === id ? drop.where : null });

  return { rowProps, look };
}
