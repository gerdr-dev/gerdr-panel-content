// What the agents working on contents get as tools (MCP "work"), and what each is told about itself.

import { contentOfSession, contentsRoot, find, folderOf, libraryDir, loadContents, loadProfile, profileText, STATUSES } from "./_store";
import { addPost, createBare, edit } from "./contents";
import { list as writingList, read as writingRead, save as writingSave } from "./writing";
import { FAV_STATUSES, favFolderOf, favoriteOfSession, findFav, loadFavorites } from "./_favorites";
import { add as favAdd, edit as favEdit } from "./favorites";
import { get as noteGet, list as noteList, save as noteSave, search as noteSearch } from "./notes";

export const tools = {
  note_search: {
    description:
      "Search the user's notes (笔记: how they write for each platform, how they take pieces apart, operations / video notes per product, ideas, what earlier work taught). Every word of q must match the title, description, tags, type or text; type / tag narrow it; no q lists the newest. Returns each page's id, title, type, tags, description, a snippet and its file path. Search before writing or deciding something the user may have a way for.",
    input: {
      type: "object",
      properties: { q: { type: "string" }, type: { type: "string", description: "写法 / 拆解 / 运营 / 视频 / 灵感 …" }, tag: { type: "string" }, limit: { type: "number" } },
    },
  },
  note_read: {
    description: "Read one note page (its properties and Markdown text) and the titles of the pages under it. Pass its etag to note_write when changing it.",
    input: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  note_write: {
    description:
      "Create a note page (no id) or change one (only the fields given change; body replaces the whole text, so read it first and pass the etag). Write what is worth keeping for later work: a way of doing something the user confirmed, what a teardown found, a lesson. Keep one subject per page, put it under the page it belongs to (parent), and give it a one-line description saying what is in it (search shows it). Link other pages as [title](n7.md).",
    input: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        body: { type: "string", description: "the page in Markdown" },
        parent: { type: "string", description: "the page it goes under (an id); leave out for the top level" },
        type: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        description: { type: "string" },
        icon: { type: "string", description: "one emoji" },
        etag: { type: "string" },
      },
    },
  },
  writing_read: {
    description:
      "Read one of the user's writing preferences (写法) as they have it now: name is 写作偏好 (general) or a platform (小红书, 抖音, 公众号…). Leave name out to list them. Returns the text and an etag for writing_update.",
    input: { type: "object", properties: { name: { type: "string" } } },
  },
  writing_update: {
    description:
      "Save a lasting preference the user stated (\"以后小红书都…\", \"我不喜欢…\") into their writing preferences: the whole new text of that file (read it first with writing_read and pass its etag; change only the part it concerns, usually under 我的偏好). A new platform name creates its file. Not for a request about one content (that goes in its 稿子.md).",
    input: {
      type: "object",
      properties: { name: { type: "string" }, text: { type: "string" }, etag: { type: "string" } },
      required: ["name", "text"],
    },
  },
  content_info: {
    description:
      "The content you work on (or the one with `id`): its name, status, folder, publish records, and the creator's positioning (我的定位) to write from. Call it before writing anything.",
    input: { type: "object", properties: { id: { type: "string", description: "a content id (c12); leave out for your own" } } },
  },
  content_list: {
    description: "Every content in this panel (id, name, status, folder), newest first: to avoid repeating one, or to find one the user names.",
    input: { type: "object", properties: {} },
  },
  content_create: {
    description:
      "Start a new content the user asked for (an article, a post, a video…): it gets a number (c7) and its own folder under 内容/ with 稿子.md holding `brief` (what to make, requirements, outline, references, in the user's words). Returns its id and folder: make it there. Not for another version of one that exists (that goes in its folder).",
    input: {
      type: "object",
      properties: { title: { type: "string", description: "its name, as the user would call it" }, brief: { type: "string" } },
      required: ["title"],
    },
  },
  content_update: {
    description: `Change the content's name or status. Status: draft (草稿, being made), ready (待发, done and waiting to go out), published (已发). Set ready when what the user asked for is done and nothing waits on them; the folder follows a new name.`,
    input: {
      type: "object",
      properties: { id: { type: "string" }, title: { type: "string" }, status: { type: "string", enum: STATUSES } },
    },
  },
  content_add_post: {
    description:
      "Record that the content went out: the platform / account, the link to the post. Call it after you published it for the user (or they told you they did); it marks the content published.",
    input: {
      type: "object",
      properties: {
        id: { type: "string" },
        platform: { type: "string", description: "小红书 / 公众号 / X / 抖音… and the account if there are several" },
        url: { type: "string" },
        title: { type: "string" },
        note: { type: "string" },
      },
      required: ["platform"],
    },
  },
  favorite_add: {
    description:
      "File what the user sent into their favourites (收藏夹) before taking it apart: text is their words with the link as they wrote it; files are the paths of pictures or files that came with it. Returns its id and folder: work in that folder (拆解.md, downloads, key frames) and write back with favorite_update. One call per work they send.",
    input: {
      type: "object",
      properties: {
        text: { type: "string", description: "the user's words, with the link" },
        files: { type: "array", items: { type: "object", properties: { path: { type: "string" }, name: { type: "string" } }, required: ["path"] } },
      },
    },
  },
  favorite_update: {
    description:
      "Write back what you found about the favourite (收藏) you are taking apart: title (the work's own name, or one line saying what it is), summary (one or two lines: what it is and why it's good), tags (3–5), status (done when 拆解.md is written; failed when you couldn't get at the work, with summary saying why). Leave id out for your own.",
    input: {
      type: "object",
      properties: {
        id: { type: "string", description: "a favourite's id (f3); leave out for your own" },
        title: { type: "string" },
        summary: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        status: { type: "string", enum: FAV_STATUSES },
      },
    },
  },
  favorite_list: {
    description:
      "The user's favourites (收藏夹): good work they kept, each taken apart in 拆解.md in its folder (why it's good, what can be borrowed). Look here for references before writing a content: find the related ones by title / summary / tags and read their 拆解.md.",
    input: { type: "object", properties: {} },
  },
};

