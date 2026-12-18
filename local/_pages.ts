// The pages' files: every page of the 内容 tree is one Markdown file, user/notes/<id>.md, its properties in a front
// matter. There is one kind of page. What makes one a collection, a piece of work or something AI reads first is its
// settings, which any page can have; never its name, or a kind the code knows (the person, 2026-12-17: 固定逻辑太多了,
// 需要简化, 我们是在做一个共用的内容管理能力). A helper file (leading _): nothing here is callable from a page.
//
//   ---
//   title: "小红书写法"
//   icon: "📕"
//   parent: "n3"          the page it is under (none: top level)
//   order: 2              its place among its siblings
//   type: "写法"           what kind of note (free text), for views and search
//   tags: ["小红书"]
//   description: "…"      one line saying what's in it: what search results and the index show
//   status: "待发"         where it is, free text; the choices come from the collection it is in (input.statuses)
//   url: "https://…"      what it is about, elsewhere
//   folder: "n12"         it has files and conversations: the key of its folder (ctx.artifacts.folder). c3 / f3: from
//                         when works and favourites were records of their own (_migrate.ts)
//   read: true            AI reads it before working in this panel
//   view: "views/树.tsx"   its subpages drawn by this file of the person's user/ui/ (none: a list); ui/src/api.ts
//   input: {…}            a box on it makes pages under it (InputSettings)
//   by: "me"              who wrote it: me / ai
//   created: 1765700000000
//   updated: 1765700000000
//   ---
//   the page, Markdown (links to other pages are relative: [小红书写法](n7.md))
//
// Values are written as JSON (valid YAML too); a hand-edited plain value is read as text. The file name is the id
// only, so renaming a page never moves a file and links between pages keep working. Files live in the panel's
// user/ so the page follows changes live (usePanelChange("user/notes")), an agent's write included. What changes
// by itself (conversations, "AI finished") is in user/data/pages.json (_runs.ts): a page's file changes only when
// someone edits it, so an open editor isn't reloaded by an agent's status.

import { updateRuns } from "./_runs";

export const DIR = "user/notes";

/** A request kept for 交给 AI: `here` works on the page, `new` makes another page from it. */
export type Preset = { id: string; label: string; note: string; mode: "here" | "new" };

/** The box on a page: what is put in it becomes a page under it, with files and conversations. */
export type InputSettings = {
  /** What the button says. */
  button?: string;
  placeholder?: string;
  /** What AI is asked to do with each new page. Empty: the page is only made. */
  ask?: string;
  /** The agent it goes to; empty: Gerdr's default. */
  agent?: string;
  /** The statuses of the pages under it, at any depth; a new page gets the first. */
  statuses?: string[];
  /** Show those statuses in the tree. */
  showStatus?: boolean;
  /** Work handed over from elsewhere (intakes/write.json) lands here. One page has it. */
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
  status?: string;
  url?: string;
  folder?: string;
  read?: boolean;
  /** How its subpages are shown: a file of the person's user/ui/ (views/…); none: a list. */
  view?: string;
  input?: InputSettings;
  by?: "me" | "ai";
  created: number;
  updated: number;
};
export type Note = NoteMeta & { body: string; etag: string; path: string };

const KEYS = ["title", "icon", "parent", "order", "type", "tags", "description", "status", "url", "folder", "read", "view", "input", "by", "created", "updated"] as const;

