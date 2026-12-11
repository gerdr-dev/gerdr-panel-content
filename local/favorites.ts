// 收藏夹: good work the user came across, kept and taken apart by AI. `intake` is this panel's intake
// (intakes/collect.json): the secretary or another panel hands things over through it (`gerdr panel intake
// default/content:collect "…"`), and the 收藏夹 page's box calls it too. Each favourite has a number (f3) and a folder
// by it; its conversation works in that folder and writes 拆解.md there (skills/collect-analysis).

import { contentsRoot, loadProfile, profileText, writeOutside } from "./_store";
import { FAV_STATUSES, favFolderOf, findFav, loadFavorites, updateFavorites, type FavFrom, type Favorite, type FavStatus } from "./_favorites";

const now = () => Date.now();

/** This panel's intake for good work (intakes/collect.json), by its key: its conversations carry it as their bot tag. */
const collectKey = (ctx: Ctx) => `${ctx.workspace.project}:collect`;

/**
 * The agent (a Gerdr role, Settings → Agent / `gerdr agent create`) analyses run on: user/settings.json
 * `{ "collect": { "agent": "<role id>" } }`. A role carries its own prompt, skills and MCP servers, which is how the
 * person gives this "bot" tools of its own; unset = Gerdr's default agent.
 */
function collectAgent(ctx: Ctx): string {
  if (!ctx.fs.stat("user/settings.json")) return "";
  try {
    return String(JSON.parse(ctx.fs.read("user/settings.json"))?.collect?.agent ?? "").trim();
  } catch {
    return "";
  }
}

const withFolder = (ctx: Ctx, x: Favorite) => ({ ...x, folder: favFolderOf(ctx, x).path });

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

/** Files a favourite: its entry (status analyzing) and 原文.md in its folder, with what the person said. */
async function fileFavorite(ctx: Ctx, input: { text?: string; files?: { path: string; name?: string }[]; from?: FavFrom }) {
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
      status: "analyzing",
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
  return { x, dir, url };
}

/**
 * Keeps something and hands it to AI to take apart: { text, files?, from? } → { summary, id, folder, session }.
 * The text is what the user said (a link, a few words); `files` are pictures or files that came with it; `from` who
 * handed it over (the secretary's task, another panel).
 */
export async function intake(input: { text?: string; files?: { path: string; name?: string }[]; from?: FavFrom; intake?: string; agent?: string }, ctx: Ctx) {
  const files = (input?.files ?? []).filter((f) => f?.path);
  const { x, dir, url } = await fileFavorite(ctx, input);
  const prompt = [
    "收藏并拆解这份作品，照 collect-analysis 这个 skill 做。",
    "",
    `收藏编号 ${x.id}，文件夹 ${dir}（也是你的工作目录）。用户的原话和链接在里面的 原文.md。`,
    ...(url ? [`链接：${url}`] : []),
    ...(files.length ? [`一起来的文件：${files.map((f) => f.path).join("、")}`] : []),
    "",
    "拆解写进这个文件夹的 拆解.md，下载的视频、截下的关键帧也放在这里。",
    "做完用 favorite_update 写回：title（作品本来的名字或一句话说它是什么）、summary（一两句：它是什么、为什么好）、tags（3–5 个），status 设成 done。拿不到内容做不下去，就把 status 设成 failed，summary 写清卡在哪。",
    "",
    "我的定位（拆解里「对我有什么用」照它写）：",
    profileText(loadProfile(ctx)),
  ].join("\n");
  const agent = input?.agent || collectAgent(ctx);
  const s = await ctx.sessions.start({
    cwd: dir,
    prompt,
    title: x.title,
    artifactsDir: dir,
    workspace: "none",
    // bot=<intake key>: the bot's group in the list (core BotGroups) gathers its conversations
    tags: { favorite: x.id, bot: input?.intake || collectKey(ctx) },
    ...(agent ? { agent } : {}),
  });
  updateFavorites(ctx, (f) => {
    const y = findFav(f, x.id);
    y.session = s.id;
    y.sessions = [s.id];
    y.updatedAt = now();
  });
  return { summary: `收进了收藏夹 ${x.id}「${x.title}」，开了一段拆解对话`, id: x.id, folder: dir, session: s.id };
}

/**
 * The bot's +: an empty conversation the person talks into, a chat like any other (model, mode, attachments). Its
 * agent files what they send with favorite_add and takes it apart (agent.ts instructions). { intake } → { session }
 */
