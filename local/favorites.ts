// A favourite can be a bookmark, a visual reference or a requested analysis.

import { latestSession, writeOutside } from "./_store";
import { favoritesHome as homePage, get as noteGet, pageForFavorite, remove as removePage, save as savePage } from "./notes";
import { dropFavorite, FAV_STATUSES, favFolderOf, findFav, loadFavorites, updateFavorites, type FavFrom, type Favorite, type FavStatus } from "./_favorites";

const now = () => Date.now();

/** Analyses use collect.agent from user/settings.json or Gerdr's default agent. */
function collectAgent(ctx: Ctx): string {
  if (!ctx.fs.stat("user/settings.json")) return "";
  try {
    return String(JSON.parse(ctx.fs.read("user/settings.json"))?.collect?.agent ?? "").trim();
  } catch {
    return "";
  }
}

const withFolder = (ctx: Ctx, x: Favorite) => ({ ...x, folder: favFolderOf(ctx, x).path, page: pageForFavorite(ctx, x) });

/** The first http(s) link in a text, trailing punctuation off. */
function firstURL(text: string): string | undefined {
  const m = text.match(/https?:\/\/[^\s<>"'，。、；！？）】]+/);
  return m?.[0].replace(/[.,;:!?)\]]+$/, "");
}

function shortTitle(text: string, url?: string) {
  const plain = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const t = plain || url || "收藏";
  return [...t].length > 30 ? [...t].slice(0, 30).join("") + "…" : t;
}

function fromLine(from?: FavFrom) {
  if (!from) return "";
  const bits = [from.label, from.panel && `面板 ${from.panel}`, from.task && `任务 ${from.task}`].filter(Boolean);
  return bits.length ? bits.join("，") : "";
}

/** Files a favourite: its entry and 原文.md in its folder, with what the person said. */
async function fileFavorite(ctx: Ctx, input: { text?: string; files?: { path: string; name?: string }[]; from?: FavFrom }, status: FavStatus) {
  const text = (input?.text ?? "").trim();
  const files = (input?.files ?? []).filter((f) => f?.path);
  if (!text && !files.length) throw new Error("贴一个链接，或者说一句要收藏什么");
  const url = firstURL(text);
  const x = updateFavorites(ctx, (f) => {
    const fav: Favorite = {
      id: `f${f.next++}`,
      title: shortTitle(text, url),
      ...(url ? { url } : {}),
      text,
      status,
      ...(input?.from ? { from: input.from } : {}),
      createdAt: now(),
      updatedAt: now(),
    };
    f.items.push(fav);
    return fav;
  });
  const dir = favFolderOf(ctx, x).path;
  const from = fromLine(input?.from);
  await writeOutside(
    ctx,
    dir,
    "原文.md",
    [
      `# ${x.title}`,
      "",
      ...(url ? [`链接：${url}`, ""] : []),
      "用户的原话：",
      "",
      text
        ? text
            .split("\n")
            .map((l) => `> ${l}`)
            .join("\n")
        : "> （没有文字，见下面的文件）",
      ...(files.length ? ["", "一起来的文件：", ...files.map((f) => `- ${f.path}`)] : []),
      ...(from ? ["", `从哪来：${from}`] : []),
      "",
      `收藏于 ${new Date(x.createdAt).toLocaleString("zh-CN")}`,
      "",
    ].join("\n"),
  );
  favFolderOf(ctx, x); // gives the folder its identity now that it exists
  const page = pageForFavorite(ctx, x);
  return { x, dir, url, page };
}

/** Keep the original API name for callers. The person’s words decide what to collect. */
export async function analyze(input: { text?: string; files?: { path: string; name?: string }[]; from?: FavFrom; agent?: string }, ctx: Ctx) {
  const files = (input?.files ?? []).filter((f) => f?.path);
  const { x, dir, url, page } = await fileFavorite(ctx, input, "analyzing");
  const prompt = [
    "照 collect-analysis 整理这条收藏。先读原文.md，按用户的用途决定留下什么。",
    "",
    `收藏编号 ${x.id}，文件夹 ${dir}（也是你的工作目录）。用户的原话和链接在里面的 原文.md。`,
    ...(url ? [`链接：${url}`] : []),
    ...(files.length ? [`一起来的文件：${files.map((f) => f.path).join("、")}`] : []),
    "",
    "默认记录来源和备注。想记画风或画面就留原图或代表帧和时间点。用户要分析时才按具体问题拆解。",
    `收藏页编号 ${page}。用 favorite_update 写回标题、摘要和标签。记录用 saved，完成所请求的拆解才用 done。未能满足的请求用 failed 说明原因。`,
  ].join("\n");
  const agent = input?.agent || collectAgent(ctx);
  const s = await ctx.sessions.start({
    cwd: dir,
    prompt,
    title: x.title,
    artifactsDir: dir,
    workspace: "none",
    tags: { favorite: x.id },
    ...(agent ? { agent } : {}),
  }).catch((error) => {
    edit({ id: x.id, status: "failed", summary: "原文已收藏，未能启动整理对话。" }, ctx);
    throw error;
  });
  updateFavorites(ctx, (f) => {
    const y = findFav(f, x.id);
    y.session = s.id;
    y.sessions = [s.id];
    y.updatedAt = now();
  });
  return { summary: `收进了收藏 ${x.id}「${x.title}」，正在整理`, id: x.id, page, folder: dir, session: s.id };
}

