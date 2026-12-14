// The notes (笔记) as the page sees them: types and hooks over local/notes.ts. Pages only draw.

import { useMemo } from "react";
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
