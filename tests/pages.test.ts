import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { instructions, note_read, note_write } from "../local/agent";
import { applyTemplate, blank, get, list, remove, save, search } from "../local/notes";
import { root } from "../local/_runs";
import { chat, intake, list as runs, onSession, submit } from "../local/work";

// The real stores over files in memory; no folders or agent sessions are made.
function fixture(seed: Record<string, string> = {}) {
  const files = new Map<string, string>(Object.entries(seed));
  for (const f of readdirSync("templates")) files.set(`templates/${f}`, readFileSync(`templates/${f}`, "utf8"));
  const dirs = new Set<string>();
  const sessions: any[] = [];
  const sent: [string, string][] = [];
  const closed: string[] = [];
  const ctx = {
    fs: {
      root: "/panel",
      list: (dir: string) => [...files.keys()].filter((p) => p.startsWith(dir + "/")).map((path) => ({ path })),
      stat: (p: string) => (files.has(p) ? { mtime: 1, etag: files.get(p) } : null),
      read: (p: string) => files.get(p),
      write: (p: string, text: string) => files.set(p, text),
      trash: (p: string) => files.delete(p),
    },
    caller: {} as any,
    dirs: { stat: (p: string) => (dirs.has(p) ? { path: p, dir: true, git: false } : null) },
    artifacts: { folder: ({ key, under }: any) => ({ path: `/g/${under ? under + "/" : ""}${key}`, exists: dirs.has(`/g/${under ? under + "/" : ""}${key}`) }) },
    exec: async (cmd: string, args: string[]) => {
      if (cmd === "mkdir") dirs.add(args[1]);
      return { code: 0, stderr: "" };
    },
    sessions: {
      start: async (o: any) => (sessions.push({ id: `s${sessions.length + 1}`, ...o }), sessions.at(-1)),
      get: (id: string) => sessions.find((s) => s.id === id),
      list: () => sessions,
      send: async (id: string, text: string) => void sent.push([id, text]),
      close: async (id: string) => void closed.push(id),
    },
    badge: { add: () => {} },
  } as unknown as Ctx;
  return { ctx, files, sessions, sent, closed, dirs };
}
const collection = (ctx: Ctx, template: string) => applyTemplate({ id: save({ title: "" }, ctx).id, template }, ctx);

test("a new user's tree is empty, and no page comes back by itself", async () => {
  const { ctx } = fixture();
  expect(list(null, ctx)).toEqual([]);
  const p = collection(ctx, "positioning");
  await remove({ id: p.id }, ctx);
  expect(list(null, ctx)).toEqual([]);
  expect(save({ title: "x" }, ctx).id).not.toBe(p.id); // numbers aren't used twice
});

test("conversations work in a folder named after the install, the main one's older 内容/ kept", () => {
  const { ctx, dirs } = fixture();
  (ctx as any).fs.root = "/panels/content";
  expect(root(ctx as any)).toBe("/g/content");
  dirs.add("/g/内容");
  expect(root(ctx as any)).toBe("/g/内容");
  (ctx as any).fs.root = "/panels/gerdr-panel-content";
  expect(root(ctx as any)).toBe("/g/gerdr-panel-content");
});

test("the page opened with nothing open is an empty one, made again only when none is left", () => {
  const { ctx } = fixture();
  const first = blank(null, ctx as any).id;
  expect(blank(null, ctx as any).id).toBe(first); // still empty: the same one, no second 未命名
  save({ id: first, body: "写了点东西" }, ctx as any);
  const second = blank(null, ctx as any).id;
  expect(second).not.toBe(first);
  expect(list(null, ctx as any).length).toBe(2);
});

test("the box makes pages under its own page, whatever it is called", async () => {
  const { ctx, sessions } = fixture();
  const a = save({ title: "客户案例", input: { ask: "写三句摘要", statuses: ["新", "看过"] } }, ctx);
  const b = save({ title: "别的", input: { ask: "x" } }, ctx);
  await submit({ page: b.id, text: "later" }, ctx);
  const r = await submit({ page: a.id, text: "雨夜的画风 https://example.org/n" }, ctx);
  const n = get({ id: r.id }, ctx);
  expect([n.parent, n.status, n.url, n.title]).toEqual([a.id, "新", "https://example.org/n", "雨夜的画风"]);
  expect(n.body).toContain("雨夜的画风 https://example.org/n");
  expect(sessions.at(-1).prompt).toStartWith("写三句摘要");
  expect(sessions.at(-1).tags).toEqual({ page: n.id });
});

