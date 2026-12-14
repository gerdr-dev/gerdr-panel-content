// 笔记：the person's and the AI's notes, as a tree of pages (Notion-like). Anything worth keeping goes here: how to
// write for a platform, how to take a piece apart, operations notes per product, video-making notes, ideas.
//
// One Markdown file per page, user/notes/<id>.md, its properties in a front matter:
//
//   ---
//   title: "小红书写法"
//   icon: "📕"
//   parent: "n3"          the page it is under (none: top level)
//   order: 2              its place among its siblings
//   type: "写法"           what kind of note (free text: 写法 / 拆解 / 运营 / 视频 / 灵感 …), for views and search
//   tags: ["小红书"]
//   description: "…"      one line saying what's in it: what search results and the index show
//   content: "c3"         this page is a content (a piece of work: its status, folder, conversation and publish
//                         records are in user/data/contents.json, by that number); every content has one page
//   favorite: "f3"        this page is a favourite (good work kept and taken apart: user/data/favorites.json)
//   kind: "profile"       this page is 我的定位: what AI writes every piece from (its text, as written)
//   by: "me"              who wrote it: me / ai
//   created: 1765700000000
//   updated: 1765700000000
//   ---
//   the page, Markdown (links to other pages are relative: [小红书写法](n7.md))
//
// Values are written as JSON (valid YAML too); a hand-edited plain value is read as text. The file name is the id
// only, so renaming a page never moves a file and links between pages keep working. Files live in the panel's
// user/ so the page follows changes live (usePanelChange("user/notes")), an agent's write included.

import { dropContent, loadContents, loadProfile, PROFILE_FIELDS, updateContents } from "./_store";
import { dropFavorite, loadFavorites, updateFavorites } from "./_favorites";

const DIR = "user/notes";

export type NoteMeta = {
  id: string;
  title: string;
  icon?: string;
  parent?: string;
  order?: number;
  type?: string;
  tags?: string[];
  description?: string;
  content?: string;
  favorite?: string;
  kind?: "profile";
  by?: "me" | "ai";
  created: number;
  updated: number;
};
export type Note = NoteMeta & { body: string; etag: string; path: string };

const KEYS = ["title", "icon", "parent", "order", "type", "tags", "description", "content", "favorite", "kind", "by", "created", "updated"] as const;

