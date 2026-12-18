// What happens to pages by itself: which conversations work on one, whether AI finished unseen, its folder's key. In
// user/data/pages.json, apart from the page's file (see _pages.ts). A helper file: nothing here is callable from a page.

export type Run = {
  /** Its folder's key, kept when 文件和对话 is turned off so turning it on finds the same files. */
  folder?: string;
  /** The conversation working on it now, and every one that did. */
  session?: string;
  sessions?: string[];
  /** Its conversation finished a turn the person hasn't looked at (cleared when the page is opened). */
  fresh?: boolean;
};
/** `next`: the next page number. `migrated`: what was kept before pages were the only records has been taken over (_migrate.ts). */
export type RunsFile = { next: number; items: Record<string, Run>; migrated?: boolean };

export const RUNS = "user/data/pages.json";

export function loadRuns(ctx: Ctx): RunsFile {
  if (!ctx.fs.stat(RUNS)) return { next: 1, items: {} };
  try {
    return JSON.parse(ctx.fs.read(RUNS)) as RunsFile;
  } catch (e: any) {
    throw new Error(`${RUNS} 读不出来（${e?.message ?? e}），请检查这个文件`);
  }
}

/** Reads, changes and writes; returns what `fn` returned. */
export function updateRuns<T>(ctx: Ctx, fn: (f: RunsFile) => T): T {
  const f = loadRuns(ctx);
  const out = fn(f);
  ctx.fs.write(RUNS, JSON.stringify(f, null, 2));
  return out;
}

export function changeRun(ctx: Ctx, id: string, fn: (r: Run) => void) {
  return updateRuns(ctx, (f) => {
    const r = (f.items[id] ??= {});
    fn(r);
    return r;
  });
}

/** `session` is the page's conversation from now on. */
export const linkSession = (ctx: Ctx, id: string, session: string) =>
  changeRun(ctx, id, (r) => {
    r.session = session;
    r.sessions = [...new Set([...(r.sessions ?? []), session])];
  });

/** The key of a page's folder: the one it had, else its own number. */
export const keyOf = (ctx: Ctx, id: string) => loadRuns(ctx).items[id]?.folder ?? id;

/**
 * The folder `key`, ~/Gerdr/<project>/<install>/<key>/. Named by number, never by title: conversations work in it, and
 * a folder renamed with the title moved the ground under them (the person, 2026-12-09). Found by its key wherever it is
 * (ctx.artifacts), so ones made elsewhere or moved in Finder keep working; the path is asked each time, never stored.
 * Keys are the project's, not the panel's: a second install's are prefixed with its name, or its n1 was the first's.
 */
export const folderOf = (ctx: Ctx, key: string) => {
  const name = install(ctx);
  return ctx.artifacts.folder({ key: name === MAIN ? key : `${name}:${key}`, name: key, under: rootName(ctx) });
};

/** The folder `key`, made if missing. Returns its path. */
export async function ensureFolder(ctx: Ctx, key: string): Promise<string> {
  const f = folderOf(ctx, key);
  if (f.exists) return f.path;
  await mkdir(ctx, f.path);
  return folderOf(ctx, key).path; // asked again: gives the folder its identity now that it exists
}

/** Where the panel's conversations work, ~/Gerdr/<project>/<install>: every page's folder is in reach from there. */
export async function ensureRoot(ctx: Ctx): Promise<string> {
  const dir = root(ctx);
  await mkdir(ctx, dir);
  return dir;
}
export function root(ctx: Ctx): string {
  return `${projectDir(ctx)}/${rootName(ctx)}`;
}

/**
 * The root's name: the install's, so two installs in one project don't share it (the person, 2026-12-18), and English
 * like Gerdr's own folders (~/Gerdr/<project>/tasks), as a path agents and terminals type (「不要用"内容"作为默认的文件
 * 夹，起码得是英文」). The main install's 内容 made before stays where it is: its conversations work there, and moving
 * it would cut them off.
 */
function rootName(ctx: Ctx): string {
  const name = install(ctx);
  return name === MAIN && ctx.dirs.stat(`${projectDir(ctx)}/内容`)?.dir ? "内容" : name;
}

/** The install whose folders came before names were per install: the one the catalog gives (panels/content). */
const MAIN = "content";

/** This install's name: its directory's ("content" from the catalog, "gerdr-panel-content" from git). */
const install = (ctx: Ctx) => ctx.fs.root.replace(/\/+$/, "").split("/").pop() || MAIN;

/** The project's own directory, by the place a folder in it would get ("资料库" is an old one some people have). */
function projectDir(ctx: Ctx): string {
  const at = ctx.artifacts.folder({ key: "library", name: "资料库" }).path;
  return at.slice(0, at.lastIndexOf("/"));
}

async function mkdir(ctx: Ctx, dir: string) {
  const r = await ctx.exec("mkdir", ["-p", dir]);
  if (r.code !== 0) throw new Error(`建不了 ${dir}：${r.stderr.trim()}`);
}

/** A removed page's folder to the Trash, its conversations closed, its record gone. `key`: none when it never had one. */
export async function dropFolder(ctx: Ctx, id: string, key?: string) {
  const run = loadRuns(ctx).items[id];
  const k = key ?? run?.folder;
  const f = k ? folderOf(ctx, k) : undefined;
  if (f?.exists) {
    const r = await ctx.exec("osascript", ["-e", `tell application "Finder" to delete (POSIX file ${JSON.stringify(f.path)} as alias)`]);
    if (r.code !== 0) throw new Error(`没能把文件夹移到废纸篓：${r.stderr.trim()}。请在 Finder 里删掉 ${f.path} 再试`);
  }
  // Only conversations that were this page's alone: one that made several pages goes on with the others
  const others = new Set(Object.entries(loadRuns(ctx).items).flatMap(([i, r]) => (i === id ? [] : (r.sessions ?? []))));
  for (const s of run?.sessions ?? []) if (!others.has(s)) await ctx.sessions.close(s).catch(() => {});
  if (run) updateRuns(ctx, (f) => delete f.items[id]);
}
