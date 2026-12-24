import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { useNavigate } from "react-router";
import * as core from "@gerdr/core";

// Where this page is drawn. Gerdr can show it outside its own screen: in a composed panel's block ("side", often a
// list's width) or in a split ("pane"); usePanelPane says which, null on its own screen. Then it
// lays out by its own width, not the window's, and has no menu column (Gerdr's list is beside it).
// Through the namespace: a Gerdr from before these hooks has neither, and a named import of a missing export would
// stop the whole page from loading there. On such a Gerdr the page is always its own screen. inList: a block in Gerdr's
// list's box (under its list), which keeps the list's margins round it: our lists draw none of their own there (flush).
type Place = { id: string; place: "pane" | "side"; inList?: boolean } | null;
const c = core as Record<string, unknown>;
export const usePanelPane = (c.usePanelPane as (() => Place) | undefined) ?? (() => null);
const useOpenPage = (c.useOpenPage as (() => ((path: string) => void) | null) | undefined) ?? (() => null);

/**
 * Open one of the panel's pages: from a list a list's width (a composed panel's block, or our own list in Code's
 * frame), in a pane on the right, the list staying; anywhere else, here.
 */
export function useOpenPanelPage() {
  const open = useOpenPage();
  const nav = useNavigate();
  return (path: string) => (open ? open(path) : nav(path));
}

/** A row that stands for a page, dragged: it opens split where it is dropped (core useDragPage). Null on an older Gerdr. */
type DragPage = (
  e: React.PointerEvent<HTMLElement>,
  what: {
    path: string;
    title: string;
    text?: string;
    own?: { over: (el: Element | null, x: number, y: number) => boolean; drop: () => void; end: () => void };
  },
) => void;
export const useDragPage = (c.useDragPage as (() => DragPage | null) | undefined) ?? (() => null);

/** layout.tsx: how wide the page's own box is, when it isn't the whole screen (null: it is, the window decides). */
const BoxWide = createContext<boolean | null>(null);
export const BoxWideProvider = BoxWide.Provider;

/** md and up (768px): the list beside the open content instead of being a page of its own. By the page's own box outside its own screen. */
export function useWide() {
  const box = useContext(BoxWide);
  const q = "(min-width: 768px)";
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return box ?? wide;
}

/** Whether element `el` is at least 768px wide, followed as it resizes; null while `on` is false. Measured before the
 * first paint, so a wide pane doesn't draw its narrow layout first. */
export function useBoxWide(el: React.RefObject<HTMLElement | null>, on: boolean): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const box = el.current;
    if (!on || !box) return setWide(null);
    const ro = new ResizeObserver(() => setWide(box.clientWidth >= 768));
    ro.observe(box);
    setWide(box.clientWidth >= 768);
    return () => ro.disconnect();
  }, [el, on]);
  return wide;
}
