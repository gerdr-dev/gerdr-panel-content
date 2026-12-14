// The notes as a tree of pages, Notion's sidebar: fold / unfold, + to add a page under one, ⋯ for its menu, drag a
// page above / below another or onto it (into it). Which pages are unfolded is kept on this device.

import { useEffect, useMemo, useState } from "react";
import { ChevronRight, FileText, MoreHorizontal, Plus, Sparkles } from "lucide-react";
import { useSessions } from "@gerdr/core";
import { STATUS_LABEL, STATUS_TONE, useRun, type Content } from "../../lib/data";
import clsx from "clsx";
import { run } from "../../lib/gerdr";
import { notePath, untitled, useNotes, type Note, type NoteMeta } from "../../lib/notes";
import { useOpenPanelPage } from "../../lib/place";
import { useCodeRows } from "../../lib/code";
import { PageMenu } from "./PageMenu";

const KEY = "content.notes.open";
const loadOpen = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return new Set();
  }
};

type Drop = { id: string; where: "before" | "after" | "inside" };

export function NoteTree({ className, flush }: { className?: string; flush?: boolean }) {
  const { kids, byId, loaded, list } = useNotes();
  const open = useOpenPanelPage();
  const [unfolded, setUnfolded] = useState(loadOpen);
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const front = useCodeRows().find((r) => r.kind === "page" && r.current)?.page?.path;
  const current = front?.startsWith("/n/") ? decodeURIComponent(front.slice(3)) : null;
  // A page that is a content shows its status, AI at work on it, or that AI finished
  const { data: contents } = useRun<Content[]>("contents.list");
  const works = useMemo(() => new Map((contents ?? []).map((c) => [c.id, c])), [contents]);
  const busy = useSessions((s) => !!s.tags?.content && (s.status === "running" || s.status === "waiting")) as { tags?: Record<string, string> }[];
  const working = useMemo(() => new Set(busy.map((s) => s.tags!.content)), [busy]);

  // The open page's parents unfold, so it can be seen in the tree
  useEffect(() => {
    if (!current) return;
    const add: string[] = [];
    let p = byId.get(current)?.parent;
    for (let i = 0; p && i < 30; i++) {
      if (!unfolded.has(p)) add.push(p);
      p = byId.get(p)?.parent;
    }
    if (add.length) toggle(add, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, byId]);

  function toggle(ids: string[], on?: boolean) {
    setUnfolded((s) => {
      const n = new Set(s);
      for (const id of ids) (on ?? !n.has(id)) ? n.add(id) : n.delete(id);
      localStorage.setItem(KEY, JSON.stringify([...n]));
      return n;
    });
  }

  const create = async (parent?: string) => {
    const n = await run<Note>("notes.save", { title: "", parent });
    if (parent) toggle([parent], true);
    open(notePath(n.id));
  };

  const doDrop = async (d: Drop) => {
    const id = drag;
    setDrag(null);
    setDrop(null);
    if (!id || id === d.id) return;
    const target = byId.get(d.id);
    if (!target) return;
    if (d.where === "inside") {
      toggle([d.id], true);
      await run("notes.move", { id, parent: d.id });
      return;
    }
    const sibs = (kids.get(target.parent ?? "") ?? []).filter((s) => s.id !== id);
    const i = sibs.findIndex((s) => s.id === d.id);
    const before = d.where === "before" ? d.id : sibs[i + 1]?.id;
    await run("notes.move", { id, parent: target.parent ?? null, before });
  };

  const rows = (parent: string, depth: number): React.ReactNode =>
    (kids.get(parent) ?? []).map((n) => (
      <div key={n.id}>
        <Row
          n={n}
          work={n.content ? works.get(n.content) : undefined}
          working={!!n.content && working.has(n.content)}
          depth={depth}
          hasKids={!!kids.get(n.id)?.length}
          unfolded={unfolded.has(n.id)}
          on={current === n.id}
          drop={drop?.id === n.id ? drop.where : null}
          dragging={drag === n.id}
          onToggle={() => toggle([n.id])}
          onOpen={() => open(notePath(n.id))}
          onAdd={() => create(n.id)}
          onDragStart={() => setDrag(n.id)}
          onDragEnd={() => (setDrag(null), setDrop(null))}
          onDragOver={(where) => drag && drag !== n.id && setDrop({ id: n.id, where })}
          onDrop={(where) => doDrop({ id: n.id, where })}
          onOpenPage={(id) => open(notePath(id))}
        />
        {unfolded.has(n.id) && rows(n.id, depth + 1)}
      </div>
    ));

  return (
    <div className={clsx("overflow-y-auto pb-2", !flush && "px-2", className)}>
      {loaded && !list.length && (
        <button onClick={() => create()} className="w-full px-2 py-3 text-left text-[12px] text-muted-foreground hover:text-foreground">
          还没有页面。点这里新建一页：作品、写法、拆解、运营、做视频的心得都放在这。
        </button>
      )}
      {rows("", 0)}
    </div>
  );
}

function Row(p: {
  n: NoteMeta;
  work?: Content;
  working: boolean;
  depth: number;
  hasKids: boolean;
  unfolded: boolean;
  on: boolean;
  drop: Drop["where"] | null;
  dragging: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onAdd: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: (w: Drop["where"]) => void;
  onDrop: (w: Drop["where"]) => void;
  onOpenPage: (id: string) => void;
}) {
  const [menu, setMenu] = useState<{ left: number; top: number } | null>(null);
  const where = (e: React.DragEvent): Drop["where"] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return y < 0.28 ? "before" : y > 0.72 ? "after" : "inside";
  };
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", p.n.title);
        p.onDragStart();
      }}
      onDragEnd={p.onDragEnd}
      onDragOver={(e) => {
        e.preventDefault();
        p.onDragOver(where(e));
      }}
      onDrop={(e) => {
        e.preventDefault();
        p.onDrop(where(e));
      }}
      onClick={p.onOpen}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ left: Math.min(e.clientX, window.innerWidth - 184), top: e.clientY });
      }}
      className={clsx(
        "group/row relative flex h-7 cursor-pointer items-center gap-1 rounded-md pr-1 text-[13px] hover:bg-accent/70",
        p.on && "bg-accent font-medium",
        p.dragging && "opacity-40",
        p.drop === "inside" && "bg-brand/15 ring-1 ring-brand/50",
      )}
      style={{ paddingLeft: 4 + p.depth * 14 }}
    >
      {p.drop === "before" && <span className="absolute -top-px right-1 left-2 h-0.5 rounded-full bg-brand" />}
      {p.drop === "after" && <span className="absolute right-1 -bottom-px left-2 h-0.5 rounded-full bg-brand" />}
      <span className="relative flex size-5 shrink-0 items-center justify-center">
        <span className={clsx("flex items-center justify-center", p.hasKids && "group-hover/row:invisible")}>
          {p.n.icon ? <span className="text-[14px] leading-none">{p.n.icon}</span> : <FileText className="size-3.5 text-muted-foreground" />}
        </span>
        {p.hasKids && (
          <button
            onClick={(e) => (e.stopPropagation(), p.onToggle())}
            className="absolute inset-0 hidden items-center justify-center rounded-sm text-muted-foreground group-hover/row:flex hover:bg-accent"
          >
            <ChevronRight className={clsx("size-3.5 transition-transform", p.unfolded && "rotate-90")} />
          </button>
        )}
      </span>
      <span className={clsx("min-w-0 flex-1 truncate", !p.n.title && "text-muted-foreground")}>{untitled(p.n)}</span>
      {p.work && (
        <span className={clsx("flex shrink-0 items-center gap-1.5", !menu && "group-hover/row:hidden")}>
          {p.working ? <Sparkles className="size-3 animate-pulse text-brand" /> : p.work.fresh && <span className="size-1.5 rounded-full bg-brand" title="AI 做完了" />}
          <span className={clsx("text-[11px]", STATUS_TONE[p.work.status])}>{STATUS_LABEL[p.work.status]}</span>
        </span>
      )}
      <span className={clsx("shrink-0 items-center", menu ? "flex" : p.work ? "hidden group-hover/row:flex" : "flex invisible group-hover/row:visible")}>
        <button title="更多" onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            setMenu((m) => (m ? null : { left: Math.min(r.left, window.innerWidth - 184), top: r.bottom + 4 }));
          }} className="flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent">
          <MoreHorizontal className="size-3.5" />
        </button>
        <button title="在里面加一页" onClick={(e) => (e.stopPropagation(), p.onAdd())} className="flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent">
          <Plus className="size-3.5" />
        </button>
      </span>
      {menu && <PageMenu id={p.n.id} work={!!p.n.content} at={menu} onClose={() => setMenu(null)} onOpen={p.onOpenPage} onRemoved={() => {}} />}
    </div>
  );
}