export function writing_read(input: { name?: string }, ctx: Ctx) {
  return input.name ? writingRead({ name: input.name }, ctx) : writingList(undefined, ctx);
}

export async function writing_update(input: { name: string; text: string; etag?: string }, ctx: Ctx) {
  await writingSave(input, ctx);
  return { ok: true, gerdrCard: { title: `记下了：${input.name}的写法`, body: "在面板的「写法」页能看到和改", tone: "ok" } };
}

function mine(ctx: Ctx, id?: string) {
  if (id) return find(loadContents(ctx), id);
  const c = contentOfSession(ctx, ctx.caller.session);
  if (!c) throw new Error("这段对话不是在做某条内容：传 id（content_list 里找）");
  return c;
}

export function content_info(input: { id?: string }, ctx: Ctx) {
  const c = mine(ctx, input.id);
  return { ...c, folder: folderOf(ctx, c).path, library: libraryDir(ctx).path, positioning: profileText(loadProfile(ctx)) };
}

export function content_list(_: unknown, ctx: Ctx) {
  return loadContents(ctx).items.map((c) => ({ id: c.id, title: c.title, status: c.status, folder: folderOf(ctx, c).path, updatedAt: c.updatedAt }));
}

export async function content_create(input: { title: string; brief?: string }, ctx: Ctx) {
  const c = await createBare(input, ctx);
  return { id: c.id, title: c.title, folder: c.folder, gerdrCard: { title: `新建了内容：${c.title}`, body: `编号 ${c.id}，在左边的内容列表里`, tone: "ok" } };
}

export function content_update(input: { id?: string; title?: string; status?: any }, ctx: Ctx) {
  return edit({ id: mine(ctx, input.id).id, title: input.title, status: input.status }, ctx);
}

export function content_add_post(input: { id?: string; platform: string; url?: string; title?: string; note?: string }, ctx: Ctx) {
  const p = addPost({ ...input, id: mine(ctx, input.id).id }, ctx);
  return { ...p, gerdrCard: { title: `已记下发布：${p.platform}`, body: p.url ?? "", tone: "ok" } };
}