export function parse(id: string, text: string): { meta: NoteMeta; body: string } {
  const meta: Record<string, unknown> = { id };
  let body = text;
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (m) {
    body = text.slice(m[0].length);
    for (const line of m[1].split(/\r?\n/)) {
      const i = line.indexOf(":");
      if (i < 1) continue;
      const k = line.slice(0, i).trim();
      const raw = line.slice(i + 1).trim();
      if (!raw) continue;
      let v: unknown = raw;
      try {
        v = JSON.parse(raw);
      } catch {
        // [a, b] written by hand
        if (/^\[.*\]$/.test(raw))
          v = raw
            .slice(1, -1)
            .split(",")
            .map((s) => s.trim().replace(/^["']|["']$/g, ""))
            .filter(Boolean);
      }
      meta[k] = v;
    }
  }
  if (typeof meta.title !== "string") meta.title = "";
  if (meta.tags && !Array.isArray(meta.tags)) meta.tags = String(meta.tags).split(/[,，]/).map((s) => s.trim()).filter(Boolean);
  for (const k of ["created", "updated", "order"]) if (meta[k] != null) meta[k] = Number(meta[k]) || 0;
  meta.created ??= 0;
  meta.updated ??= meta.created;
  return { meta: meta as NoteMeta, body };
}

export function serialize(meta: NoteMeta, body: string) {
  const lines = ["---"];
  for (const k of KEYS) {
    const v = meta[k];
    if (v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && !v.length)) continue;
    lines.push(`${k}: ${JSON.stringify(v)}`);
  }
  lines.push("---", "");
  return lines.join("\n") + body.replace(/^\n+/, "");
}

export const pathOf = (id: string) => `${DIR}/${id}.md`;

export function checkId(id: string) {
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error(`不是笔记编号：${id}`);
  return id;
}

export function readNote(ctx: Ctx, id: string): Note | null {
  const p = pathOf(checkId(id));
  const st = ctx.fs.stat(p);
  if (!st) return null;
  const text = ctx.fs.read(p);
  const { meta, body } = parse(id, text);
  return { ...meta, updated: meta.updated || Math.round(st.mtime), body, etag: st.etag, path: `${ctx.fs.root}/${p}` };
}

export function mustRead(ctx: Ctx, id: string) {
  const n = readNote(ctx, id);
  if (!n) throw new Error(`没有这篇笔记：${id}`);
  return n;
}

export function all(ctx: Ctx): { meta: NoteMeta; body: string }[] {
  // list() paths are relative to the panel directory; only the files right in DIR are pages
  return ctx.fs
    .list(DIR)
    .map((f) => ({ f, name: f.path.replace(/^.*\//, "") }))
    .filter(({ f, name }) => !f.dir && /^[a-z0-9-]+\.md$/i.test(name) && f.path.endsWith(`${DIR}/${name}`))
    .map(({ f, name }) => parse(name.slice(0, -3), ctx.fs.read(f.path.startsWith(DIR) ? f.path : `${DIR}/${name}`)));
}

/** A number never used before, a removed page's included: its folder and conversations were kept by it. */
export function newId(ctx: Ctx) {
  const used = all(ctx).map((n) => Number(/^n(\d+)$/.exec(n.meta.id)?.[1] ?? 0));
  return updateRuns(ctx, (f) => {
    const n = Math.max(f.next, ...used.map((x) => x + 1));
    f.next = n + 1;
    return `n${n}`;
  });
}

export function sortSiblings(list: NoteMeta[]) {
  return list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.created - b.created);
}

/** Every page's properties, parents before children, siblings by order. */
export function tree(ctx: Ctx): NoteMeta[] {
  const metas = all(ctx).map((n) => n.meta);
  const ids = new Set(metas.map((m) => m.id));
  const kids = new Map<string, NoteMeta[]>();
  for (const m of metas) {
    const p = m.parent && ids.has(m.parent) && m.parent !== m.id ? m.parent : "";
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p)!.push(m);
  }
  const out: NoteMeta[] = [];
  const seen = new Set<string>();
  const walk = (p: string) => {
    for (const m of sortSiblings(kids.get(p) ?? [])) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      out.push(p ? m : { ...m, parent: undefined });
      walk(m.id);
    }
  };
  walk("");
  // A loop of parents (hand-edited) would hide its pages: put them at the top level
  for (const m of metas) if (!seen.has(m.id)) out.push({ ...m, parent: undefined });
  return out;
}

export function isUnder(ctx: Ctx, id: string, ancestor: string) {
  const byId = new Map(all(ctx).map((n) => [n.meta.id, n.meta]));
  let cur = byId.get(id);
  for (let i = 0; cur && i < 100; i++) {
    if (cur.id === ancestor) return true;
    cur = cur.parent ? byId.get(cur.parent) : undefined;
  }
  return false;
}

/** The collection a page is in: the nearest page above with a box (`self`: or the page itself). */
export function collectionOf(ctx: Ctx, id: string, self = false): (NoteMeta & { input: InputSettings }) | undefined {
  const byId = new Map(all(ctx).map((n) => [n.meta.id, n.meta]));
  let cur = byId.get(id);
  if (!self) cur = cur?.parent ? byId.get(cur.parent) : undefined;
  for (let i = 0; cur && i < 50; i++) {
    if (cur.input) return cur as NoteMeta & { input: InputSettings };
    cur = cur.parent ? byId.get(cur.parent) : undefined;
  }
  return undefined;
}
