// Pages and AI: a collection's box (what is put in it becomes a page under it), a page's conversation
// and its folder. Any page with `folder` has these; which pages do, and what AI is asked, are the pages' settings
// (_pages.ts), not this code's.

import { migrate } from "./_migrate";
import { all, collectionOf, mustRead, type NoteMeta } from "./_pages";
import { changeRun, ensureFolder, ensureRoot, keyOf, linkSession, loadRuns, updateRuns } from "./_runs";
import { get as note, save } from "./notes";

type File = { path: string; name?: string };
type From = { panel?: string; session?: string; task?: string; label?: string };

/** What happens on every page that has files: { [id]: { session?, fresh? } }. For the tree. */
export function list(_: unknown, ctx: Ctx) {
  migrate(ctx);
  return Object.fromEntries(Object.entries(loadRuns(ctx).items).map(([id, r]) => [id, { session: r.session, fresh: r.fresh }]));
}

/** A page's folder (made if missing) and conversation: { id } → { id, folder, session?, fresh? } */
export async function get(input: { id: string }, ctx: Ctx) {
  const n = note(input, ctx);
  const r = loadRuns(ctx).items[n.id];
  return { id: n.id, folder: await folder(ctx, n), session: r?.session, fresh: r?.fresh };
}

const folder = (ctx: Ctx, n: NoteMeta) => ensureFolder(ctx, n.folder ?? keyOf(ctx, n.id));

/** The page a folder's number belongs to (c3, f3: addresses from before works and favourites were plain pages): { key } → { id } */
export function find(input: { key: string }, ctx: Ctx) {
  migrate(ctx);
  const n = all(ctx).find(({ meta }) => meta.folder === input.key || meta.id === input.key);
  if (!n) throw new Error(`没有这一页：${input.key}`);
  return { id: n.meta.id };
}

/** The page a conversation works on: { session } → { id } or null. */
export function ofSession(input: { session: string }, ctx: Ctx) {
  const n = pageOf(ctx, input.session);
  return n ? { id: n.id } : null;
}

/** By the conversation's tag, which a switch of agents carries along. `content` / `favorite`: conversations from before 2026-12-17. */
export function pageOf(ctx: Ctx, session: string): NoteMeta | undefined {
  const tags = session ? ctx.sessions.get(session)?.tags : undefined;
  if (!tags) return undefined;
  const key = tags.content ?? tags.favorite;
  return all(ctx).find(({ meta }) => (tags.page ? meta.id === tags.page : !!key && meta.folder === key))?.meta;
}

