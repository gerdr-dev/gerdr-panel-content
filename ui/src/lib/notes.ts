// The notes (笔记) as the page sees them: types and hooks over local/notes.ts. Pages only draw.

import { useEffect, useMemo, useState } from "react";
import { useRun } from "./data";

export type Preset = { id: string; label: string; note: string; mode: "here" | "new" };
/** A page's box (local/_pages.ts says what each is). */
export type InputSettings = {
  button?: string;
  placeholder?: string;
  ask?: string;
  agent?: string;
  statuses?: string[];
  showStatus?: boolean;
  intake?: boolean;
  presets?: Preset[];
};

export type NoteMeta = {
  id: string;
  title: string;
  icon?: string;
  parent?: string;
  order?: number;
  type?: string;
  tags?: string[];
  description?: string;
  /** One of the statuses its collection offers (collectionOf). */
  status?: string;
  url?: string;
  /** It has files and conversations (work.get). */
  folder?: string;
  /** AI reads it before working in this panel. */
  read?: boolean;
  /** How its subpages are shown: a file of the person's user/ui/ (views/…); none: a list. */
  view?: string;
  input?: InputSettings;
  by?: "me" | "ai";
  created: number;
  updated: number;
  /** Its file, absolute (notes.list, notes.get). */
  path?: string;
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

/** The collection a page is in: the nearest page above it with a box, whose statuses are the page's. */
export function collectionOf(byId: Map<string, NoteMeta>, id: string): NoteMeta | undefined {
  return ancestors(byId, id).findLast((p) => p.input);
}

/** Not started, under way, finished: by a status's place among the ones offered. */
export function statusTone(statuses: string[], s: string) {
  const i = statuses.indexOf(s);
  return i > 0 && i === statuses.length - 1 ? "text-ok" : i > 0 ? "text-warn" : "text-muted-foreground";
}

// ---- copying a page's link ----

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Puts page `id` on the clipboard twice over: as a link (text/html, [title](n7.md)), which another note's editor pastes
 * as a link to it, and as its file's path (text/plain), which a chat, a terminal or an agent can open. The data is
 * fetched inside the clipboard write, so the click's permission to write isn't lost waiting for it.
 */
export async function copyNoteLink(id: string, load: (id: string) => Promise<{ title: string; path: string }>) {
  const got = load(id);
  const html = got.then(({ title }) => new Blob([`<a href="${id}.md">${escapeHtml(untitled({ title }))}</a>`], { type: "text/html" }));
  const text = got.then(({ path }) => new Blob([path], { type: "text/plain" }));
  try {
    await navigator.clipboard.write([new ClipboardItem({ "text/html": html, "text/plain": text })]);
  } catch {
    await navigator.clipboard.writeText((await got).path);
  }
}

/**
 * What a dragged page carries: the same two as copyNoteLink, a link for another page's text and its file's path. Gerdr
 * puts the path in the composer of the conversation it is dropped on (application/x-gerdr-text).
 */
export function dragNote(d: DataTransfer, n: NoteMeta) {
  d.effectAllowed = "copyMove"; // moved in the tree, copied into a conversation
  d.setData("text/html", `<a href="${n.id}.md">${escapeHtml(untitled(n))}</a>`);
  d.setData("text/plain", n.path ?? n.title);
  if (n.path) d.setData("application/x-gerdr-text", n.path);
}

/** A page's file path pasted as text (…/user/notes/n7.md, or n7.md): its id. */
export function noteOfPath(text: string) {
  const m = /^\s*(?:.*[\\/]user[\\/]notes[\\/])?([a-z0-9-]+)\.md\s*$/i.exec(text);
  return m ? m[1] : null;
}