function parse(id: string, text: string): { meta: NoteMeta; body: string } {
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

function serialize(meta: NoteMeta, body: string) {
  const lines = ["---"];
  for (const k of KEYS) {
    const v = meta[k];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
    lines.push(`${k}: ${JSON.stringify(v)}`);
  }
  lines.push("---", "");
  return lines.join("\n") + body.replace(/^\n+/, "");
}

const pathOf = (id: string) => `${DIR}/${id}.md`;

function checkId(id: string) {
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error(`不是笔记编号：${id}`);
  return id;
}

function readNote(ctx: Ctx, id: string): Note | null {
  const p = pathOf(checkId(id));
  const st = ctx.fs.stat(p);
  if (!st) return null;
  const text = ctx.fs.read(p);
  const { meta, body } = parse(id, text);
  return { ...meta, updated: meta.updated || Math.round(st.mtime), body, etag: st.etag, path: `${ctx.fs.root}/${p}` };
}

function mustRead(ctx: Ctx, id: string) {
  const n = readNote(ctx, id);
  if (!n) throw new Error(`没有这篇笔记：${id}`);
  return n;
}

function all(ctx: Ctx): { meta: NoteMeta; body: string }[] {
  // list() paths are relative to the panel directory; only the files right in DIR are pages
  return ctx.fs
    .list(DIR)
    .map((f) => ({ f, name: f.path.replace(/^.*\//, "") }))
    .filter(({ f, name }) => !f.dir && /^[a-z0-9-]+\.md$/i.test(name) && f.path.endsWith(`${DIR}/${name}`))
    .map(({ f, name }) => parse(name.slice(0, -3), ctx.fs.read(f.path.startsWith(DIR) ? f.path : `${DIR}/${name}`)));
}

function newId(ctx: Ctx) {
  const used = new Set(all(ctx).map((n) => n.meta.id));
  let i = used.size + 1;
  while (used.has(`n${i}`)) i++;
  return `n${i}`;
}

function sortSiblings(list: NoteMeta[]) {
  return list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.created - b.created);
}

/** A top-level page found by title, made when missing. */
function home(ctx: Ctx, metas: NoteMeta[], title: string, icon: string, description: string, id?: string) {
  return metas.find((m) => !m.parent && m.title === title)?.id ?? save({ id, title, icon, description }, ctx).id;
}

/**
 * The page of a content / favourite, made when it has none: beside the newest other one's page, or (the first one) under
 * its top-level page (「作品」, 「收藏」), made then too. The person moves them anywhere after
 * (2026-12-14: 新建的作品默认放进顶层「作品」页; 收藏也一样放进「收藏」页).
 */
function pageOf(ctx: Ctx, key: "content" | "favorite", x: { id: string; title: string; summary?: string; tags?: string[] }) {
  const metas = all(ctx).map((n) => n.meta);
  const found = metas.find((m) => m[key] === x.id);
  if (found) return found.id;
  const last = metas.filter((m) => m[key]).sort((a, b) => b.created - a.created)[0];
  const parent = last
    ? last.parent
    : key === "content"
      ? home(ctx, metas, "作品", "📦", "我做的每一篇内容：状态、稿子和图、发布记录都在各自那页")
      : favoritesHome(ctx);
  // Named by the record's number (c3.md, f3.md): two lists drawn at once (the tree and a page) both making the missing
  // pages wrote two copies of each under n-numbers; under one name the second write lands on the first
  return save({ id: x.id, title: x.title, parent, [key]: x.id, ...(x.summary ? { description: x.summary } : {}), ...(x.tags?.length ? { tags: x.tags } : {}) }, ctx).id;
}

/** The top-level 「收藏」 page, made when missing. */
export const favoritesHome = (ctx: Ctx) =>
  home(ctx, all(ctx).map((n) => n.meta), "收藏", "🔖", "看到的好作品，AI 拆解它为什么好、哪些手法能借鉴；写东西时 AI 也来这里找参考", "favorites");

export const pageForContent = (ctx: Ctx, c: { id: string; title: string }) => pageOf(ctx, "content", c);
export const pageForFavorite = (ctx: Ctx, x: { id: string; title: string; summary?: string; tags?: string[] }) => pageOf(ctx, "favorite", x);

/** Every content / favourite gets its page (the ones made before they were pages, or by hand in the JSON). */
function pagesForRecords(ctx: Ctx) {
  for (const key of ["content", "favorite"] as const) {
    const items = key === "content" ? loadContents(ctx).items : loadFavorites(ctx).items;
    if (!items.length) continue;
    const has = new Set(all(ctx).map((n) => n.meta[key]).filter(Boolean));
    for (const x of items.slice().sort((a, b) => a.createdAt - b.createdAt)) if (!has.has(x.id)) pageOf(ctx, key, x);
  }
}

/**
 * The 我的定位 page, made the first time from what the old form held (user/data/profile.json), one heading a field.
 * A plain page since 2026-12-14 (the person: 定位就是一个文档，直接维护成一个文档就行).
 */
export function profilePage(ctx: Ctx): string {
  const found = all(ctx).find((n) => n.meta.kind === "profile");
  if (found) return found.meta.id;
  const p = loadProfile(ctx);
  const filled = PROFILE_FIELDS.filter((f) => p[f.key]?.trim());
  const body = (filled.length ? filled : PROFILE_FIELDS).map((f) => `## ${f.label}\n\n${p[f.key]?.trim() || ""}\n`).join("\n");
  // One fixed name (profile.md), so two lists drawn at once can't make two of it (they did, under n-numbers)
  return save({ id: "profile", title: "我的定位", icon: "🎯", kind: "profile", description: "你是谁、写给谁、什么语气、不写什么：AI 写每一条内容都照这页", body }, ctx).id;
}

/** The 我的定位 page's id (made when missing): what /profile opens. */
export function profile(_: unknown, ctx: Ctx) {
  return { id: profilePage(ctx) };
}

/** 我的定位 for an agent's prompt: the page's text; says so when it's empty. */
export function positioning(ctx: Ctx): string {
  const n = readNote(ctx, profilePage(ctx));
  // Headings with nothing under them (a field left empty) are left out
  const text = (n?.body ?? "")
    .split(/\n(?=#{1,6} )/)
    .filter((part) => !/^#{1,6} [^\n]*\s*$/.test(part))
    .join("\n")
    .trim();
  return text || "（用户还没写「我的定位」那页：照常识做，回复里提醒一句去内容里的「我的定位」写。）";
}

/** Every page's properties (no text), in tree order: parents before children, siblings by order. */
export function list(_: unknown, ctx: Ctx): NoteMeta[] {
  pagesForRecords(ctx);
  profilePage(ctx);
  return tree(ctx);
}

function tree(ctx: Ctx): NoteMeta[] {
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

/** One page with its text: { id }. */
export function get(input: { id: string }, ctx: Ctx): Note {
  return mustRead(ctx, input.id);
}

type SaveInput = Partial<Omit<NoteMeta, "created" | "updated">> & { body?: string; etag?: string; after?: string };

/**
 * Creates a page (no id) or changes one: only the fields given change; body replaces the whole text. etag: the one
 * read, so a page changed since (by an agent, by hand) isn't overwritten. A new page goes last under its parent, or
 * right after sibling `after`.
 */
export function save(input: SaveInput, ctx: Ctx): Note {
  const now = Date.now();
  const old = input.id ? readNote(ctx, input.id) : null;
  if (input.id && !old && !/^n\d+$/.test(input.id)) checkId(input.id);
  const id = old?.id ?? input.id ?? newId(ctx);
  const meta: NoteMeta = old
    ? { ...old }
    : { id, title: "", created: now, updated: now, by: "me" };
  delete (meta as Partial<Note>).body;
  delete (meta as Partial<Note>).etag;
  delete (meta as Partial<Note>).path;
  for (const k of ["title", "icon", "parent", "order", "type", "tags", "description", "by"] as const) {
    if (input[k] === undefined) continue;
    (meta as Record<string, unknown>)[k] = input[k] === null ? undefined : input[k];
  }
  // Which content / favourite a page is, or that it is 我的定位, is set once, when the page is made
  for (const k of ["content", "favorite", "kind"] as const) (meta as Record<string, unknown>)[k] = old ? old[k] : input[k] || undefined;
  if (meta.parent === id) meta.parent = undefined;
  if (meta.parent && !readNote(ctx, meta.parent)) throw new Error(`没有上级页面 ${meta.parent}`);
  if (meta.parent && isUnder(ctx, meta.parent, id)) throw new Error("不能把页面放进它自己下面");
  if (!old && meta.order === undefined) {
    const sibs = sortSiblings(tree(ctx).filter((m) => (m.parent ?? "") === (meta.parent ?? "")));
    const at = input.after ? sibs.findIndex((s) => s.id === input.after) : -1;
    if (at >= 0) {
      const a = sibs[at].order ?? at;
      const b = sibs[at + 1] ? (sibs[at + 1].order ?? at + 1) : a + 2;
      meta.order = (a + b) / 2;
    } else meta.order = sibs.length ? (sibs[sibs.length - 1].order ?? sibs.length) + 1 : 0;
  }
  meta.updated = now;
  const body = input.body ?? old?.body ?? "";
  ctx.fs.write(pathOf(id), serialize(meta, body), input.etag ? { etag: input.etag } : undefined);
  // A link to a page shows the page's title, as in Notion: renamed here, every link to it in other pages says the new name
  if (old && meta.title !== old.title) retitleLinks(ctx, id, meta.title);
  // A content's name is its page's title: renamed here, renamed in its record (what its conversation is told)
  const t = meta.title.trim();
  if (meta.content && old && t && t !== old.title.trim())
    updateContents(ctx, (f) => {
      const c = f.items.find((x) => x.id === meta.content);
      if (c) c.title = t.slice(0, 80);
    });
  if (meta.favorite && old && t && t !== old.title.trim())
    updateFavorites(ctx, (f) => {
      const x = f.items.find((y) => y.id === meta.favorite);
      if (x) x.title = t.slice(0, 80);
    });
  return mustRead(ctx, id);
}

/** Every `[…](id.md)` in the other pages gets the page's title as its text (no title: 未命名, as the tree shows). */
function retitleLinks(ctx: Ctx, id: string, title: string) {
  const text = (title.trim() || "未命名").replace(/([\\\[\]])/g, "\\$1");
  const re = new RegExp(`(^|[^!])\\[((?:\\\\.|[^\\]\\\\])*)\\]\\((?:\\./)?${id}\\.md\\)`, "g");
  for (const { meta, body } of all(ctx)) {
    if (meta.id === id || !body.includes(`${id}.md)`)) continue;
    const next = body.replace(re, (_m, pre) => `${pre}[${text}](${id}.md)`);
    if (next !== body) ctx.fs.write(pathOf(meta.id), serialize({ ...meta }, next));
  }
}

function isUnder(ctx: Ctx, id: string, ancestor: string) {
  const byId = new Map(all(ctx).map((n) => [n.meta.id, n.meta]));
  let cur = byId.get(id);
  for (let i = 0; cur && i < 100; i++) {
    if (cur.id === ancestor) return true;
    cur = cur.parent ? byId.get(cur.parent) : undefined;
  }
  return false;
}

/**
 * Moves a page (drag in the tree): under `parent` (null: top level), before sibling `before` (none: last). Siblings
 * are renumbered 0, 1, 2… so the order stays plain in the files.
 */
export function move(input: { id: string; parent?: string | null; before?: string }, ctx: Ctx) {
  const n = mustRead(ctx, input.id);
  const parent = input.parent || undefined;
  if (parent && (parent === n.id || isUnder(ctx, parent, n.id))) throw new Error("不能把页面放进它自己下面");
  const sibs = sortSiblings(tree(ctx).filter((m) => (m.parent ?? "") === (parent ?? "") && m.id !== n.id));
  const at = input.before ? sibs.findIndex((s) => s.id === input.before) : -1;
  const ordered = [...sibs];
  ordered.splice(at >= 0 ? at : ordered.length, 0, { ...n, parent });
  ordered.forEach((m, i) => {
    if (m.id === n.id) {
      const cur = mustRead(ctx, n.id);
      const meta: NoteMeta = { ...cur, parent, order: i };
      ctx.fs.write(pathOf(n.id), serialize(meta, cur.body));
    } else if (m.order !== i) {
      const cur = mustRead(ctx, m.id);
      ctx.fs.write(pathOf(m.id), serialize({ ...cur, order: i }, cur.body));
    }
  });
  return { ok: true };
}

/** Into the system Trash, with every page under it: { id }. A page that is a content / favourite takes it along (its folder to the Trash too); 我的定位 can't go. */
export async function remove(input: { id: string }, ctx: Ctx) {
  const metas = tree(ctx);
  const gone = new Set([checkId(input.id)]);
  for (const m of metas) if (m.parent && gone.has(m.parent)) gone.add(m.id);
  for (const m of metas) if (gone.has(m.id) && m.kind === "profile") throw new Error("「我的定位」那页 AI 写东西都要读，不能删（里面有它也在下面的页面）");
  for (const m of metas) if (gone.has(m.id) && m.content) await dropContent(ctx, m.content);
  for (const m of metas) if (gone.has(m.id) && m.favorite) await dropFavorite(ctx, m.favorite);
  for (const id of gone) if (ctx.fs.stat(pathOf(id))) ctx.fs.trash(pathOf(id));
  return { removed: [...gone] };
}

/** A page copied next to it, text and properties (not its subpages): { id }. */
export function duplicate(input: { id: string }, ctx: Ctx) {
  const n = mustRead(ctx, input.id);
  return save({ title: `${n.title || "未命名"} 副本`, icon: n.icon, parent: n.parent, type: n.type, tags: n.tags, description: n.description, body: n.body, after: n.id }, ctx);
}

/** The path of pages from the top down to `id` (breadcrumb). */
export function trail(input: { id: string }, ctx: Ctx) {
  const byId = new Map(tree(ctx).map((m) => [m.id, m]));
  const out: NoteMeta[] = [];
  let cur = byId.get(input.id);
  for (let i = 0; cur && i < 50; i++) {
    out.unshift(cur);
    cur = cur.parent ? byId.get(cur.parent) : undefined;
  }
  return out;
}

/** The kinds and tags in use, most used first: what the property pickers offer. */
export function vocab(_: unknown, ctx: Ctx) {
  const types = new Map<string, number>();
  const tags = new Map<string, number>();
  for (const { meta } of all(ctx)) {
    if (meta.type) types.set(meta.type, (types.get(meta.type) ?? 0) + 1);
    for (const t of meta.tags ?? []) tags.set(t, (tags.get(t) ?? 0) + 1);
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return { types: top(types), tags: top(tags) };
}

export type Hit = NoteMeta & { snippet?: string; path: string; score: number };

/**
 * Finds pages: q matched against title, description, tags, type and text (every word must match somewhere);
 * type / tag narrow it. No q: the newest changes. limit: 20 by default.
 */
export function search(input: { q?: string; type?: string; tag?: string; limit?: number }, ctx: Ctx): Hit[] {
  const words = (input.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const hits: Hit[] = [];
  for (const { meta, body } of all(ctx)) {
    if (input.type && meta.type !== input.type) continue;
    if (input.tag && !(meta.tags ?? []).includes(input.tag)) continue;
    const title = meta.title.toLowerCase();
    const head = [meta.description, meta.type, ...(meta.tags ?? [])].join(" ").toLowerCase();
    const text = body.toLowerCase();
    let score = 0;
    let snippet: string | undefined;
    let ok = true;
    for (const w of words) {
      if (title.includes(w)) score += 10;
      else if (head.includes(w)) score += 5;
      else {
        const i = text.indexOf(w);
        if (i < 0) {
          ok = false;
          break;
        }
        score += 1;
        if (!snippet) snippet = body.slice(Math.max(0, i - 40), i + 80).replace(/\s+/g, " ").trim();
      }
    }
    if (!ok) continue;
    hits.push({ ...meta, snippet, path: `${ctx.fs.root}/${pathOf(meta.id)}`, score });
  }
  hits.sort((a, b) => b.score - a.score || b.updated - a.updated);
  return hits.slice(0, input.limit ?? 20);
}
