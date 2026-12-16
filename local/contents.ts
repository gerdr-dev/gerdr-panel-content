// Contents: the list, one content, making one, handing it to AI, its publish records. Every content has a number (c3),
// like a task, and a folder by that number (~/Gerdr/<project>/内容/c3/) made when the content is: its brief is 稿子.md,
// everything made for it goes in there, and its worker runs in it.

import { pageForContent, positioning, remove as removePage, save as savePage } from "./notes";
import {
  contentsRoot,
  dropContent,
  find,
  folderOf,
  loadContents,
  loadPresets,
  newId,
  savePresets,
  STATUSES,
  latestSession,
  updateContents,
  writeOutside,
  type Content,
  type Post,
  type Preset,
  type Status,
} from "./_store";

const now = () => Date.now();

/** With its folder's path and its page (the 内容 tree's page that is this content; made if missing). */
const withFolder = (ctx: Ctx, c: Content) => ({ ...c, folder: numbered(ctx, c), page: pageForContent(ctx, c) });

/**
 * The content's folder path, moved to its number first when it still has the title it was named by before folders were
 * numbered (c1, c2). Gerdr takes the conversations working in it along (their cwd, artifacts folder) and leaves the old
 * name as a link, so links in what they said before still open.
 */
function numbered(ctx: Ctx, c: Content): string {
  const f = folderOf(ctx, c);
  if (!f.exists || f.path.split("/").pop() === c.id) return f.path;
  try {
    return ctx.artifacts.rename(c.id, c.id) || f.path;
  } catch (e: any) {
    ctx.log(`${c.id} 的文件夹没能改成编号：${e?.message ?? e}`);
    return f.path;
  }
}

/** Every content, newest change first, with its folder's path. */
export function list(_: unknown, ctx: Ctx) {
  return loadContents(ctx)
    .items.slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((c) => withFolder(ctx, c));
}

/** One content with its folder: { id } */
export function get(input: { id: string }, ctx: Ctx) {
  return withFolder(ctx, find(loadContents(ctx), input.id));
}

/** Makes the content's folder with 稿子.md, unless it has one. Returns its path. */
async function ensureFolder(ctx: Ctx, c: Content, brief: string): Promise<string> {
  const f = folderOf(ctx, c);
  if (f.exists) return numbered(ctx, c);
  await writeOutside(ctx, f.path, "稿子.md", brief);
  folderOf(ctx, c); // gives the folder its identity and owner now that it exists
  return f.path;
}

function addContent(ctx: Ctx, title: string, source?: string): Content {
  const c = updateContents(ctx, (f) => {
    const c: Content = { id: newId(f), title: title.slice(0, 80), status: "draft", source, createdAt: now(), updatedAt: now() };
    f.items.push(c);
    return c;
  });
  pageForContent(ctx, c);
  return c;
}

/**
 * A new content: { text, ai?, note?, agent? }. The text's first line is its name; the whole text is its brief (稿子.md).
 * With `ai` it goes to a worker at once (`note`, or "make it from the brief").
 */
