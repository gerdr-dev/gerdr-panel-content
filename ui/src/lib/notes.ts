// The notes (笔记) as the page sees them: types and hooks over local/notes.ts. Pages only draw.

import { useEffect, useMemo, useState } from "react";
import { useRun } from "./data";

export type NoteMeta = {
  id: string;
  title: string;
  icon?: string;
  parent?: string;
  order?: number;
  type?: string;
  tags?: string[];
  description?: string;
  by?: "me" | "ai";
  created: number;
  updated: number;
};
export type Note = NoteMeta & { body: string; etag: string; path: string };

/** Where the notes' files are: every hook follows changes there (a save here, an agent's write, a hand edit). */
export const NOTES_DIR = "user/notes";

export const untitled = (n?: { title?: string }) => n?.title?.trim() || "未命名";

/** Every page's properties, in tree order, and lookups over them. */
export function useNotes() {
  const r = useRun<NoteMeta[]>("notes.list", undefined, NOTES_DIR);
  const index = useMemo(() => {
    const list = r.data ?? [];
    const byId = new Map(list.map((n) => [n.id, n]));
    const kids = new Map<string, NoteMeta[]>();
    for (const n of list) {
      const p = n.parent ?? "";
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p)!.push(n);
    }
    return { list, byId, kids };
  }, [r.data]);
  return { ...index, loaded: !!r.data, error: r.error };
}

/** A note's page path in this panel. */
export const notePath = (id: string) => `/n/${id}`;

/** A link written in a page's Markdown to another page: [title](n7.md) → n7. */
export function noteOfHref(href: string | null | undefined) {
  const m = /^(?:\.\/)?([a-z0-9-]+)\.md$/i.exec(href ?? "");
  return m ? m[1] : null;
}

// ---- recently opened (this device) ----

const RECENT_KEY = "content.notes.recent";
const RECENT_EVENT = "content-notes-recent";
const RECENT_MAX = 30;

type Opened = { id: string; at: number };

function readRecent(): Opened[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** A page was opened: it goes to the top of 最近打开. */
export function markOpened(id: string) {
  const list = [{ id, at: Date.now() }, ...readRecent().filter((o) => o.id !== id)].slice(0, RECENT_MAX);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(RECENT_EVENT));
}

/** The pages opened on this device, newest first (ids of removed pages included: filter by what exists). */
export function useRecent(): Opened[] {
  const [list, setList] = useState(readRecent);
  useEffect(() => {
    const on = () => setList(readRecent());
    window.addEventListener(RECENT_EVENT, on);
    window.addEventListener("storage", on);
    return () => {
      window.removeEventListener(RECENT_EVENT, on);
      window.removeEventListener("storage", on);
    };
  }, []);
  return list;
}

/** The pages above `id`, top first. */
export function ancestors(byId: Map<string, NoteMeta>, id: string): NoteMeta[] {
  const out: NoteMeta[] = [];
  let p = byId.get(id)?.parent ? byId.get(byId.get(id)!.parent!) : undefined;
  for (let i = 0; p && i < 30; i++) {
    out.unshift(p);
    p = p.parent ? byId.get(p.parent) : undefined;
  }
  return out;
}
