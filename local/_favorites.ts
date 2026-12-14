// The favourites (收藏夹): good work the user came across (a video, an article, a post), kept and taken apart by AI
// to learn from. One JSON file in user/data/ (this person's), a folder per favourite by its number
// (~/Gerdr/<project>/收藏/f3/), like a content's. A helper file (leading _): nothing here is callable from a page.

export type FavStatus = "analyzing" | "done" | "failed";
export const FAV_STATUSES: FavStatus[] = ["analyzing", "done", "failed"];

/** Who handed it over: another panel (the secretary), a conversation, a task. */
export type FavFrom = { panel?: string; session?: string; task?: string; label?: string };

export type Favorite = {
  id: string;
  title: string;
  url?: string;
  /** What the user said, as they said it. */
  text: string;
  status: FavStatus;
  /** One or two lines: what it is and why it's good (written by its conversation). */
  summary?: string;
  tags?: string[];
  session?: string;
  sessions?: string[];
  /** Its conversation finished a turn the user hasn't looked at yet. */
  fresh?: boolean;
  from?: FavFrom;
  createdAt: number;
  updatedAt: number;
};

const FILE = "user/data/favorites.json";

type FavFile = { next: number; items: Favorite[] };

export function loadFavorites(ctx: Ctx): FavFile {
  if (!ctx.fs.stat(FILE)) return { next: 1, items: [] };
  try {
    return JSON.parse(ctx.fs.read(FILE)) as FavFile;
  } catch (e: any) {
    throw new Error(`${FILE} 读不出来（${e?.message ?? e}），请检查这个文件`);
  }
}

/** Reads, changes and writes the favourites; returns what `fn` returned. */
export function updateFavorites<T>(ctx: Ctx, fn: (f: FavFile) => T): T {
  const f = loadFavorites(ctx);
  const out = fn(f);
  ctx.fs.write(FILE, JSON.stringify(f, null, 2));
  return out;
}

export function findFav(f: FavFile, id: string): Favorite {
  const x = f.items.find((i) => i.id === id);
  if (!x) throw new Error(`收藏夹里没有：${id}`);
  return x;
}

/** The favourite a conversation works on. */
export function favoriteOfSession(ctx: Ctx, session: string): Favorite | undefined {
  if (!session) return undefined;
  const items = loadFavorites(ctx).items;
  // By its tag too: its agent may start (and ask for instructions) before the page has stored the session's id
  const tag = ctx.sessions.get(session)?.tags?.favorite;
  return items.find((x) => x.session === session || x.sessions?.includes(session) || (tag && x.id === tag));
}

/** Its folder, ~/Gerdr/<project>/收藏/f3/: named by its number, never its title (its conversation works in it). */
export function favFolderOf(ctx: Ctx, x: Favorite) {
  return ctx.artifacts.folder({ key: x.id, name: x.id, under: "收藏" });
}

/** Its folder to the Trash, its conversations closed, its entry gone (its page is notes.remove's). Nothing when it's gone already. */
export async function dropFavorite(ctx: Ctx, id: string) {
  const x = loadFavorites(ctx).items.find((y) => y.id === id);
  if (!x) return;
  const f = favFolderOf(ctx, x);
  if (f.exists) {
    const r = await ctx.exec("osascript", ["-e", `tell application "Finder" to delete (POSIX file ${JSON.stringify(f.path)} as alias)`]);
    if (r.code !== 0) throw new Error(`没能把文件夹移到废纸篓：${r.stderr.trim()}。请在 Finder 里删掉 ${f.path} 再试`);
  }
  for (const s of x.sessions ?? []) await ctx.sessions.close(s).catch(() => {});
  updateFavorites(ctx, (f) => (f.items = f.items.filter((y) => y.id !== x.id)));
}
