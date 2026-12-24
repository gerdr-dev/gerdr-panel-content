// What the panel's agents get as tools (MCP "work"), and what each is told when it starts. One family of tools, for
// pages: a work, a saved reference and a note differ only in their settings.

import { collectionOf, tree, type InputSettings, type NoteMeta } from "./_pages";
import { ensureFolder, keyOf, linkSession, root } from "./_runs";
import { get, list, save, search } from "./notes";
import { pageOf } from "./work";

const str = { type: "string" };

export const tools = {
  note_search: {
    description:
      "Search the pages of the panel's 内容 tree: the user's works, saved references, how they write, lessons, ideas, any note. Every word of q must match the title, description, tags, type or text; the other fields narrow it; no q lists the newest. Returns each page's id, title, status, type, tags, description, a snippet and its file path. Search before writing or deciding something the user may have a way for, and before adding a page that may exist.",
    input: {
      type: "object",
      properties: { q: str, under: { ...str, description: "only pages below this one (an id), at any depth" }, status: str, type: str, tag: str, limit: { type: "number" } },
    },
  },
  note_read: {
    description:
      "Read one page: its properties, Markdown text, the titles of the pages under it, its folder (when it has files) and the statuses it can have. Leave id out for the page this conversation was opened for. Pass its etag to note_write when replacing its text.",
    input: { type: "object", properties: { id: str } },
  },
  note_write: {
    description:
      "Create a page (no id) or change one (only the fields given change). body replaces the whole text: read it first and pass the etag. append adds to the text instead, at the end or under the heading `section`. For a piece of work or a saved reference, make the page under the collection it belongs to with folder: true and put the files in the folder returned. For what is worth keeping (a way of doing something the user confirmed, a lesson), one subject per page. Give every page a one-line description saying what is in it. Link other pages as [title](n7.md). The page's text is not stored in its folder, so a relative path like 关键帧/a.jpg finds nothing: show or link the folder's files by their absolute path (![00:03](/…/n63/关键帧/a.jpg)).",
    input: {
      type: "object",
      properties: {
        id: str,
        title: str,
        body: { ...str, description: "the page in Markdown" },
        append: { ...str, description: "Markdown to add to the text" },
        section: { ...str, description: "with append: the heading to add under, made when missing" },
        parent: { ...str, description: "the page it goes under (an id); leave out for the top level" },
        status: { ...str, description: "one of the statuses note_read gives" },
        type: str,
        tags: { type: "array", items: str },
        description: str,
        url: { ...str, description: "what the page is about, elsewhere (the original work)" },
        icon: { ...str, description: "one emoji" },
        folder: { type: "boolean", description: "the page has files and conversations of its own" },
        read: { type: "boolean", description: "AI reads this page before working in the panel. Only when the user asks" },
        view: { ...str, description: "how its subpages are shown: a view file of the user's, \"views/<name>.tsx\" (skill page-views); \"\" back to the list" },
        input: {
          type: "object",
          description:
            "A box on the page: what the user puts in it becomes a page under it. button, placeholder; ask: what AI is asked to do with each (empty: only make the page); statuses: for the pages under it, the first is a new one's; showStatus: in the tree; intake: work from elsewhere lands here. Replaces the box's settings whole. Only when the user asks",
        },
        etag: str,
      },
    },
  },
};

export function note_search(input: { q?: string; under?: string; status?: string; type?: string; tag?: string; limit?: number }, ctx: Ctx) {
  return search(input, ctx).map(({ score: _, created: __, order: ___, input: ____, folder: _____, ...h }) => h);
}

export async function note_read(input: { id?: string }, ctx: Ctx) {
  const mine = pageOf(ctx, ctx.caller.session)?.id;
  const id = input.id ?? mine;
  if (!id) throw new Error("这段对话不是为某一页开的：传 id（note_search 里找）");
  const n = get({ id }, ctx);
  const children = list(null, ctx)
    .filter((m) => m.parent === n.id)
    .map((m) => ({ id: m.id, title: m.title, status: m.status, description: m.description }));
  // Its own page has a folder even when the page doesn't show it: the conversation is told to put files there
  const key = n.folder ?? (n.id === mine ? keyOf(ctx, n.id) : undefined);
  return { ...n, folder: key ? await ensureFolder(ctx, key) : undefined, statuses: collectionOf(ctx, id)?.input.statuses, children };
}

type Write = Omit<Parameters<typeof save>[0], "order" | "by" | "after"> & { input?: InputSettings };

export async function note_write(input: Write, ctx: Ctx) {
  const n = save({ ...input, ...(input.id ? {} : { by: "ai" as const }) }, ctx);
  // A page with files made in a conversation: that conversation is where the person goes on about it
  if (!input.id && n.folder && ctx.caller.session) linkSession(ctx, n.id, ctx.caller.session);
  const folder = n.folder ? await ensureFolder(ctx, n.folder) : undefined;
  return {
    id: n.id,
    title: n.title,
    status: n.status,
    etag: n.etag,
    path: n.path,
    folder,
    gerdrCard: { title: `${input.id ? "改了" : "新建了"}页面：${n.title || n.id}`, body: n.description ?? "", tone: "ok" },
  };
}

const line = (n: NoteMeta) => `「${n.title || "未命名"}」（${n.id}）${n.description ? `：${n.description}` : ""}`;

/** Told to each conversation of ours when its agent starts: where it is and what it works on (survives /clear). */
export function instructions(_: unknown, ctx: Ctx) {
  const pages = tree(ctx);
  const must = pages.filter((n) => n.read);
  const boxes = pages.filter((n) => n.input);
  const mine = pageOf(ctx, ctx.caller.session);
  return [
    `你是内容面板里的一段对话。用户的内容是一棵页面树，用 note_search / note_read / note_write 查、读、写；有文件的页各有一个文件夹，多数在你的工作目录 ${root(ctx)} 下，路径以 note_read 给的为准。消息前面附的「正在看」（<gerdr-screen>）是用户发话时开着的那页和文件，「这篇」「这段」「这个文件」指的就是它。`,
    must.length &&
      `动手写或做东西之前，先用 note_read 读这几页，照它们来（下面有子页的，再读和这次有关的子页）：\n${must.map((n) => `- ${line(n)}`).join("\n")}`,
    boxes.length && `用户让你新做、新收一条时，先查有没有，再用 note_write 在对应的页下面建一页（folder: true），有了文件夹再动手：\n${boxes.map((n) => `- ${line(n)}`).join("\n")}`,
    "用户确认过的做法、得出的结论，记成页面；只和某一页有关的要求，记进那一页。只动用户说的那几页和它们的文件夹。",
    mine && `这段对话是为「${mine.title}」（${mine.id}）开的：没说别的就是在说这一页。动手前先用 note_read 读它，再看它的文件夹。做出来的文件都放进它的文件夹。`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