export async function create(input: { text: string; ai?: boolean; note?: string; agent?: string }, ctx: Ctx) {
  const text = (input.text ?? "").trim();
  if (!text) throw new Error("写一句这条内容要做什么（第一行当名字）");
  const title = text.split("\n")[0].trim().replace(/^#+\s*/, "") || "未命名内容";
  const c = addContent(ctx, title);
  const body = text.split("\n").slice(1).join("\n").trim();
  await ensureFolder(ctx, c, `# ${title}\n\n${body || "（这条内容要做什么、要求、大纲、参考，写在这里。）"}\n`);
  let session: string | undefined;
  if (input.ai) session = (await handoff({ id: c.id, note: input.note?.trim() || "照稿子.md 把这条内容做出来。", agent: input.agent }, ctx)).session;
  return { ...get({ id: c.id }, ctx), session };
}

/**
 * This panel's intake (intakes/write.json): writing work from elsewhere (the secretary, another panel's agent) becomes
 * a content, handed to AI at once in an ordinary content conversation, the same as 交给 AI: no bot of its own.
 * { text, files?, from? } → { summary, id, folder, session }
 */
export async function intake(
  input: { text?: string; files?: { path: string; name?: string }[]; from?: { panel?: string; session?: string; task?: string; label?: string } },
  ctx: Ctx,
) {
  const text = (input?.text ?? "").trim();
  if (!text) throw new Error("写一句要写什么内容");
  const files = (input?.files ?? []).filter((f) => f?.path);
  const from = input?.from;
  const fromLine = from ? [from.label, from.task && `任务 ${from.task}`, from.panel, from.session && `对话 ${from.session}`].filter(Boolean).join(" · ") : "";
  const title = text.split("\n")[0].trim().replace(/^#+\s*/, "").slice(0, 40) || "未命名内容";
  const brief = [
    title,
    "",
    "交过来时的原话：",
    "",
    ...text.split("\n").map((l) => `> ${l}`),
    ...(files.length ? ["", "一起来的文件：", ...files.map((f) => `- ${f.path}`)] : []),
    ...(fromLine ? ["", `从哪来：${fromLine}`] : []),
  ].join("\n");
  const c = await create({ text: brief, ai: true }, ctx);
  return { summary: `建了内容 ${c.id}「${c.title}」，交给 AI 在写`, id: c.id, folder: c.folder, session: c.session };
}

/** A new content for an agent (content_create): its number and folder with 稿子.md, nothing handed out. */
export async function createBare(input: { title: string; brief?: string }, ctx: Ctx) {
  const title = (input.title ?? "").trim().replace(/^#+\s*/, "");
  if (!title) throw new Error("给这条内容起个名字");
  const c = addContent(ctx, title);
  await ensureFolder(ctx, c, `# ${title}\n\n${input.brief?.trim() || "（这条内容要做什么、要求、大纲、参考，写在这里。）"}\n`);
  return get({ id: c.id }, ctx);
}

/** Changes a content: { id, title?, status? }. Its folder keeps its number: the name is only what the list shows. */
export function edit(input: { id: string; title?: string; status?: Status }, ctx: Ctx) {
  if (input.status && !STATUSES.includes(input.status)) throw new Error(`状态只能是 ${STATUSES.join(" / ")}`);
  const title = input.title?.trim();
  const c = updateContents(ctx, (f) => {
    const c = find(f, input.id);
    if (title) c.title = title.slice(0, 80);
    if (input.status) c.status = input.status;
    c.updatedAt = now();
    return c;
  });
  if (title) savePage({ id: pageForContent(ctx, c), title: c.title }, ctx);
  return c;
}

/** Opened by the user: what its worker did since is seen. { id } */
export function seen(input: { id: string }, ctx: Ctx) {
  if (!find(loadContents(ctx), input.id).fresh) return;
  updateContents(ctx, (f) => (find(f, input.id).fresh = undefined));
}

/** Removes a content: its page (and the pages under it) and its folder go to the Trash. { id } */
export async function remove(input: { id: string }, ctx: Ctx) {
  const c = find(loadContents(ctx), input.id);
  await removePage({ id: pageForContent(ctx, c) }, ctx);
  await dropContent(ctx, c.id);
}

/** Opens the content's folder in Finder. { id } */
export async function reveal(input: { id: string }, ctx: Ctx) {
  const f = folderOf(ctx, find(loadContents(ctx), input.id));
  if (!f.exists) throw new Error("找不到这条内容的文件夹");
  await ctx.exec("open", [f.path]);
}

function firstMessage(ctx: Ctx, c: Content, dir: string, note: string, source?: Content) {
  return [
    note.trim(),
    "",
    "---",
    `这条内容：「${c.title}」（id ${c.id}），文件夹 ${dir}（你的工作目录是它上一层的 内容/，每条内容一个文件夹）。先读里面的 稿子.md，照 content-studio 这个 skill 做，做出来的都放进这条内容的文件夹。`,
    ...(source ? [`它是照「${source.title}」（id ${source.id}）另写的：先看那条的文件夹 ${folderOf(ctx, source).path}，原内容不动。`] : []),
    "",
    "我的定位：",
    positioning(ctx),
  ].join("\n");
}

/**
 * Hands work on a content to AI: { id, note, fresh?, agent? }. Its conversation goes on when it has one (the user keeps
 * talking to the worker that made it), unless `fresh`: then a new conversation in its folder. Returns the session id.
 */
export async function handoff(input: { id: string; note: string; fresh?: boolean; agent?: string; source?: string }, ctx: Ctx) {
  if (!input.note?.trim()) throw new Error("写一句要 AI 做什么");
  const c = followSwitch(ctx, find(loadContents(ctx), input.id));
  const dir = await ensureFolder(ctx, c, `# ${c.title}\n`);
  const source = input.source ? find(loadContents(ctx), input.source) : undefined;
  let id = !input.fresh && c.session && ctx.sessions.get(c.session) ? c.session : "";
  if (id) await ctx.sessions.send(id, input.note.trim(), { show: true });
  else id = await startFor(ctx, c, dir, firstMessage(ctx, c, dir, input.note, source), input.agent);
  return { session: id };
}

/** c with its conversation moved on to the one that carries it on with another agent, if the switch was missed (latestSession). */
function followSwitch(ctx: Ctx, c: Content): Content {
  const next = c.session ? latestSession(ctx, c.session, { content: c.id }) : "";
  if (!next || next === c.session) return c;
  return updateContents(ctx, (f) => {
    const x = find(f, c.id);
    x.session = next;
    x.sessions = [...new Set([...(x.sessions ?? []), next])];
    return x;
  });
}

/**
 * The content's conversation, opened (with nothing said) when it has none yet: { id } → { session }. The page shows it
 * in the panel agent's column whenever the content is open, so whatever the user types there is about this content.
 * What it works on comes from `instructions` (agent.ts) when the agent starts; positioning from content_info.
 */
export async function chat(input: { id: string }, ctx: Ctx) {
  const c = followSwitch(ctx, find(loadContents(ctx), input.id));
  if (c.session && ctx.sessions.get(c.session)) return { session: c.session };
  const dir = await ensureFolder(ctx, c, `# ${c.title}\n`);
  return { session: await startFor(ctx, c, dir) };
}

/**
 * Opens a conversation for the content (tagged content=<id>) and makes it the content's current one. It works in 内容/,
 * as every conversation of the panel does (chats.ts), so it can look at the others too; its artifacts folder is the
 * content's own.
 */
async function startFor(ctx: Ctx, c: Content, dir: string, prompt?: string, agent?: string) {
  const s = await ctx.sessions.start({
    cwd: contentsRoot(ctx),
    ...(prompt ? { prompt } : {}),
    title: c.title,
    artifactsDir: dir,
    workspace: "none",
    tags: { content: c.id },
    ...(agent ? { agent } : {}),
  });
  updateContents(ctx, (f) => {
    const x = find(f, c.id);
    x.session = s.id;
    x.sessions = [...new Set([...(x.sessions ?? []), s.id])];
    x.updatedAt = now();
  });
  return s.id;
}

/** "另写一篇": a new content from this one, handed to AI with the note. { id, note } → the new content and its session */
export async function derive(input: { id: string; note: string; agent?: string }, ctx: Ctx) {
  if (!input.note?.trim()) throw new Error("写一句这一篇要怎么写");
  const src = find(loadContents(ctx), input.id);
  const c = addContent(ctx, `${src.title}（另一篇）`, src.id);
  await ensureFolder(ctx, c, `# ${c.title}\n\n照「${src.title}」另写一篇。\n\n这次的要求：${input.note.trim()}\n`);
  const r = await handoff(
    { id: c.id, note: `${input.note.trim()}\n\n写完后用 content_update 给这条内容起个合适的名字。`, source: src.id, agent: input.agent },
    ctx,
  );
  return { ...get({ id: c.id }, ctx), session: r.session };
}

/** Adds a publish record: { id, platform, url?, title?, note?, at? }. The content becomes "published". */
export function addPost(input: { id: string; platform: string; url?: string; title?: string; note?: string; at?: number }, ctx: Ctx) {
  if (!input.platform?.trim()) throw new Error("写上发到了哪个平台 / 账号");
  return updateContents(ctx, (f) => {
    const c = find(f, input.id);
    const p: Post = {
      id: `p${now().toString(36)}`,
      platform: input.platform.trim(),
      url: input.url?.trim() || undefined,
      title: input.title?.trim() || undefined,
      note: input.note?.trim() || undefined,
      at: input.at || now(),
    };
    c.posts = [...(c.posts ?? []), p];
    c.status = "published";
    c.updatedAt = now();
    return p;
  });
}

/** Removes a publish record: { id, post } */
export function removePost(input: { id: string; post: string }, ctx: Ctx) {
  updateContents(ctx, (f) => {
    const c = find(f, input.id);
    c.posts = (c.posts ?? []).filter((p) => p.id !== input.post);
  });
}

/** The presets for 交给 AI. */
export function presets(_: unknown, ctx: Ctx) {
  return loadPresets(ctx);
}

/** Saves the whole preset list: { presets } */
export function savePresetList(input: { presets: Preset[] }, ctx: Ctx) {
  const list = (input.presets ?? [])
    .filter((p) => p.label?.trim() && p.note?.trim())
    .map((p, i) => ({ id: p.id || `p${now().toString(36)}${i}`, label: p.label.trim(), note: p.note.trim(), mode: p.mode === "new" ? "new" : "here" }) as Preset);
  savePresets(ctx, list);
  return list;
}

/**
 * A worker of ours changed status (triggers/workers.json): when one finished a turn the user didn't drive, its content
 * shows "AI 做完了" and the rail button gets a dot, until the user opens it.
 */
export function onSession(input: { event: { data: { id: string; status: string; prev?: string; continues?: string } } }, ctx: Ctx) {
  const d = input.event?.data;
  // The person switched the content's conversation to another agent (its pane's menu): the page's 对话 opens the new one
  if (d?.continues && loadContents(ctx).items.some((x) => x.session === d.continues)) {
    updateContents(ctx, (f) => {
      for (const c of f.items.filter((x) => x.session === d.continues)) {
        c.session = d.id;
        c.sessions = [...new Set([...(c.sessions ?? []), d.id])];
      }
    });
  }
  if (!d || d.status !== "idle" || d.prev !== "running") return;
  if (ctx.sessions.get(d.id)?.byPerson) return;
  let hit = false;
  updateContents(ctx, (f) => {
    const c = f.items.find((x) => x.session === d.id);
    if (c) {
      c.fresh = true;
      c.updatedAt = now();
      hit = true;
    }
  });
  if (hit) ctx.badge.add();
}
