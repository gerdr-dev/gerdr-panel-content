// A page that is a content (a piece of work: front matter `content: "c3"`): what the content page (/c/<id>) used to show,
// drawn into the page. Under its properties a row with its status, 交给 AI, its conversation and its folder; under the
// text its files (稿子.md, copy, images, videos: Gerdr's ArtifactsFolder) and publish records. Its name is the page's
// title, saved to the content too (notes.save).

import { useEffect, useRef, useState } from "react";
import { ExternalLink, FolderOpen, MessageSquare, Sparkles } from "lucide-react";
import clsx from "clsx";
import { ArtifactsFolder, toast, useScreenContext, useSession } from "@gerdr/core";
import { Button } from "../Button";
import { Handoff } from "../Handoff";
import { Posts } from "../Posts";
import { openChat, run } from "../../lib/gerdr";
import { FAV_LABEL, FAV_TONE, STATUS_LABEL, STATUS_TONE, useRun, type Content, type Favorite, type Status } from "../../lib/data";
import { canHostCode, showInCodeView } from "../../lib/code";
import { useOpenPanelPage, useWide } from "../../lib/place";
import { notePath } from "../../lib/notes";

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

// A page that is a favourite (front matter `favorite: "f3"`): good work kept and taken apart. Under its properties its
// status, 接着聊, the original and its folder; under the text the folder (原文.md, 拆解.md, the video and frames its
// conversation fetched). What the old /f/<id> page showed.

export function useFav(id?: string) {
  const { data } = useRun<Favorite & { page: string }>("favorites.get", { id: id ?? "" });
  return id && data?.id === id ? data : undefined;
}

export function FavBar({ x }: { x: Favorite }) {
  const session = useSession(x.session);
  useScreenContext({
    title: `收藏「${x.title}」`,
    text: [`收藏 ${x.id}「${x.title}」，${FAV_LABEL[x.status]}`, x.url && `链接：${x.url}`, `文件夹：${x.folder}`].filter(Boolean).join("\n"),
  });
  useEffect(() => {
    if (x.fresh) void run("favorites.seen", { id: x.id });
  }, [x.id, x.fresh]);
  const talk = () =>
    run<{ session: string }>("favorites.chat", { id: x.id }).then(
      (r) => show(r.session),
      (e) => toast.error(e.message),
    );
  return (
    <div className="mt-3 mb-5 flex flex-wrap items-center gap-2">
      <span className={clsx("rounded-md bg-muted px-2 py-0.5 text-[12px]", FAV_TONE[x.status], x.status === "analyzing" && "animate-pulse")}>{FAV_LABEL[x.status]}</span>
      <Button variant="ghost" onClick={talk} title="这条收藏的拆解对话">
        <MessageSquare className={clsx("size-3.5", session?.status === "running" && "animate-pulse text-brand")} />
        接着聊
      </Button>
      {x.url && (
        <Button variant="ghost" onClick={() => window.open(x.url, "_blank")} title={x.url}>
          <ExternalLink className="size-3.5" />
          原作
        </Button>
      )}
      <Button variant="ghost" onClick={() => run("favorites.reveal", { id: x.id }).catch((e) => toast.error(e.message))} title="在 Finder 中显示">
        <FolderOpen className="size-3.5" />
        文件夹
      </Button>
      <span className="ml-auto text-[12px] text-muted-foreground tabular-nums">{x.id}</span>
    </div>
  );
}

export function FavFiles({ x }: { x: Favorite }) {
  return (
    <div className="mt-6 border-t pt-3">
      <div className="mb-2 text-[13px] font-medium">文件</div>
      <div className="h-[560px] overflow-hidden rounded-lg border">
        <ArtifactsFolder dir={x.folder} />
      </div>
    </div>
  );
}

/**
 * 收藏一条: a link or a few words, filed as a page under 「收藏」 with a conversation taking it apart (favorites.analyze).
 * On the 收藏 page itself, and in a dialog from the 内容 header's bookmark. `onDone`: after it's filed (the dialog closes).
 */
export function FavAdd({ onDone, autoFocus }: { onDone?: () => void; autoFocus?: boolean }) {
  const open = useOpenPanelPage();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      const r = await run<{ page: string; session?: string }>("favorites.analyze", { text: t, from: { label: "内容面板" } });
      setText("");
      onDone?.();
      open(notePath(r.page));
      if (r.session && canHostCode) showInCodeView(r.session, { beside: true });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-5 flex items-end gap-2">
      <textarea
        autoFocus={autoFocus}
        className="min-h-[36px] min-w-0 flex-1 resize-none rounded-md border bg-background px-2 py-1.5 text-[13px] outline-none placeholder:text-muted-foreground/70 focus:border-ring"
        rows={text.includes("\n") ? 3 : 1}
        placeholder="贴一个好作品的链接或一段话：收成一页，AI 拆解它为什么好"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <Button disabled={!text.trim() || busy} onClick={submit}>
        <Sparkles className="size-3.5" />
        {busy ? "收藏中…" : "收藏并拆解"}
      </Button>
    </div>
  );
}
