import { expect, test } from "bun:test";
import { favorite_add, favorite_update } from "../local/agent";
import { analyze, chat, get, onSession } from "../local/favorites";
import { get as note } from "../local/notes";

// Exercise the real favourites and page stores without creating files or agent sessions.
function fixture() {
  const files = new Map<string, string>();
  const ctx = {
    fs: {
      root: "/panel",
      list: (dir: string) => [...files.keys()].filter(path => path.startsWith(dir + "/")).map(path => ({ path })),
      stat: (path: string) => files.has(path) ? { mtime: 1 } : null,
      read: (path: string) => files.get(path),
      write: (path: string, text: string) => files.set(path, text),
    },
    caller: {},
    artifacts: { folder: ({ key }: { key: string }) => ({ path: "/收藏/" + key }) },
    exec: async (_: string, args: string[], { input }: { input: string }) => {
      files.set(args.slice(-2).join("/"), input);
      return { code: 0 };
    },
    sessions: { start: async () => ({ id: "test" }), get: () => ({ byPerson: false }) },
    badge: { add: () => {} },
  } as unknown as Ctx;
  const idle = () => onSession({ event: { data: { id: "test", prev: "running", status: "idle" } } }, ctx);
  return { ctx, files, idle };
}

test("a reference can be saved and found without an analysis", async () => {
  const { ctx, files } = fixture();
  const text = "留一下这段雨夜的画风 https://example.org/night";
  const { id, folder, page } = await favorite_add({ text }, ctx);
  favorite_update({ id, tags: ["雨夜"], summary: "00:42 路面的倒影" }, ctx);
  expect(get({ id }, ctx).status).toBe("saved");
  expect(note({ id: page }, ctx).tags).toEqual(["雨夜"]);
  expect(files.get(folder + "/原文.md")).toContain(text);
  expect(files.has(folder + "/拆解.md")).toBe(false);
});

for (const state of [undefined, "saved", "done", "failed"] as const) {
  test("idle preserves " + (state ?? "a bookmark without explicit writeback"), async () => {
    const { ctx, idle } = fixture();
    const { id } = await analyze({ text: "https://example.org/video" }, ctx);
    expect(get({ id }, ctx).status).toBe("analyzing");
    if (state) favorite_update({ id, status: state }, ctx);
    idle();
    expect(get({ id }, ctx).status).toBe(state ?? "saved");
  });
}

test("failed startup keeps the source and does not leave the page busy", async () => {
  const { ctx, files } = fixture();
  ctx.sessions.start = async () => { throw new Error("offline"); };
  await expect(analyze({ text: "https://example.org/night" }, ctx)).rejects.toThrow("offline");
  const item = get({ id: "f1" }, ctx);
  expect(item.status).toBe("failed");
  expect(files.get(item.folder + "/原文.md")).toContain("https://example.org/night");
});

test("a switch of agents moves the favourite's conversation to the new one", async () => {
  const { ctx } = fixture();
  const { id } = await analyze({ text: "https://example.org/switch" }, ctx);
  onSession({ event: { data: { id: "next", status: "idle", continues: "test" } } }, ctx);
  expect(get({ id }, ctx).session).toBe("next");
});

test("opening a favourite's chat follows a switch whose event never came", async () => {
  const { ctx } = fixture();
  const { id } = await analyze({ text: "https://example.org/missed" }, ctx);
  const sessions = [{ id: "test" }, { id: "b", continues: "test" }, { id: "c", continues: "b" }];
  Object.assign(ctx.sessions, { list: () => sessions, get: (sid: string) => sessions.find((s) => s.id === sid) });
  expect((await chat({ id }, ctx)).session).toBe("c");
  expect(get({ id }, ctx).session).toBe("c");
});