export async function open(input: { intake?: string }, ctx: Ctx) {
  // Where the favourites' folders are (~/Gerdr/<project>/收藏/); before the first one, the contents' root
  const any = loadFavorites(ctx).items[0];
  const cwd = any ? favFolderOf(ctx, any).path.replace(/\/[^/]+\/?$/, "") : contentsRoot(ctx);
  const agent = collectAgent(ctx);
  const s = await ctx.sessions.start({
    cwd,
    workspace: "none",
    prepareInBackground: true,
    tags: { bot: input?.intake || collectKey(ctx), collect: "chat" },
    ...(agent ? { agent } : {}),
  });
  return { session: s.id };
}

/** A favourite filed from a conversation (the favorite_add tool): linked to that conversation. → { id, folder, title } */
export async function add(input: { text?: string; files?: { path: string; name?: string }[] }, ctx: Ctx) {
  const { x, dir } = await fileFavorite(ctx, input);
  const session = ctx.caller.session;
  if (session)
    updateFavorites(ctx, (f) => {
      const y = findFav(f, x.id);
      y.session = session;
      y.sessions = [session];
    });
  return { id: x.id, folder: dir, title: x.title };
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
  return updateFavorites(ctx, (f) => {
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
}

/** Opened by the user: what its conversation did since is seen. { id } */
export function seen(input: { id: string }, ctx: Ctx) {
  if (!findFav(loadFavorites(ctx), input.id).fresh) return;
  updateFavorites(ctx, (f) => (findFav(f, input.id).fresh = undefined));
}

/** Removes one; its folder goes to the Trash. { id } */
export async function remove(input: { id: string }, ctx: Ctx) {
  const x = findFav(loadFavorites(ctx), input.id);
  const f = favFolderOf(ctx, x);
  if (f.exists) {
    const r = await ctx.exec("osascript", ["-e", `tell application "Finder" to delete (POSIX file ${JSON.stringify(f.path)} as alias)`]);
    if (r.code !== 0) throw new Error(`没能把文件夹移到废纸篓：${r.stderr.trim()}。请在 Finder 里删掉 ${f.path} 再试`);
  }
  for (const s of x.sessions ?? []) await ctx.sessions.close(s).catch(() => {});
  updateFavorites(ctx, (f) => (f.items = f.items.filter((y) => y.id !== x.id)));
}

/** Opens its folder in Finder. { id } */
export async function reveal(input: { id: string }, ctx: Ctx) {
  const f = favFolderOf(ctx, findFav(loadFavorites(ctx), input.id));
  if (!f.exists) throw new Error("找不到这条收藏的文件夹");
  await ctx.exec("open", [f.path]);
}

/** Its conversation, to carry on talking about it; a new one in its folder when it has none left. { id } → { session } */
export async function chat(input: { id: string }, ctx: Ctx) {
  const x = findFav(loadFavorites(ctx), input.id);
  if (x.session && ctx.sessions.get(x.session)) return { session: x.session };
  const dir = favFolderOf(ctx, x).path;
  const s = await ctx.sessions.start({ cwd: dir, title: x.title, artifactsDir: dir, workspace: "none", tags: { favorite: x.id, bot: collectKey(ctx) } });
  updateFavorites(ctx, (f) => {
    const y = findFav(f, x.id);
    y.session = s.id;
    y.sessions = [...new Set([...(y.sessions ?? []), s.id])];
  });
  return { session: s.id };
}

/**
 * A favourite's conversation finished a turn the user didn't drive (triggers/favorites.json): it shows as new and the
 * rail button gets a dot; one still "analyzing" (the agent forgot favorite_update) counts as done.
 */
export function onSession(input: { event: { data: { id: string; status: string; prev?: string } } }, ctx: Ctx) {
  const d = input.event?.data;
  if (!d || d.status !== "idle" || d.prev !== "running") return;
  if (ctx.sessions.get(d.id)?.byPerson) return;
  // Most conversations aren't a favourite's: don't rewrite the file (and wake the page) for them
  if (!loadFavorites(ctx).items.some((y) => y.session === d.id)) return;
  updateFavorites(ctx, (f) => {
    const x = f.items.find((y) => y.session === d.id)!;
    x.fresh = true;
    if (x.status === "analyzing") x.status = "done";
    x.updatedAt = now();
  });
  ctx.badge.add();
}
