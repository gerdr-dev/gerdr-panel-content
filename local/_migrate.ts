// Once per person: takes over what was kept before every page was the same kind (until 2026-12-17). Works were records
// in user/data/contents.json with a page each (`content: "c3"`), favourites in favorites.json (`favorite: "f3"`),
// 我的定位 was `kind: "profile"` and 写法 was found by its type. Now a page has a status, a folder, a link, and settings
// (_pages.ts); the old names become pages set up as the templates are. Nothing is deleted: the JSON files stay where
// they are and the pages as they were are copied to user/backup/. Two calls at once write the same, so the second
// does no harm. A helper file: nothing here is callable from a page.

import { all, DIR, parse, pathOf, serialize, type InputSettings, type NoteMeta } from "./_pages";
import { loadRuns, RUNS, updateRuns, type Run } from "./_runs";

type Old = { id: string; title: string; status?: string; session?: string; sessions?: string[]; fresh?: boolean; createdAt?: number };
type Content = Old & { posts?: { platform: string; url?: string; title?: string; note?: string; at: number }[] };
type Favorite = Old & { url?: string; text?: string; summary?: string; tags?: string[] };
type Page = { meta: NoteMeta & { content?: string; favorite?: string; kind?: string }; body: string };

const CONTENT_STATUS: Record<string, string> = { draft: "草稿", ready: "待发", published: "已发" };
const FAVORITE_STATUS: Record<string, string> = { saved: "已收藏", analyzing: "已收藏", failed: "没做完", done: "已拆解" };

export function migrate(ctx: Ctx) {
  if (ctx.fs.stat(RUNS) && loadRuns(ctx).migrated) return;
  const pages = all(ctx) as Page[];
  const contents = records<Content>(ctx, "contents");
  const favorites = records<Favorite>(ctx, "favorites");
  const runs: Record<string, Run> = {};
  const changed = new Set<Page>();
  const pageFor = (key: "content" | "favorite", x: Old, home: () => Page) => {
    let p = pages.find((y) => y.meta[key] === x.id || y.meta.folder === x.id);
    if (!p) {
      p = { meta: { id: x.id, title: x.title, parent: home().meta.id, by: "me", created: x.createdAt ?? Date.now(), updated: x.createdAt ?? Date.now() }, body: "" };
      pages.push(p);
    }
    const { session, sessions, fresh } = x;
    runs[p.meta.id] = { folder: x.id, ...(session ? { session } : {}), ...(sessions?.length ? { sessions } : {}), ...(fresh ? { fresh } : {}) };
    p.meta.folder = x.id;
    changed.add(p);
    return p;
  };
  // The page the records were under: by its title at the top level, made when there are records but no such page
  const home = (template: string, id: string) => {
    const t = template_(ctx, template);
    let p = pages.find((y) => !y.meta.parent && y.meta.title === t.meta.title) ?? pages.find((y) => y.meta.id === id);
    if (!p) {
      p = { meta: { ...t.meta, id, order: pages.length, by: "me", created: Date.now(), updated: Date.now() }, body: t.body };
      pages.push(p);
    }
    p.meta.input ??= t.meta.input;
    changed.add(p);
    return p;
  };

  for (const c of contents) {
    const p = pageFor("content", c, () => home("works", "works"));
    p.meta.status ??= CONTENT_STATUS[c.status ?? ""] ?? "草稿";
    if (c.posts?.length && !/^## 发布记录$/m.test(p.body)) p.body = `${p.body.trimEnd()}\n\n## 发布记录\n\n${c.posts.map(postLine).join("\n")}\n`.trimStart();
  }
  for (const x of favorites) {
    const p = pageFor("favorite", x, () => home("favorites", "favorites"));
    p.meta.status ??= FAVORITE_STATUS[x.status ?? ""] ?? "已收藏";
    p.meta.url ??= x.url;
    p.meta.description ??= x.summary;
    p.meta.tags ??= x.tags;
  }
  if (contents.length || pages.some((p) => !p.meta.parent && p.meta.title === "作品")) home("works", "works");
  if (favorites.length || pages.some((p) => p.meta.id === "favorites")) home("favorites", "favorites");
  for (const p of pages) if (p.meta.kind === "profile") (p.meta.read = true), changed.add(p);
  const byId = new Map(pages.map((p) => [p.meta.id, p]));
  const writing = pages.find((p) => p.meta.type === "写法" && byId.get(p.meta.parent ?? "")?.meta.type !== "写法");
  if (writing) (writing.meta.read = true), changed.add(writing);

  for (const p of changed) {
    const path = pathOf(p.meta.id);
    const backup = `user/backup/${DIR.split("/").pop()}-2026-12-17/${p.meta.id}.md`;
    if (ctx.fs.stat(path) && !ctx.fs.stat(backup)) ctx.fs.write(backup, ctx.fs.read(path));
    ctx.fs.write(path, serialize(p.meta, p.body));
  }
  updateRuns(ctx, (f) => {
    // Kept as they are when a call beside this one got here first and something was recorded since
    for (const [id, r] of Object.entries(runs)) f.items[id] ??= r;
    f.migrated = true;
  });
}

function records<T>(ctx: Ctx, name: string): T[] {
  const path = `user/data/${name}.json`;
  if (!ctx.fs.stat(path)) return [];
  return (JSON.parse(ctx.fs.read(path)) as { items: T[] }).items ?? [];
}

function template_(ctx: Ctx, name: string): { meta: NoteMeta & { input?: InputSettings }; body: string } {
  return parse(name, ctx.fs.read(`templates/${name}.md`));
}

/** A publish record as a line of the page: `- 2026-12-01 16:51 · 小红书 · [title](url) · note`. */
function postLine(p: NonNullable<Content["posts"]>[number]) {
  const d = new Date(p.at);
  const two = (n: number) => String(n).padStart(2, "0");
  const at = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
  const title = p.title?.replace(/([\\[\]])/g, "\\$1");
  const what = p.url ? `[${title || p.url}](${p.url})` : title;
  return `- ${[at, p.platform, what, p.note?.replace(/\s*\n\s*/g, " ")].filter(Boolean).join(" · ")}`;
}
