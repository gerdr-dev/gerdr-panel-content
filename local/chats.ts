// The panel's conversations: plain agents, as in Code (the person, 2026-12-10: "一个单薄的 agent 对话就行了"), listed under
// the pages (ui components/Side.tsx). Each works in its folder (~/Gerdr/<project>/<install>), where the pages' folders are, so one conversation can make a
// new one, change one, or several at once; which one the person means comes with what they say (the page's screen
// context: the page open beside it). The page tools and the panel's skills come with every conversation of this panel.

import { ensureRoot } from "./_runs";

/** Where new conversations start: { path } of its folder, ~/Gerdr/<project>/<install> (made if missing). */
export async function root(_: unknown, ctx: Ctx) {
  return { path: await ensureRoot(ctx) };
}

/**
 * A new conversation, from Code's new-conversation page or ⌘T while the panel shows (core useCodeStart): in the folder
 * picked there (its folder by default), with the agent and mode picked; a fork or "carry on in a new one" with continueFrom.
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
