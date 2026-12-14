// 写法: the user's writing preferences, as prose agents read — one general file (写作偏好.md) and one per platform
// (platforms/<平台>.md). The panel ships defaults in skills/content-studio/; the user's edits and added platforms go to
// their own copy, which is user/skills/content-studio/ (Gerdr gives sessions the merged skill: a user file replaces the
// shared one of the same path), or, when user/settings.json says `{ "writing": { "dir": "<folder>" } }`, that folder:
// the person keeps their writing somewhere every conversation reads (an Agent Plugin's skill folder), not only this
// panel's. Nothing here interprets the text.

const SKILL = "skills/content-studio";
const GENERAL = "写作偏好";
const NAME = /^[\w一-鿿 .+-]{1,30}$/;

const rel = (name: string) => (name === GENERAL ? `${GENERAL}.md` : `platforms/${name}.md`);
const shared = (name: string) => `${SKILL}/${rel(name)}`;

function check(name: string) {
  if (!NAME.test(name ?? "") || name.includes("..")) throw new Error("名字只能有中英文、数字、空格和 - + . _，30 字以内");
}

const base = (p: string) => p.split("/").pop()!.replace(/\.md$/, "");
const platformsIn = (ctx: Ctx, dir: string) =>
  ctx.fs
    .list(dir)
    .filter((f) => !f.dir && f.path.endsWith(".md"))
    .map((f) => base(f.path));

/** The user's copies: read / write / trash by relative path (写作偏好.md, platforms/X.md), and their platforms. */
type Mine = {
  read(r: string): Promise<{ text: string; etag: string } | null>;
  write(r: string, text: string): Promise<{ etag: string }>;
  trash(r: string): Promise<void>;
  platforms(): Promise<string[]>;
};

/** user/settings.json writing.dir, with ~ expanded; "" when unset. */
function outsideDir(ctx: Ctx): string {
  if (!ctx.fs.stat("user/settings.json")) return "";
  try {
    const d = String(JSON.parse(ctx.fs.read("user/settings.json"))?.writing?.dir ?? "").trim();
    const home = ctx.fs.root.match(/^\/(Users|home)\/[^/]+/)?.[0] ?? "";
    return d.startsWith("~/") && home ? home + d.slice(1) : d;
  } catch {
    return "";
  }
}

/** A text's etag where the file isn't the panel's own (ctx.fs has none there): a hash of its text. */
function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `h${(h >>> 0).toString(16)}-${text.length}`;
}

function inPanel(ctx: Ctx): Mine {
  const p = (r: string) => `user/${SKILL}/${r}`;
  return {
    async read(r) {
      const st = ctx.fs.stat(p(r));
      return st ? { text: ctx.fs.read(p(r)), etag: st.etag } : null;
    },
    async write(r, text) {
      return ctx.fs.write(p(r), text);
    },
    async trash(r) {
      if (ctx.fs.stat(p(r))) ctx.fs.trash(p(r));
    },
    async platforms() {
      return platformsIn(ctx, `user/${SKILL}/platforms`);
    },
  };
}

// ctx.fs only reaches the panel's own directory: a folder elsewhere goes through the shell, as writeOutside does
function inFolder(ctx: Ctx, dir: string): Mine {
  const sh = (script: string, args: string[], input?: string) => ctx.exec("sh", ["-c", script, "_", dir, ...args], input === undefined ? {} : { input });
  return {
    async read(r) {
      const x = await sh('test -f "$1/$2" || exit 3; cat "$1/$2"', [r]);
      if (x.code === 3) return null;
      if (x.code !== 0) throw new Error(`读不了 ${dir}/${r}：${x.stderr.trim()}`);
      return { text: x.stdout, etag: hash(x.stdout) };
    },
    async write(r, text) {
      const x = await sh('mkdir -p "$(dirname "$1/$2")" && cat > "$1/$2"', [r], text);
      if (x.code !== 0) throw new Error(`写不进 ${dir}/${r}：${x.stderr.trim()}`);
      return { etag: hash(text) };
    },
    async trash(r) {
      const x = await sh('test -f "$1/$2" || exit 0; osascript -e "tell application \\"Finder\\" to delete (POSIX file \\"$1/$2\\" as alias)" >/dev/null', [r]);
      if (x.code !== 0) throw new Error(`没能把 ${dir}/${r} 移到废纸篓：${x.stderr.trim()}`);
    },
    async platforms() {
      const x = await sh('ls "$1/platforms" 2>/dev/null; true', []);
      return x.stdout
        .split("\n")
        .filter((f) => f.endsWith(".md"))
        .map(base);
    },
  };
}