function myFavorite(ctx: Ctx, id?: string) {
  if (id) return findFav(loadFavorites(ctx), id);
  const x = favoriteOfSession(ctx, ctx.caller.session);
  if (!x) throw new Error("这段对话不是在拆解某条收藏：传 id（favorite_list 里找）");
  return x;
}

export async function favorite_add(input: { text?: string; files?: { path: string; name?: string }[] }, ctx: Ctx) {
  const x = await favAdd(input, ctx);
  return { ...x, gerdrCard: { title: `收进了收藏夹：${x.title}`, body: `编号 ${x.id}，文件夹 ${x.folder}`, tone: "ok" } };
}

export function favorite_update(input: { id?: string; title?: string; summary?: string; tags?: string[]; status?: any }, ctx: Ctx) {
  const x = favEdit({ ...input, id: myFavorite(ctx, input.id).id }, ctx);
  return { ...x, gerdrCard: { title: `收藏夹：${x.title}`, body: x.summary ?? "", tone: "ok" } };
}

export function favorite_list(_: unknown, ctx: Ctx) {
  return loadFavorites(ctx)
    .items.slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((x) => ({ id: x.id, title: x.title, url: x.url, status: x.status, summary: x.summary, tags: x.tags, folder: favFolderOf(ctx, x).path }));
}

export function note_search(input: { q?: string; type?: string; tag?: string; limit?: number }, ctx: Ctx) {
  return noteSearch(input, ctx).map(({ score: _, created: __, order: ___, ...h }) => h);
}

export function note_read(input: { id: string }, ctx: Ctx) {
  const n = noteGet(input, ctx);
  const children = noteList(null, ctx)
    .filter((m) => m.parent === n.id)
    .map((m) => ({ id: m.id, title: m.title, description: m.description }));
  return { ...n, children };
}

export function note_write(input: Parameters<typeof noteSave>[0], ctx: Ctx) {
  const n = noteSave({ ...input, ...(input.id ? {} : { by: "ai" as const }) }, ctx);
  return { id: n.id, title: n.title, etag: n.etag, path: n.path, gerdrCard: { title: `${input.id ? "改了" : "记下了"}笔记：${n.title || n.id}`, body: n.description ?? "", tone: "ok" } };
}

/** Told to each conversation of ours when its agent starts: where it is and what it works on (survives /clear). */
export function instructions(_: unknown, ctx: Ctx) {
  const root = contentsRoot(ctx);
  const where = `你是内容面板里的一段对话，工作目录是 ${root}：用户的每条内容（文章、图文、视频……）一个按编号起名的文件夹（c3/），里面的 稿子.md 是这条内容的要求。消息前面附的「正在看」（<gerdr-screen>）是用户发话时开着的那条内容和文件，「这篇」「这段」「这个文件」指的就是它。做法见 content-studio skill。用户的笔记（各平台写法、拆解方法、运营和视频笔记、灵感）用 note_search / note_read 查，动手前先查有没有相关的；用户确认过的做法、拆解得出的结论用 note_write 记成笔记。`;
  const fav = favoriteOfSession(ctx, ctx.caller.session);
  if (fav)
    return `你是内容面板里拆解一条收藏的对话：收藏 ${fav.id}「${fav.title}」，文件夹 ${favFolderOf(ctx, fav).path}，用户的原话和链接在里面的 原文.md，拆解写在 拆解.md。做法见 collect-analysis skill；拆解有了新结论就用 favorite_update 写回 title / summary / tags，做完把 status 设成 done。`;
  const c = contentOfSession(ctx, ctx.caller.session);
  if (!c)
    return `${where}用户要新写一条就用 content_create 建（有了编号和文件夹再动手）；说的是已有的哪一条不清楚时，用 content_list 找或者问一句。只动用户说的那几条的文件夹。`;
  return `${where}这段对话是为「${c.title}」（id ${c.id}，文件夹 ${folderOf(ctx, c).path}）开的：没说别的就是在说这一条。动手前先读它的 稿子.md；用 content_info 拿它的现状和我的定位。做出来的都放进这条内容的文件夹。`;
}
