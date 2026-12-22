// The box on a page that has one (its settings' 输入框): what is put in it becomes a page under that page, handed to AI
// with the request the settings say. On the page itself, and in the list's 快速添加 for any of them.

import { useState } from "react";
import { Sparkles } from "lucide-react";
import clsx from "clsx";
import { toast } from "@gerdr/core";
import { AutoTextarea } from "../AutoTextarea";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { run } from "../../lib/gerdr";
import { canHostCode } from "../../lib/code";
import { useShowChat } from "./Work";
import { useOpenPanelPage } from "../../lib/place";
import { notePath, untitled, type NoteMeta } from "../../lib/notes";

export function Box({ n, onDone, autoFocus, rows = 1 }: { n: NoteMeta; onDone?: () => void; autoFocus?: boolean; rows?: number }) {
  const open = useOpenPanelPage();
  const showChat = useShowChat();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"ai" | "self">();
  const asks = !!n.input?.ask?.trim();
  const submit = async (ai: boolean) => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(ai ? "ai" : "self");
    try {
      const r = await run<{ id: string; session?: string; error?: string }>("work.submit", { page: n.id, text: t, ai });
      setText("");
      onDone?.();
      if (r.error) toast.error(r.error);
      open(notePath(r.id));
      if (r.session && canHostCode) showChat(r.session);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(undefined);
    }
  };
  return (
    // Narrow (a phone, a thin pane): the field has the whole width and a few lines to start with, the buttons go under it
    <div className="@container/box mb-5">
      <div className="flex flex-col gap-2 @lg/box:flex-row @lg/box:items-end">
        <AutoTextarea
          autoFocus={autoFocus}
          rows={rows}
          className={clsx(
            "max-h-[40vh] min-h-24 w-full min-w-0 rounded-md border bg-background px-3 py-2 text-[16px] leading-6 outline-none placeholder:text-muted-foreground/70 focus:border-ring @lg/box:max-h-60 @lg/box:flex-1 @lg/box:px-2 @lg/box:py-1.5 @lg/box:text-[13px] @lg/box:leading-5",
            rows > 1 ? "@lg/box:min-h-20" : "@lg/box:min-h-[34px]",
          )}
          placeholder={n.input?.placeholder || "写一句，或者贴一个链接"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit(asks);
            }
          }}
        />
        <div className="flex shrink-0 justify-end gap-2">
          {asks && (
            <Button variant="ghost" className="max-md:h-10" disabled={!text.trim() || !!busy} onClick={() => submit(false)} title="只建一页，先不交给 AI">
              只建页
            </Button>
          )}
          <Button className="max-md:h-10" disabled={!text.trim() || !!busy} onClick={() => submit(asks)}>
            {asks && <Sparkles className="size-3.5" />}
            {busy ? "提交中…" : n.input?.button || "添加"}
          </Button>
        </div>
      </div>
    </div>
  );
}

const LAST = "content.notes.box";

/** 快速添加: the boxes of every page that has one, the last used first. */
export function QuickAdd({ pages, onClose }: { pages: NoteMeta[]; onClose: () => void }) {
  const [id, setId] = useState(() => localStorage.getItem(LAST) ?? "");
  const n = pages.find((p) => p.id === id) ?? pages[0];
  if (!n) return null;
  return (
    <Dialog title="快速添加" onClose={onClose} wide>
      {pages.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-1">
          {pages.map((p) => (
            <button
              key={p.id}
              onClick={() => (localStorage.setItem(LAST, p.id), setId(p.id))}
              className={clsx("rounded-md px-2.5 py-1 text-[13px]", p.id === n.id ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent/60")}
            >
              {p.icon && <span className="mr-1">{p.icon}</span>}
              {untitled(p)}
            </button>
          ))}
        </div>
      )}
      <Box key={n.id} n={n} autoFocus rows={3} onDone={onClose} />
    </Dialog>
  );
}