/** A favourite filed from a conversation (the favorite_add tool): linked to that conversation. → { id, folder, title } */
export async function add(input: { text?: string; files?: { path: string; name?: string }[] }, ctx: Ctx) {
  const { x, dir, page } = await fileFavorite(ctx, input, "saved");
  const session = ctx.caller.session;
  if (session)
    updateFavorites(ctx, (f) => {
      const y = findFav(f, x.id);
      y.session = session;
      y.sessions = [session];
    });
  return { id: x.id, folder: dir, title: x.title, page };
}

/** The page the favourites are under (「收藏」, made when missing): what /favorites opens. */
export function home(_: unknown, ctx: Ctx) {
  const first = loadFavorites(ctx).items[0];
  const parent = first ? noteGet({ id: pageForFavorite(ctx, first) }, ctx).parent : undefined;
  return { id: parent ?? homePage(ctx) };
}

/** Every favourite, newest first, with its folder. */
export function list(_: unknown, ctx: Ctx) {
  return loadFavorites(ctx)
    .items.slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((x) => withFolder(ctx, x));
}

/** One favourite with its folder: { id } */
export function get(input: { id: string }, ctx: Ctx) {
  return withFolder(ctx, findFav(loadFavorites(ctx), input.id));
}

/** Changes one: { id, title?, summary?, tags?, status? } */
export function edit(input: { id: string; title?: string; summary?: string; tags?: string[]; status?: FavStatus }, ctx: Ctx) {
  if (input.status && !FAV_STATUSES.includes(input.status)) throw new Error(`状态只能是 ${FAV_STATUSES.join(" / ")}`);
  const x = updateFavorites(ctx, (f) => {
    const x = findFav(f, input.id);
    if (input.title?.trim()) x.title = input.title.trim().slice(0, 80);
    if (input.summary !== undefined) x.summary = input.summary.trim() || undefined;
    if (input.tags)
      x.tags = input.tags
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);
    if (input.status) x.status = input.status;
    x.updatedAt = now();
    return x;
  });
  // Its page says the same: title, and the summary as the page's one-line description
  if (input.title?.trim() || input.summary !== undefined || input.tags)
    savePage({ id: pageForFavorite(ctx, x), title: x.title, description: x.summary ?? null, ...(x.tags ? { tags: x.tags } : {}) } as any, ctx);
  return x;
}

/** Opened by the user: what its conversation did since is seen. { id } */
export function seen(input: { id: string }, ctx: Ctx) {
  if (!findFav(loadFavorites(ctx), input.id).fresh) return;
  updateFavorites(ctx, (f) => (findFav(f, input.id).fresh = undefined));
}

/** Removes one: its page (and the pages under it) and its folder go to the Trash. { id } */
export async function remove(input: { id: string }, ctx: Ctx) {
  const x = findFav(loadFavorites(ctx), input.id);
  await removePage({ id: pageForFavorite(ctx, x) }, ctx);
  await dropFavorite(ctx, x.id);
}

/** Opens its folder in Finder. { id } */
export async function reveal(input: { id: string }, ctx: Ctx) {
  const f = favFolderOf(ctx, findFav(loadFavorites(ctx), input.id));
  if (!f.exists) throw new Error("找不到这条收藏的文件夹");
  await ctx.exec("open", [f.path]);
}

/** Its conversation, to carry on talking about it; a new one in its folder when it has none left. { id } → { session } */
export async function chat(input: { id: string }, ctx: Ctx) {
  let x = findFav(loadFavorites(ctx), input.id);
  // Switched to another agent while no event reached us (latestSession): open the new one
  const next = x.session ? latestSession(ctx, x.session, { favorite: x.id }) : "";
  if (next && next !== x.session)
    x = updateFavorites(ctx, (f) => {
      const y = findFav(f, x.id);
      y.session = next;
      y.sessions = [...new Set([...(y.sessions ?? []), next])];
      return y;
    });
  if (x.session && ctx.sessions.get(x.session)) return { session: x.session };
  const dir = favFolderOf(ctx, x).path;
  const s = await ctx.sessions.start({ cwd: dir, title: x.title, artifactsDir: dir, workspace: "none", tags: { favorite: x.id } });
  updateFavorites(ctx, (f) => {
    const y = findFav(f, x.id);
    y.session = s.id;
    y.sessions = [...new Set([...(y.sessions ?? []), s.id])];
  });
  return { session: s.id };
}

/**
 * A favourite's conversation finished a turn the user didn't drive (triggers/favorites.json): it shows as new and the
 * rail button gets a dot; only an explicit update can mark an analysis done.
 */
export function onSession(input: { event: { data: { id: string; status: string; prev?: string; continues?: string } } }, ctx: Ctx) {
  const d = input.event?.data;
  // Switched to another agent (its pane's menu): the favourite's 对话 opens the new conversation
  if (d?.continues && loadFavorites(ctx).items.some((y) => y.session === d.continues)) {
    updateFavorites(ctx, (f) => {
      for (const x of f.items.filter((y) => y.session === d.continues)) {
        x.session = d.id;
        x.sessions = [...new Set([...(x.sessions ?? []), d.id])];
      }
    });
  }
  if (!d || d.status !== "idle" || d.prev !== "running") return;
  if (ctx.sessions.get(d.id)?.byPerson) return;
  // Most conversations aren't a favourite's: don't rewrite the file (and wake the page) for them
  if (!loadFavorites(ctx).items.some((y) => y.session === d.id)) return;
  updateFavorites(ctx, (f) => {
    const x = f.items.find((y) => y.session === d.id)!;
    x.fresh = true;
    if (x.status === "analyzing") x.status = "saved";
    x.updatedAt = now();
  });
  ctx.badge.add();
}