const mineOf = (ctx: Ctx): Mine => {
  const dir = outsideDir(ctx);
  return dir ? inFolder(ctx, dir) : inPanel(ctx);
};

/**
 * The general preferences first, then every platform (the panel's and the user's own), each with `changed` (the user
 * edited the panel's default: reset brings it back) and `own` (only the user has it: it can be deleted).
 */
export async function list(_: unknown, ctx: Ctx) {
  const mine = mineOf(ctx);
  const own = new Set(await mine.platforms());
  if (await mine.read(rel(GENERAL))) own.add(GENERAL);
  const names = [...new Set([...platformsIn(ctx, `${SKILL}/platforms`), ...own])].filter((n) => n !== GENERAL).sort((a, b) => a.localeCompare(b, "zh"));
  return [GENERAL, ...names].map((name) => {
    const s = !!ctx.fs.stat(shared(name));
    const m = own.has(name);
    return { name, general: name === GENERAL, changed: s && m, own: m && !s };
  });
}

/** { name } → its text as the agents read it (the user's copy, else the default) and the etag to save against. */
export async function read(input: { name: string }, ctx: Ctx) {
  check(input.name);
  const m = await mineOf(ctx).read(rel(input.name));
  if (m) return { name: input.name, text: m.text, etag: m.etag, changed: !!ctx.fs.stat(shared(input.name)) };
  const st = ctx.fs.stat(shared(input.name));
  if (!st) throw new Error(`没有「${input.name}」的写法`);
  return { name: input.name, text: ctx.fs.read(shared(input.name)), etag: st.etag, changed: false };
}

/** { name, text, etag? } → saved into the user's copy (the default stays as shipped; a new name is a new platform). A stale etag is refused. */
export async function save(input: { name: string; text: string; etag?: string }, ctx: Ctx) {
  check(input.name);
  if (!input.text?.trim()) throw new Error("写法不能是空的；不要这个平台就删掉它");
  const mine = mineOf(ctx);
  const now = (await mine.read(rel(input.name))) ?? ctx.fs.stat(shared(input.name)); // none: a new platform
  if (now && input.etag && input.etag !== now.etag) throw new Error("这份写法在别处被改过了（可能是 AI 刚记了偏好）：重新打开再改");
  return mine.write(rel(input.name), input.text);
}

/** Back to the panel's default: { name } — the user's copy goes to the Trash. */
export async function reset(input: { name: string }, ctx: Ctx) {
  check(input.name);
  if (!ctx.fs.stat(shared(input.name))) throw new Error("这是你自己加的平台，没有默认的可以恢复");
  await mineOf(ctx).trash(rel(input.name));
  return read(input, ctx);
}

/** A platform of the user's own: { name } → platforms/<name>.md with a starting outline. */
export async function add(input: { name: string }, ctx: Ctx) {
  const name = (input.name ?? "").trim();
  check(name);
  const mine = mineOf(ctx);
  if (name === GENERAL || (await mine.read(rel(name))) || ctx.fs.stat(shared(name))) throw new Error(`已经有「${name}」了`);
  await mine.write(rel(name), `# ${name}\n\n## 格式\n\n- （标题、正文、话题的长度，图片 / 视频的尺寸）\n\n## 写法\n\n- \n\n## 我的偏好\n\n- \n`);
  return read({ name }, ctx);
}

/** Deletes a platform the user added: { name } (the panel's own can only be reset). */
export async function remove(input: { name: string }, ctx: Ctx) {
  check(input.name);
  if (ctx.fs.stat(shared(input.name))) throw new Error("这是面板自带的平台，只能恢复默认，不能删");
  await mineOf(ctx).trash(rel(input.name));
}
