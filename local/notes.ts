// The pages of the 内容 tree, as a page or an agent works with them: list, read, save, move, remove, search. Their files
// and what is in them: _pages.ts. Handing one to AI, its conversations, a collection's box: work.ts.

import { migrate } from "./_migrate";
import { all, checkId, collectionOf, isUnder, mustRead, newId, parse, pathOf, readNote, serialize, sortSiblings, tree, type Note, type NoteMeta } from "./_pages";
import { changeRun, dropFolder, keyOf, loadRuns } from "./_runs";

export type { InputSettings, Note, NoteMeta, Preset } from "./_pages";

/**
 * Every page's properties (no text), in tree order: parents before children, siblings by order. `path`: its file (what
 * a row dragged onto a conversation puts there).
 */
export function list(_: unknown, ctx: Ctx): (NoteMeta & { path: string })[] {
  migrate(ctx);
  return tree(ctx).map((m) => ({ ...m, path: `${ctx.fs.root}/${pathOf(m.id)}` }));
}

export type Template = NoteMeta & { body: string };

/** The pages a new one can start from: templates/*.md, the same files as a page. */
export function templates(_: unknown, ctx: Ctx): Template[] {
  return ctx.fs
    .list("templates")
    .filter((f) => !f.dir && f.path.endsWith(".md"))
    .map((f) => {
      const { meta, body } = parse(f.path.replace(/^.*\//, "").slice(0, -3), ctx.fs.read(f.path));
      return { ...meta, body };
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Fills page `id` from a template: { id, template }. */
export function applyTemplate(input: { id: string; template: string }, ctx: Ctx): Note {
  const t = templates(null, ctx).find((x) => x.id === input.template);
  if (!t) throw new Error(`没有这个模板：${input.template}`);
  const { title, icon, type, tags, description, read, view, input: box, body } = t;
  return save({ id: input.id, title, icon, type, tags, description, read, view, input: box, body }, ctx);
}

/** One page with its text: { id }. */
export function get(input: { id: string }, ctx: Ctx): Note {
  migrate(ctx);
  return mustRead(ctx, input.id);
}

/** `null` clears a property. `folder: true` gives the page files and conversations, `false` hides them (nothing is deleted). */
type SaveInput = { [K in keyof Omit<NoteMeta, "created" | "updated" | "folder">]?: NoteMeta[K] | null } & {
  folder?: boolean;
  body?: string;
  /** Markdown added to the text instead of replacing it: at the end, or at the end of the part under the heading `section` (made when missing). */
  append?: string;
  section?: string;
  etag?: string;
  after?: string;
};

/**
 * Creates a page (no id) or changes one: only the fields given change; body replaces the whole text. etag: the one
 * read, so a page changed since (by an agent, by hand) isn't overwritten. A new page goes last under its parent, or
 * right after sibling `after`.
 */
export function save(input: SaveInput, ctx: Ctx): Note {
  migrate(ctx);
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
  for (const k of ["title", "icon", "parent", "order", "type", "tags", "description", "status", "url", "read", "view", "input", "by"] as const) {
    if (input[k] === undefined) continue;
    (meta as Record<string, unknown>)[k] = input[k] === null ? undefined : input[k];
  }
  if (!meta.view) meta.view = undefined; // "" is the list again, as null is
  if (input.folder === true && !meta.folder) meta.folder = keyOf(ctx, id);
  if (input.folder === false) meta.folder = undefined;
  if (meta.parent === id) meta.parent = undefined;
  // A new page in a collection starts at its first status
  if (!old && meta.folder && meta.status === undefined && meta.parent) meta.status = collectionOf(ctx, meta.parent, true)?.input.statuses?.[0];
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
  const body = input.append ? appended(input.body ?? old?.body ?? "", input.append, input.section) : (input.body ?? old?.body ?? "");
  ctx.fs.write(pathOf(id), serialize(meta, body), input.etag ? { etag: input.etag } : undefined);
  // A link to a page shows the page's title, as in Notion: renamed here, every link to it in other pages says the new name
  if (old && meta.title !== old.title) retitleLinks(ctx, id, meta.title);
  // Its folder's key stays with the page, so hiding its files and showing them again finds the same ones
  if (meta.folder && meta.folder !== id && loadRuns(ctx).items[id]?.folder !== meta.folder) changeRun(ctx, id, (r) => void (r.folder = meta.folder));
  // Work from elsewhere lands in one place
  if (input.input?.intake)
    for (const { meta: m, body: b } of all(ctx))
      if (m.id !== id && m.input?.intake) ctx.fs.write(pathOf(m.id), serialize({ ...m, input: { ...m.input, intake: undefined } }, b));
  return mustRead(ctx, id);
}

function appended(body: string, text: string, section?: string) {
  const add = text.trim();
  if (!section?.trim()) return `${body.trimEnd()}\n\n${add}\n`.trimStart();
  const title = section.trim().replace(/^#+\s*/, "");
  const lines = body.split("\n");
  const at = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+\s*/, "").trim() === title);
  if (at < 0) return `${body.trimEnd()}\n\n## ${title}\n\n${add}\n`.trimStart();
  const level = /^#+/.exec(lines[at])![0].length;
  let end = lines.findIndex((l, i) => i > at && /^#{1,6} /.test(l) && /^#+/.exec(l)![0].length <= level);
  if (end < 0) end = lines.length;
  const before = lines.slice(0, end).join("\n").trimEnd();
  // A list goes on as one list
  const gap = /^[-*] /.test(add) && /(^|\n)[-*] [^\n]*$/.test(before) ? "\n" : "\n\n";
  const after = lines.slice(end).join("\n");
  return `${before}${gap}${add}\n${after ? `\n${after}` : ""}`;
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

/**
 * Moves a page (drag in the tree): under `parent` (null: top level), before sibling `before` (none: last). Siblings
 * are renumbered 0, 1, 2… so the order stays plain in the files.
 */
export function move(input: { id: string; parent?: string | null; before?: string }, ctx: Ctx) {
  migrate(ctx);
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

/** Into the system Trash, with every page under it and their folders: { id }. */
export async function remove(input: { id: string }, ctx: Ctx) {
  migrate(ctx);
  const metas = tree(ctx);
  const gone = new Set([checkId(input.id)]);
  for (const m of metas) if (m.parent && gone.has(m.parent)) gone.add(m.id);
  for (const id of gone) await dropFolder(ctx, id, metas.find((m) => m.id === id)?.folder);
  for (const id of gone) if (ctx.fs.stat(pathOf(id))) ctx.fs.trash(pathOf(id));
  return { removed: [...gone] };
}

/**
 * The page the panel opens with when nothing is open (Side's useCodeHome): an empty one at the top of the tree, the
 * same "new page" the + makes. One left empty before is used again, so coming back with nothing open doesn't pile up
 * 未命名 pages. Returns its id.
 */
export function blank(_: unknown, ctx: Ctx): { id: string } {
  migrate(ctx);
  const metas = tree(ctx);
  const parents = new Set(metas.map((m) => m.parent).filter(Boolean));
  const empty = metas.find((m) => !m.parent && !m.title && !m.input && !m.folder && !m.read && !parents.has(m.id) && !readNote(ctx, m.id)?.body.trim());
  return { id: empty?.id ?? save({ title: "" }, ctx).id };
}

/** A page copied next to it, text and properties (not its subpages, its files or its conversations): { id }. */
export function duplicate(input: { id: string }, ctx: Ctx) {
  const n = mustRead(ctx, input.id);
  return save({ title: `${n.title || "未命名"} 副本`, icon: n.icon, parent: n.parent, type: n.type, tags: n.tags, description: n.description, url: n.url, status: n.status, input: n.input && { ...n.input, intake: undefined }, body: n.body, after: n.id }, ctx);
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
 * type / tag / status narrow it, `under` to the pages below one (at any depth). No q: the newest changes. limit: 20 by default.
 */
export function search(input: { q?: string; type?: string; tag?: string; status?: string; under?: string; limit?: number }, ctx: Ctx): Hit[] {
  migrate(ctx);
  const below = input.under ? new Set([input.under]) : null;
  if (below) for (const m of tree(ctx)) if (m.parent && below.has(m.parent)) below.add(m.id);
  const words = (input.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const hits: Hit[] = [];
  for (const { meta, body } of all(ctx)) {
    if (below && (meta.id === input.under || !below.has(meta.id))) continue;
    if (input.status && meta.status !== input.status) continue;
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
