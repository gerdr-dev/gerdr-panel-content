import { useState } from "react";
import { Sparkles } from "lucide-react";
import clsx from "clsx";
import { toast } from "@gerdr/core";
import { Button } from "../components/Button";
import { run } from "../lib/gerdr";
import { ago, FAV_LABEL, FAV_TONE, useRun, type Favorite } from "../lib/data";
import { useOpenPanelPage } from "../lib/place";
import { canHostCode, showInCodeView } from "../lib/code";

// 收藏夹: good work the user came across. The box on top keeps one and hands it to AI to take apart (favorites.intake,
// the same function the secretary and other panels reach through this panel's intake, intakes/collect.json); below,
// what's kept, newest first. A row opens its page (/f/<id>): its folder with 拆解.md, and its conversation.
export default function Favorites() {
  const open = useOpenPanelPage();
  const { data, error } = useRun<Favorite[]>("favorites.list");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      const r = await run<{ id: string; session?: string }>("favorites.intake", { text: t, from: { label: "收藏夹页面" } });
      setText("");
      open(`/f/${r.id}`);
      if (r.session && canHostCode) showInCodeView(r.session, { beside: true });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b px-4 py-3">
        <h1 className="text-[16px] font-semibold">收藏夹</h1>
        <p className="text-[12px] text-muted-foreground">
          看到好的视频、文章、帖子，贴进来：收进这里，AI 拆解它为什么好、哪些手法你能借鉴。写内容时 AI 也会来这里找参考。
        </p>
        <div className="mt-2 flex items-end gap-2">
          <textarea
            className="min-h-[38px] min-w-0 flex-1 resize-none rounded-md border bg-background px-2 py-1.5 text-[13px] outline-none placeholder:text-muted-foreground/70 focus:border-ring"
            rows={text.includes("\n") ? 3 : 1}
            placeholder="贴链接或一段话，收藏并分析"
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
            收藏并分析
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {error && <p className="px-2 py-2 text-[13px] text-bad">{error}</p>}
        {data && !data.length && <p className="px-2 py-3 text-[13px] text-muted-foreground">还没有收藏。贴一个链接进上面的框试试。</p>}
        {data?.map((x) => (
          <button key={x.id} onClick={() => open(`/f/${x.id}`)} className="flex w-full flex-col gap-0.5 rounded-md px-2 py-2 text-left hover:bg-accent/60">
            <div className="flex w-full items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{x.title}</span>
              {x.fresh && <span className="size-1.5 shrink-0 rounded-full bg-brand" title="AI 拆解完了" />}
              <span className={clsx("shrink-0 text-[11px]", FAV_TONE[x.status], x.status === "analyzing" && "animate-pulse")}>{FAV_LABEL[x.status]}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{ago(x.createdAt)}</span>
            </div>
            {x.summary && <span className="line-clamp-1 text-[12px] text-muted-foreground">{x.summary}</span>}
            {!!x.tags?.length && (
              <span className="flex flex-wrap gap-1">
                {x.tags.map((t) => (
                  <span key={t} className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">
                    {t}
                  </span>
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
