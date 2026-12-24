// What a page has beyond its text when its settings say so: its status, 交给 AI, its conversation and its folder under
// the properties; its files under the text. Which pages do is a setting (Settings.tsx), never what the page is called.

import { useEffect, useRef, useState } from "react";
import { FolderOpen, MessageSquare, Sparkles } from "lucide-react";
import clsx from "clsx";
import { ArtifactsFolder, toast, useScreenContext, useSession } from "@gerdr/core";
import { Button } from "../Button";
import { Handoff } from "../Handoff";
import { openChat, run } from "../../lib/gerdr";
import { useRun } from "../../lib/data";
import { canHostCode, showInCodeView } from "../../lib/code";
import { usePanelPane, useWide } from "../../lib/place";
import { statusTone, untitled, type NoteMeta } from "../../lib/notes";

export type Work = { id: string; folder: string; session?: string; fresh?: boolean };

/**
 * Shows a page's conversation beside the page asking, wherever that is drawn (`from`): our own Code or another panel's
 * screen. Without `from` Gerdr switched to our own screen and put it beside whatever page was open there (2026-12-22).
 * On an older Gerdr, the agent column.
 */
export function useShowChat() {
  const from = usePanelPane()?.id;
  return (s: string) => (canHostCode ? showInCodeView(s, { beside: true, from }) : openChat(s));
}

/** The folder and conversation of page `id`; undefined for a page without files. */
export function useWork(id?: string) {
  const { data } = useRun<Work>("work.get", { id: id ?? "" }, "user/data", !id);
  return id && data?.id === id ? data : undefined;
}

/** The page is open: what its conversation did since is seen. Every page, as any can have a conversation (PageMenu). */
export function useSeen(id: string) {
  const { data } = useRun<Record<string, { fresh?: boolean }>>("work.list");
  const fresh = !!data?.[id]?.fresh;
  useEffect(() => {
    if (fresh) void run("work.seen", { id });
  }, [id, fresh]);
}

/** Tells the conversation beside it which page is open. */
export function OnScreen({ n, work }: { n: NoteMeta; work?: Work }) {
  useScreenContext({
    title: `「${untitled(n)}」`,
    text: [`页面 ${n.id}「${untitled(n)}」${n.status ? `，状态 ${n.status}` : ""}`, work && `文件夹：${work.folder}`].filter(Boolean).join("\n"),
  });
  return null;
}

/** The row under the properties. `statuses`: what the page's collection offers. */
export function WorkBar({ n, work, statuses, onStatus }: { n: NoteMeta; work?: Work; statuses: string[]; onStatus: (s: string) => void }) {
  // One the collection no longer offers (renamed there) still shows, so it can be moved off it
  const all = n.status && !statuses.includes(n.status) ? [...statuses, n.status] : statuses;
  if (!work && !all.length) return null;
  return (
    <div className="mt-3 mb-5 flex flex-wrap items-center gap-2">
      {all.length > 0 && (
        <div className="flex shrink-0 gap-0.5 rounded-lg bg-muted p-0.5">
          {all.map((s) => (
            <button
              key={s}
              onClick={() => onStatus(s)}
              className={clsx(
                "rounded-md px-2 py-0.5 text-[12px]",
                n.status === s ? clsx("bg-background font-medium shadow-sm", statusTone(statuses, s)) : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      {work && <Actions work={work} />}
    </div>
  );
}

function Actions({ work }: { work: Work }) {
  const [handoff, setHandoff] = useState(false);
  const session = useSession(work.session);
  const wide = useWide();
  const showChat = useShowChat();
  const busy = session?.status === "running" || session?.status === "waiting";
  const talk = () =>
    run<{ session: string }>("work.chat", { id: work.id }).then(
      (r) => showChat(r.session),
      (e) => toast.error(e.message),
    );
  // An older Gerdr's agent column follows the open page; with conversations as panes nothing opens by itself
  const shown = useRef("");
  useEffect(() => {
    if (canHostCode || !wide || !work.session || shown.current === work.id) return;
    shown.current = work.id;
    void talk();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide, work.id]);
  return (
    <>
      <Button onClick={() => setHandoff(true)}>
        <Sparkles className="size-3.5" />
        交给 AI
      </Button>
      <Button variant="ghost" onClick={talk} title="这一页的对话">
        <MessageSquare className={clsx("size-3.5", busy && "animate-pulse text-brand")} />
        对话
      </Button>
      <Button variant="ghost" onClick={() => run("work.reveal", { id: work.id }).catch((e) => toast.error(e.message))} title="在 Finder 中显示">
        <FolderOpen className="size-3.5" />
        文件夹
      </Button>
      {handoff && <Handoff id={work.id} session={work.session} onClose={() => setHandoff(false)} onSent={showChat} />}
    </>
  );
}

/** Under the text: the page's folder. */
export function WorkFiles({ work }: { work: Work }) {
  return (
    <div className="mt-6 border-t pt-3">
      <div className="mb-2 text-[13px] font-medium">文件</div>
      <div className="h-[560px] overflow-hidden rounded-lg border">
        <ArtifactsFolder dir={work.folder} />
      </div>
    </div>
  );
}