const firstURL = (text: string) => text.match(/https?:\/\/[^\s<>"'，。、；！？）】]+/)?.[0].replace(/[.,;:!?)\]]+$/, "");

/** A new page's name and text from what was put in the box: the first line names it; what the name doesn't say whole is kept in the text. */
function named(text: string) {
  const [first, ...rest] = text.split("\n");
  const url = firstURL(text);
  const plain = first.replace(/https?:\/\/\S+/g, "").replace(/^#+\s*/, "").replace(/\s+/g, " ").trim();
  const title = plain || url || "未命名";
  const short = [...title].length > 40 ? `${[...title].slice(0, 40).join("")}…` : title;
  const whole = short === first.replace(/^#+\s*/, "").trim();
  return { title: short, url, body: (whole ? rest.join("\n") : text).trim() };
}

/**
 * The box on a collection: { page, text, files?, from?, ai? } makes a page under `page` and hands it to AI as the
 * collection says (`ask`), unless `ai` is false. → { id, title, folder, session?, error? }; `error`: the page is there but
 * its conversation couldn't start, so the same text isn't put in twice.
 */
export async function submit(input: { page?: string; text: string; files?: File[]; from?: From; ai?: boolean }, ctx: Ctx) {
  migrate(ctx);
  const text = (input.text ?? "").trim();
  const files = (input.files ?? []).filter((f) => f?.path);
  if (!text && !files.length) throw new Error("写一句，或者贴一个链接");
  const home = input.page ? mustRead(ctx, input.page) : undefined;
  const { title, url, body } = named(text || files[0].name || files[0].path.split("/").pop()!);
  const from = [input.from?.label, input.from?.task && `任务 ${input.from.task}`, input.from?.panel].filter(Boolean).join(" · ");
  const n = save(
    {
      title,
      url,
      parent: home?.id,
      folder: true,
      body: [body, files.length && `一起来的文件：\n\n${files.map((f) => `- ${f.path}`).join("\n")}`, from && `从哪来：${from}`].filter(Boolean).join("\n\n") + "\n",
    },
    ctx,
  );
  const dir = await folder(ctx, n);
  const ask = home?.input?.ask?.trim() || (home ? "" : "照这页写的要求做。");
  if (input.ai === false || !ask) return { id: n.id, title: n.title, folder: dir };
  try {
    return { id: n.id, title: n.title, folder: dir, session: await open(ctx, n, firstMessage(n, dir, ask), home?.input?.agent) };
  } catch (e: any) {
    return { id: n.id, title: n.title, folder: dir, error: `页面建好了，但没能交给 AI：${e?.message ?? e}` };
  }
}

/**
 * This panel's intake (intakes/write.json): work from elsewhere (the secretary, another panel's agent) goes into the
 * collection set to take it (`input.intake`), as if put in its box; with none set, a page at the top level.
 */
export async function intake(input: { text?: string; files?: File[]; from?: From }, ctx: Ctx) {
  migrate(ctx);
  const home = all(ctx).find(({ meta }) => meta.input?.intake)?.meta;
  const r = await submit({ ...input, text: input?.text ?? "", page: home?.id }, ctx);
  return { summary: `建了一页「${r.title}」（${r.id}${home ? `，在「${home.title}」下面` : ""}）${r.session ? "，交给 AI 在做" : ""}${r.error ? `。${r.error}` : ""}`, ...r };
}

const firstMessage = (n: NoteMeta, dir: string, ask: string) =>
  [
    ask.trim(),
    "",
    "---",
    `这一页：「${n.title}」（编号 ${n.id}），文件夹 ${dir}。先用 note_read 读这页的正文，再看文件夹里已有的东西；做出来的文件都放进这个文件夹。`,
  ].join("\n");

/** The page's conversation, opened with nothing said when it has none, with its collection's agent: { id } → { session } */
export async function chat(input: { id: string }, ctx: Ctx) {
  const n = note(input, ctx);
  return { session: current(ctx, n.id) || (await open(ctx, n, undefined, collectionOf(ctx, n.id)?.input.agent)) };
}

/**
 * The page's conversation if it is still there. The person may have switched it to another agent (its pane's menu), maybe
 * more than once: onSession follows that as it happens, this makes up for an event that never came.
 */
function current(ctx: Ctx, id: string): string {
  const was = loadRuns(ctx).items[id]?.session;
  if (!was) return "";
  let now = was;
  const sessions = ctx.sessions.list();
  for (let i = 0; i < 8; i++) {
    const next = sessions.find((s) => s.continues === now);
    if (!next) break;
    now = next.id;
  }
  if (now !== was) linkSession(ctx, id, now);
  return ctx.sessions.get(now) ? now : "";
}

/** Opens a conversation for the page. It works in its folder (~/Gerdr/<project>/<install>), as every one of the panel's does, so it can look at other pages' folders. */
async function open(ctx: Ctx, n: NoteMeta, prompt?: string, agent?: string) {
  const dir = await folder(ctx, n);
  const s = await ctx.sessions.start({
    cwd: await ensureRoot(ctx),
    ...(prompt ? { prompt } : {}),
    title: n.title || "未命名",
    artifactsDir: dir,
    workspace: "none",
    tags: { page: n.id },
    ...(agent ? { agent } : {}),
  });
  linkSession(ctx, n.id, s.id);
  // A page that doesn't show its files has them all the same: turned on later they are there, deleted with it they go too
  changeRun(ctx, n.id, (r) => void (r.folder ??= n.folder ?? n.id));
  return s.id;
}

/** Opened by the person: what its conversation did since is seen. { id } */
export function seen(input: { id: string }, ctx: Ctx) {
  if (loadRuns(ctx).items[input.id]?.fresh) changeRun(ctx, input.id, (r) => void (r.fresh = undefined));
}

/** Shows its folder in Finder. { id } */
export async function reveal(input: { id: string }, ctx: Ctx) {
  await ctx.exec("open", [await folder(ctx, note(input, ctx))]);
}

/** The agents a collection's pages can go to. */
export function agents(_: unknown, ctx: Ctx) {
  return ctx.sessions
    .agents()
    .filter((a) => a.available)
    .map(({ id, name }) => ({ id, name }));
}

/**
 * A conversation changed (triggers/pages.json). Switched to another agent: its pages go on with the new one. Finished a
 * turn the person didn't drive: its pages show as new and the rail button gets a dot, until they're opened.
 */
export function onSession(input: { event: { data: { id: string; status: string; prev?: string; continues?: string } } }, ctx: Ctx) {
  const d = input.event?.data;
  if (!d) return;
  // Most conversations aren't a page's: don't rewrite the file (and wake the page) for them
  const on = (session: string) => Object.entries(loadRuns(ctx).items).flatMap(([id, r]) => (r.session === session ? [id] : []));
  if (d.continues) for (const id of on(d.continues)) linkSession(ctx, id, d.id);
  if (d.status !== "idle" || d.prev !== "running" || ctx.sessions.get(d.id)?.byPerson) return;
  const mine = on(d.id);
  if (!mine.length) return;
  updateRuns(ctx, (f) => mine.forEach((id) => (f.items[id].fresh = true)));
  ctx.badge.add();
}
