// The notes as a tree of pages, Notion's sidebar: fold / unfold, + to add a page under one, ⋯ for its menu, drag a
// page above / below another or onto it (into it). Which pages are unfolded is kept on this device.

import { useEffect, useMemo, useState } from "react";
import { ChevronRight, FileText, MoreHorizontal, Plus, Sparkles } from "lucide-react";
import { useSessions } from "@gerdr/core";
import { useRun } from "../../lib/data";
import clsx from "clsx";
import { run } from "../../lib/gerdr";
import { collectionOf, notePath, statusTone, untitled, useNotes, type Note, type NoteMeta } from "../../lib/notes";
import { useOpenPanelPage } from "../../lib/place";
import { useCodeRows } from "../../lib/code";
import { PageMenu } from "./PageMenu";
import { useTreeDrag, type Drop } from "./treeDrag";

const KEY = "content.notes.open";
const loadOpen = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return new Set();
  }
};

export function NoteTree({ className, flush }: { className?: string; flush?: boolean }) {
  const { kids, byId, loaded, list } = useNotes();
  const open = useOpenPanelPage();
  const [unfolded, setUnfolded] = useState(loadOpen);
  const front = useCodeRows().find((r) => r.kind === "page" && r.current)?.page?.path;
  const current = front?.startsWith("/n/") ? decodeURIComponent(front.slice(3)) : null;
  // What AI is doing on a page, and its status where its collection shows it
  const { data: runs } = useRun<Record<string, { session?: string; fresh?: boolean }>>("work.list");
  const active = useSessions((s) => s.status === "running" || s.status === "waiting");
  const busy = useMemo(() => new Set(active.map((s) => s.id)), [active]);
  const statusOf = (n: NoteMeta) => {
    const box = n.status ? collectionOf(byId, n.id)?.input : undefined;
    return box?.showStatus ? { text: n.status!, tone: statusTone(box.statuses ?? [], n.status!) } : undefined;
  };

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

  const { rowProps, look } = useTreeDrag(kids, byId, (id) => toggle([id], true));

  const rows = (parent: string, depth: number): React.ReactNode =>
    (kids.get(parent) ?? []).map((n) => (
      <div key={n.id}>
        <Row
          n={n}
          status={statusOf(n)}
          working={busy.has(runs?.[n.id]?.session ?? "")}
          fresh={!!runs?.[n.id]?.fresh}
          depth={depth}
          hasKids={!!kids.get(n.id)?.length}
          unfolded={unfolded.has(n.id)}
          on={current === n.id}
          drop={look(n.id).drop}
          dragging={look(n.id).dragging}
          drag={rowProps(n)}
          onToggle={() => toggle([n.id])}
          onOpen={() => open(notePath(n.id))}
          onAdd={() => create(n.id)}
          onOpenPage={(id) => open(notePath(id))}
        />
        {unfolded.has(n.id) && rows(n.id, depth + 1)}
      </div>
    ));

  return (
    <div className={clsx("overflow-y-auto pb-2", !flush && "px-2", className)}>
      {loaded && !list.length && (
        <button onClick={() => create()} className="w-full px-2 py-3 text-left text-[12px] text-muted-foreground hover:text-foreground">
          还没有页面。点这里新建一页，可以从空白写起，也可以选个模板。
        </button>
      )}
      {rows("", 0)}
    </div>
  );
}

function Row(p: {
  n: NoteMeta;
  status?: { text: string; tone: string };
  /** AI is on it now / finished something not looked at yet. */
  working: boolean;
  fresh: boolean;
  depth: number;
  hasKids: boolean;
  unfolded: boolean;
  on: boolean;
  drop: Drop["where"] | null;
  dragging: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onAdd: () => void;
  drag: ReturnType<ReturnType<typeof useTreeDrag>["rowProps"]>;
  onOpenPage: (id: string) => void;
}) {
  const marked = p.working || p.fresh || !!p.status;
  const [menu, setMenu] = useState<{ left: number; top: number } | null>(null);
  return (
    <div
      {...p.drag}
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
      {marked && (
        <span className={clsx("flex shrink-0 items-center gap-1.5", !menu && "group-hover/row:hidden")}>
          {p.working ? <Sparkles className="size-3 animate-pulse text-brand" /> : p.fresh && <span className="size-1.5 rounded-full bg-brand" title="AI 做完了" />}
          {p.status && <span className={clsx("text-[11px]", p.status.tone)}>{p.status.text}</span>}
        </span>
      )}
      <span className={clsx("shrink-0 items-center", menu ? "flex" : marked ? "hidden group-hover/row:flex" : "flex invisible group-hover/row:visible")}>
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
      {menu && <PageMenu id={p.n.id} folder={!!p.n.folder} at={menu} onClose={() => setMenu(null)} onOpen={p.onOpenPage} onRemoved={() => {}} />}
    </div>
  );
}