test("a box with nothing to ask, and 只建页, start no conversation", async () => {
  const { ctx, sessions } = fixture();
  const a = save({ title: "a", input: {} }, ctx);
  await submit({ page: a.id, text: "x" }, ctx);
  await submit({ page: collection(ctx, "works").id, text: "x", ai: false }, ctx);
  expect(sessions.length).toBe(0);
});

test("a conversation that can't start leaves the page and says so", async () => {
  const { ctx } = fixture();
  ctx.sessions.start = async () => { throw new Error("offline"); };
  const r = await submit({ page: collection(ctx, "favorites").id, text: "https://example.org/x" }, ctx);
  expect(r.error).toContain("offline");
  expect(get({ id: r.id }, ctx).url).toBe("https://example.org/x");
});

test("work from elsewhere lands on the one page set to take it", async () => {
  const { ctx } = fixture();
  const top = await intake({ text: "没设过" }, ctx);
  expect(get({ id: top.id }, ctx).parent).toBeUndefined();
  const works = collection(ctx, "works");
  const other = save({ title: "别的", input: { intake: true } }, ctx);
  expect(get({ id: works.id }, ctx).input?.intake).toBeUndefined();
  expect(get({ id: (await intake({ text: "写一篇" }, ctx)).id }, ctx).parent).toBe(other.id);
});

test("statuses come from the collection above, at any depth", async () => {
  const { ctx } = fixture();
  const works = collection(ctx, "works");
  const series = save({ title: "系列", parent: works.id }, ctx);
  const n = save({ title: "一", parent: series.id, folder: true }, ctx);
  expect(n.status).toBe("草稿");
  expect((await note_read({ id: n.id }, ctx)).statuses).toEqual(["草稿", "待发", "已发"]);
  expect(get({ id: works.id }, ctx).input?.statuses?.length).toBe(3);
});

test("conversation: goes on, follows a switch of agents seen or missed, marks what the person hasn't seen", async () => {
  const { ctx, sessions } = fixture();
  const box = save({ title: "盒", input: { agent: "codex" } }, ctx);
  const n = save({ title: "t", folder: true, parent: box.id }, ctx);
  const { session } = await chat({ id: n.id }, ctx);
  expect(sessions[0].agent).toBe("codex"); // the one its collection's pages go to
  expect((await chat({ id: n.id }, ctx)).session).toBe(session);
  onSession({ event: { data: { id: session, prev: "running", status: "idle" } } }, ctx);
  expect((runs(null, ctx) as any)[n.id].fresh).toBe(true);
  sessions.push({ id: "b", continues: session });
  onSession({ event: { data: { id: "b", status: "idle", continues: session } } }, ctx);
  expect((await chat({ id: n.id }, ctx)).session).toBe("b");
  sessions.push({ id: "c", continues: "b" });
  expect((await chat({ id: n.id }, ctx)).session).toBe("c");
});

test("hiding a page's files and showing them again finds the same folder", () => {
  const { ctx } = fixture({ "user/notes/n1.md": '---\ntitle: "老"\nfolder: "c3"\n---\n' });
  save({ id: "n1", title: "新" }, ctx);
  expect(save({ id: "n1", folder: false }, ctx).folder).toBeUndefined();
  expect(save({ id: "n1", folder: true }, ctx).folder).toBe("c3");
});

test("append adds under a heading without touching the rest", async () => {
  const { ctx } = fixture();
  const n = save({ title: "t", body: "正文\n\n## 发布记录\n\n- a\n\n## 别的\n\n尾\n" }, ctx);
  await note_write({ id: n.id, append: "- b", section: "发布记录" }, ctx);
  expect(get({ id: n.id }, ctx).body).toBe("正文\n\n## 发布记录\n\n- a\n- b\n\n## 别的\n\n尾\n");
  await note_write({ id: n.id, append: "新", section: "没有的" }, ctx);
  expect(get({ id: n.id }, ctx).body).toEndWith("尾\n\n## 没有的\n\n新\n");
});

test("agents are told the must-read pages and the collections, by what is set", () => {
  const { ctx } = fixture();
  save({ title: "随便叫什么", read: true }, ctx);
  save({ title: "普通页" }, ctx);
  collection(ctx, "favorites");
  const said = instructions(null, ctx);
  expect(said).toContain("随便叫什么");
  expect(said).toContain("收藏");
  expect(said).not.toContain("普通页");
});

