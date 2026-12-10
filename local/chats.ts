// The panel's conversations: plain agents, as in Code (the person, 2026-12-10: "一个单薄的 agent 对话就行了"), listed under
// the contents (ui components/Side.tsx). Each works in 内容/, where every content's folder is, so one conversation can
// write a new content, change one, or several at once; which one the person means comes with what they say (the page's
// screen context: the content open beside it). The content tools and the content-studio skill come with every
// conversation of this panel.

import { contentsRoot } from "./_store";

async function ensureRoot(ctx: Ctx) {
  const dir = contentsRoot(ctx);
  const r = await ctx.exec("mkdir", ["-p", dir]);
  if (r.code !== 0) throw new Error(`建不了 ${dir}：${r.stderr.trim()}`);
  return dir;
}

/** Where new conversations start: { path } of 内容/ (made if missing). */
export async function root(_: unknown, ctx: Ctx) {
  return { path: await ensureRoot(ctx) };
}

/**
 * A new conversation, from Code's new-conversation page or ⌘T while the panel shows (core useCodeStart): in the folder
 * picked there (内容/ by default), with the agent and mode picked; a fork or "carry on in a new one" with continueFrom.
 * → { session }
 */
export async function start(
  input: { cwd?: string; agent?: string; mode?: string; continueFrom?: string; fork?: boolean; forkText?: boolean; forkBefore?: string },
  ctx: Ctx,
) {
  const cwd = input?.cwd?.trim() || (await ensureRoot(ctx));
  const s = await ctx.sessions.start({
    cwd,
    workspace: "none",
    ...(input?.agent ? { agent: input.agent } : {}),
    ...(input?.mode ? { mode: input.mode } : {}),
    ...(input?.continueFrom
      ? {
          continueFrom: input.continueFrom,
          ...(input.fork ? { fork: true, forkText: !!input.forkText, ...(input.forkBefore ? { forkBefore: input.forkBefore } : {}) } : {}),
        }
      : { prepareInBackground: true }),
  });
  return { session: s.id };
}
