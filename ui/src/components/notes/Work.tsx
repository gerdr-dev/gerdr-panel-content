// A page that is a content (a piece of work: front matter `content: "c3"`): what the content page (/c/<id>) used to show,
// drawn into the page. Under its properties a row with its status, 交给 AI, its conversation and its folder; under the
// text its files (稿子.md, copy, images, videos: Gerdr's ArtifactsFolder) and publish records. Its name is the page's
// title, saved to the content too (notes.save).

import { useEffect, useRef, useState } from "react";
import { FolderOpen, MessageSquare, Sparkles } from "lucide-react";
import clsx from "clsx";
import { ArtifactsFolder, toast, useScreenContext, useSession } from "@gerdr/core";
import { Button } from "../Button";
import { Handoff } from "../Handoff";
import { Posts } from "../Posts";
import { openChat, run } from "../../lib/gerdr";
import { STATUS_LABEL, STATUS_TONE, useRun, type Content, type Status } from "../../lib/data";
import { canHostCode, showInCodeView } from "../../lib/code";
import { useWide } from "../../lib/place";

/** A content's conversation: beside the page as a pane of the panel's Code; on an older Gerdr, the agent column. */
const show = (s: string) => (canHostCode ? showInCodeView(s, { beside: true }) : openChat(s));

export function useWork(id?: string) {
  const { data } = useRun<Content>("contents.get", { id: id ?? "" });
  return id && data?.id === id ? data : undefined;
}

/** The row under the page's properties. Also what follows the page being open: screen context, "AI 做完了" seen. */
export function WorkBar({ c }: { c: Content }) {
  const [handoff, setHandoff] = useState(false);
  const session = useSession(c.session);
  const wide = useWide();
  const busy = session?.status === "running" || session?.status === "waiting";
  useScreenContext({ title: `「${c.title}」`, text: [`内容 ${c.id}「${c.title}」，状态 ${STATUS_LABEL[c.status]}`, `文件夹：${c.folder}`].join("\n") });
  useEffect(() => {
    if (c.fresh) void run("contents.seen", { id: c.id });
  }, [c.id, c.fresh]);
  const talk = () =>
    run<{ session: string }>("contents.chat", { id: c.id }).then(
      (r) => show(r.session),
      (e) => toast.error(e.message),
    );
  // An older Gerdr's agent column follows the open content; with conversations as panes nothing opens by itself
  const shown = useRef("");
  useEffect(() => {
    if (canHostCode || !wide || shown.current === c.id) return;
    shown.current = c.id;
    void talk();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide, c.id]);
  const setStatus = (status: Status) => run("contents.edit", { id: c.id, status }).catch((e) => toast.error(e.message));
  return (
    <div className="mt-3 mb-5 flex flex-wrap items-center gap-2">
      <div className="flex shrink-0 gap-0.5 rounded-lg bg-muted p-0.5">
        {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={clsx(
              "rounded-md px-2 py-0.5 text-[12px]",
              c.status === s ? clsx("bg-background font-medium shadow-sm", STATUS_TONE[s]) : "text-muted-foreground hover:text-foreground",
            )}
          >
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      <Button onClick={() => setHandoff(true)}>
        <Sparkles className="size-3.5" />
        交给 AI
      </Button>
      <Button variant="ghost" onClick={talk} title="这篇的对话">
        <MessageSquare className={clsx("size-3.5", busy && "animate-pulse text-brand")} />
        对话
      </Button>
      <Button variant="ghost" onClick={() => run("contents.reveal", { id: c.id }).catch((e) => toast.error(e.message))} title="在 Finder 中显示">
        <FolderOpen className="size-3.5" />
        文件夹
      </Button>
      <span className="ml-auto text-[12px] text-muted-foreground tabular-nums">{c.id}</span>
      {handoff && <Handoff content={c} onClose={() => setHandoff(false)} onSent={show} />}
    </div>
  );
}

/** Under the text: the content's folder and its publish records. */
export function WorkFiles({ c }: { c: Content }) {
  const [tab, setTab] = useState<"files" | "posts">("files");
  const tabs: ["files" | "posts", string][] = [
    ["files", "文件"],
    ["posts", `发布记录${c.posts?.length ? ` ${c.posts.length}` : ""}`],
  ];
  return (
    <div className="mt-6 border-t pt-2">
      <div className="mb-2 flex items-center gap-3 text-[13px]">
        {tabs.map(([t, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={clsx("-mb-px border-b-2 py-1.5", tab === t ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={clsx(tab === "files" && "h-[560px] overflow-hidden rounded-lg border")}>
        {tab === "files" ? <ArtifactsFolder dir={c.folder} /> : <Posts content={c} />}
      </div>
    </div>
  );
}
