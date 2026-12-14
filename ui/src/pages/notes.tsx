// 所有笔记: 最近打开 on top (the pages opened lately on this device, each with the pages above it, so where it sits is
// plain), the whole tree below as a table of contents (目录). Typing in the search box shows the matching pages
// instead (title, description, tags and text), each with its place in the tree too.

import { useState } from "react";
import { ChevronRight, FileText, Plus, Search } from "lucide-react";
import clsx from "clsx";
import { run } from "../lib/gerdr";
import { ago, useRun } from "../lib/data";
import { ancestors, NOTES_DIR, notePath, untitled, useNotes, useRecent, type Note, type NoteMeta } from "../lib/notes";
import { useOpenPanelPage } from "../lib/place";

type Hit = NoteMeta & { snippet?: string };

const FOLD_KEY = "content.notes.dirFolded";

export default function Notes() {
  const open = useOpenPanelPage();
  const { list, byId, kids, loaded } = useNotes();
  const [q, setQ] = useState("");
  const { data: hits } = useRun<Hit[]>("notes.search", { q, limit: 100 }, NOTES_DIR);
  const recent = useRecent()
    .filter((o) => byId.has(o.id))
    .slice(0, 8);
  const create = async () => open(notePath((await run<Note>("notes.save", { title: "" })).id));
  const searching = !!q.trim();

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[860px] px-10 pt-10 pb-24 max-sm:px-4">
        <div className="flex items-center gap-3">
          <h1 className="flex-1 text-[28px] font-bold">笔记</h1>
          <button onClick={create} className="flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-[13px] text-primary-foreground hover:opacity-90">
            <Plus className="size-3.5" />
            新建
          </button>
        </div>
        <div className="relative mt-5">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜标题、描述、标签和正文"
            className="h-9 w-full rounded-lg bg-muted/60 pr-3 pl-8 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </div>

        {loaded && !list.length && <p className="py-10 text-center text-[13px] text-muted-foreground">还没有笔记。点「新建」写第一页，或者在对话里让 AI 记下来。</p>}

        {searching ? (
          <Block title={hits ? `${hits.length} 页` : "搜索中…"}>
            {hits?.map((n) => (
              <PathRow key={n.id} n={n} byId={byId} sub={n.snippet ?? n.description} right={ago(n.updated)} onOpen={() => open(notePath(n.id))} />
            ))}
            {hits && !hits.length && <p className="px-2 py-3 text-[13px] text-muted-foreground">没有符合的笔记</p>}
          </Block>
        ) : (
          list.length > 0 && (
            <>
              <Block title="最近打开">
                {recent.map((o) => (
                  <PathRow key={o.id} n={byId.get(o.id)!} byId={byId} sub={byId.get(o.id)!.description} right={`${ago(o.at)}打开`} onOpen={() => open(notePath(o.id))} />
                ))}
                {!recent.length && <p className="px-2 py-3 text-[13px] text-muted-foreground">打开过的页面会出现在这里。</p>}
              </Block>
              <Block title="目录">
                <Dir kids={kids} onOpen={(id) => open(notePath(id))} />
              </Block>
            </>
          )
        )}
      </div>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-1.5 px-2 text-[12px] font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

const Icon = ({ n, size = "size-4" }: { n: NoteMeta; size?: string }) =>
  n.icon ? <span className="w-5 shrink-0 text-center leading-none">{n.icon}</span> : <FileText className={clsx(size, "shrink-0 text-muted-foreground")} />;

/** A page with the pages above it as a path (写法 › X), so its place in the tree reads at a glance. */
function PathRow({ n, byId, sub, right, onOpen }: { n: NoteMeta; byId: Map<string, NoteMeta>; sub?: string; right: string; onOpen: () => void }) {
  const up = ancestors(byId, n.id);
  return (
    <button onClick={onOpen} className="flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left hover:bg-accent/60">
      <span className="mt-0.5">
        <Icon n={n} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1 text-[14px]">
          {up.map((p) => (
            <span key={p.id} className="flex shrink-0 items-center gap-1 text-muted-foreground">
              {p.icon && <span className="text-[12px]">{p.icon}</span>}
              <span className="max-w-32 truncate">{untitled(p)}</span>
              <ChevronRight className="size-3 opacity-60" />
            </span>
          ))}
          <span className={clsx("truncate font-medium", !n.title && "text-muted-foreground")}>{untitled(n)}</span>
          {n.type && <span className="ml-1 shrink-0 rounded-sm bg-accent px-1.5 py-px text-[11px] text-muted-foreground">{n.type}</span>}
        </span>
        {sub && <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{sub}</span>}
      </span>
      <span className="mt-0.5 shrink-0 text-[12px] text-muted-foreground">{right}</span>
    </button>
  );
}

/** The whole tree, unfolded unless folded here; a guide line shows what belongs under what. */
function Dir({ kids, onOpen }: { kids: Map<string, NoteMeta[]>; onOpen: (id: string) => void }) {
  const [folded, setFolded] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]"));
    } catch {
      return new Set();
    }
  });
  const toggle = (id: string) =>
    setFolded((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      localStorage.setItem(FOLD_KEY, JSON.stringify([...n]));
      return n;
    });
  const level = (parent: string): React.ReactNode =>
    (kids.get(parent) ?? []).map((n) => {
      const sub = kids.get(n.id) ?? [];
      const open = sub.length > 0 && !folded.has(n.id);
      return (
        <div key={n.id}>
          <div className="group flex items-center gap-1 rounded-md pr-2 hover:bg-accent/60">
            <button
              onClick={() => sub.length && toggle(n.id)}
              className={clsx("flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground", sub.length ? "hover:bg-accent" : "invisible")}
            >
              <ChevronRight className={clsx("size-3.5 transition-transform", open && "rotate-90")} />
            </button>
            <button onClick={() => onOpen(n.id)} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left">
              <Icon n={n} />
              <span className={clsx("shrink-0 truncate text-[14px]", !n.title && "text-muted-foreground")}>{untitled(n)}</span>
              {sub.length > 0 && <span className="shrink-0 text-[11px] text-muted-foreground">{sub.length}</span>}
              {n.description && <span className="min-w-0 truncate text-[12px] text-muted-foreground/80">{n.description}</span>}
            </button>
          </div>
          {open && <div className="ml-3 border-l pl-3">{level(n.id)}</div>}
        </div>
      );
    });
  return <div>{level("")}</div>;
}