const old = () =>
  fixture({
    "user/data/contents.json": JSON.stringify({ next: 4, items: [
      { id: "c1", title: "发过的", status: "published", session: "s", sessions: ["r", "s"], posts: [{ id: "p", platform: "B站", url: "https://b/1", title: "标[题]", note: "两\n行", at: 1796902968852 }] },
      { id: "c3", title: "没有页的", status: "ready" },
    ] }),
    "user/data/favorites.json": JSON.stringify({ next: 2, items: [{ id: "f1", title: "藏", url: "https://f/1", text: "x", status: "done", summary: "s" }] }),
    "user/notes/n2.md": '---\ntitle: "作品"\n---\n',
    "user/notes/n3.md": '---\ntitle: "发过的"\nparent: "n2"\ncontent: "c1"\n---\n写在页上的\n',
    "user/notes/favorites.md": '---\ntitle: "我改过名"\n---\n',
    "user/notes/f1.md": '---\ntitle: "藏"\nparent: "favorites"\nfavorite: "f1"\ndescription: "页上的"\n---\n',
    "user/notes/profile.md": '---\ntitle: "我的定位"\nkind: "profile"\n---\n我是\n',
    "user/notes/n4.md": '---\ntitle: "写法"\ntype: "写法"\n---\n',
    "user/notes/n5.md": '---\ntitle: "X"\ntype: "写法"\nparent: "n4"\n---\n',
  });

test("what was kept before is taken over once, with nothing lost", () => {
  const { ctx, files } = old();
  const by = Object.fromEntries(list(null, ctx).map((n) => [n.id, n]));
  expect(Object.keys(by).length).toBe(8);
  expect([by.n3.folder, by.n3.status]).toEqual(["c1", "已发"]);
  expect(get({ id: "n3" }, ctx).body).toMatch(/^写在页上的\n\n## 发布记录\n\n- 2026-12-\d\d \d\d:\d\d · B站 · \[标\\\[题\\\]\]\(https:\/\/b\/1\) · 两 行\n$/);
  expect([by.c3.parent, by.c3.status, by.c3.folder]).toEqual(["n2", "待发", "c3"]);
  expect([by.f1.status, by.f1.url, by.f1.description]).toEqual(["已拆解", "https://f/1", "页上的"]);
  expect(by.favorites.title).toBe("我改过名");
  expect([!!by.n2.input?.intake, !!by.favorites.input, by.profile.read, by.n4.read, by.n5.read]).toEqual([true, true, true, true, undefined]);
  expect((runs(null, ctx) as any).n3.session).toBe("s");
  const before = new Map(files);
  list(null, ctx);
  expect(files).toEqual(before);
  expect(files.get("user/backup/notes-2026-12-17/n3.md")).toContain('content: "c1"');
  expect(search({ under: "n2", status: "待发" }, ctx).map((n) => n.id)).toEqual(["c3"]);
});

test("two calls taking over at once write the same", () => {
  const a = old();
  list(null, a.ctx);
  const pages = () => [...a.files].filter(([p]) => !p.startsWith("user/backup/"));
  const once = pages();
  const f = JSON.parse(a.files.get("user/data/pages.json")!);
  a.files.set("user/data/pages.json", JSON.stringify({ ...f, migrated: undefined }, null, 2));
  list(null, a.ctx);
  expect(pages()).toEqual(once);
});

test("any page has a conversation, its files kept for it without the page showing them", async () => {
  const { ctx, sessions, closed, dirs } = fixture();
  const n = save({ title: "随手记" }, ctx);
  const { session } = await chat({ id: n.id }, ctx);
  expect((await chat({ id: n.id }, ctx)).session).toBe(session); // goes on, no second one
  expect(sessions.length).toBe(1);
  expect(get({ id: n.id }, ctx).folder).toBeUndefined();
  (ctx as any).caller.session = session;
  expect(instructions(null as never, ctx)).toContain(`「随手记」（${n.id}）`);
  const read = await note_read({}, ctx);
  expect(read.folder).toBe(sessions[0].artifactsDir);
  expect(dirs.has(read.folder!)).toBe(true);
  await remove({ id: n.id }, ctx);
  expect(closed).toEqual([session]);
  expect(runs(null, ctx)).toEqual({});
});

test("who wrote a page isn't kept: an old file's `by` goes with its next save", () => {
  const { ctx, files } = fixture({ "user/notes/n1.md": '---\ntitle: "旧页"\nby: "ai"\ncreated: 1\nupdated: 1\n---\n正文' });
  expect("by" in get({ id: "n1" }, ctx)).toBe(false);
  save({ id: "n1", title: "新名" }, ctx);
  expect(files.get("user/notes/n1.md")).not.toContain("by:");
  expect(files.get("user/notes/n1.md")).toContain("正文");
});
