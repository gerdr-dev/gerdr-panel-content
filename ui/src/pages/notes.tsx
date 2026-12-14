// 所有笔记: every page as a table, Notion's database view: search over titles, descriptions, tags and text, a tab per
// kind (类型), newest change first. A row opens its page.

import { useMemo, useState } from "react";
import { FileText, Plus, Search } from "lucide-react";
import clsx from "clsx";
import { run } from "../lib/gerdr";
import { ago, useRun } from "../lib/data";
import { NOTES_DIR, notePath, untitled, useNotes, type Note, type NoteMeta } from "../lib/notes";
import { useOpenPanelPage } from "../lib/place";

type Hit = NoteMeta & { snippet?: string };

export default function Notes() {
  const open = useOpenPanelPage();
  const { list, byId, loaded } = useNotes();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const { data: hits } = useRun<Hit[]>("notes.search", { q, type: type || undefined, limit: 500 }, NOTES_DIR);
  const types = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of list) if (n.type) m.set(n.type, (m.get(n.type) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [list]);
  const rows = q ? (hits ?? []) : [...(hits ?? [])].sort((a, b) => b.updated - a.updated);
  const where = (n: NoteMeta) => {
    const out: string[] = [];
    let p = n.parent ? byId.get(n.parent) : undefined;
    for (let i = 0; p && i < 10; i++) {
      out.unshift(untitled(p));
      p = p.parent ? byId.get(p.parent) : undefined;
    }
    return out.join(" / ");
  };
  const create = async () => open(notePath((await run<Note>("notes.save", { title: "", type: type || undefined })).id));

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1000px] px-10 pt-10 pb-24 max-sm:px-4">
        <div className="flex items-center gap-3">
          <h1 className="flex-1 text-[28px] font-bold">笔记</h1>
          <button onClick={create} className="flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-[13px] text-primary-foreground hover:opacity-90">
            <Plus className="size-3.5" />
            新建
          </button>
        </div>
        <p className="mt-1 text-[13px] text-muted-foreground">写法、拆解、运营、做视频的心得、灵感……你和 AI 记下的都在这，所有对话都能搜到。</p>

        <div className="mt-6 flex flex-wrap items-center gap-1 border-b pb-2">
          <Tab on={!type} onClick={() => setType("")} label="全部" n={list.length} />
          {types.map(([t, n]) => (
            <Tab key={t} on={type === t} onClick={() => setType(t)} label={t} n={n} />
          ))}
          <div className="relative ml-auto w-60 max-sm:w-full">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜标题、描述、标签和正文" className="h-8 w-full rounded-md bg-muted/60 pr-2 pl-7 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40" />
          </div>
        </div>

        {loaded && !list.length && <p className="py-10 text-center text-[13px] text-muted-foreground">还没有笔记。点「新建」写第一页，或者在对话里让 AI 记下来。</p>}
        {list.length > 0 && hits && !rows.length && <p className="py-10 text-center text-[13px] text-muted-foreground">没有符合的笔记</p>}
        {rows.length > 0 && (
          <table className="mt-1 w-full table-fixed text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-muted-foreground">
                <th className="py-2 font-normal">名称</th>
                <th className="w-24 py-2 font-normal max-md:hidden">类型</th>
                <th className="w-48 py-2 font-normal max-md:hidden">标签</th>
                <th className="w-24 py-2 font-normal">更新</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => (
                <tr key={n.id} onClick={() => open(notePath(n.id))} className="cursor-pointer border-t hover:bg-accent/50">
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-2">
                      {n.icon ? <span className="w-5 shrink-0 text-center">{n.icon}</span> : <FileText className="size-4 shrink-0 text-muted-foreground" />}
                      <span className={clsx("truncate font-medium", !n.title && "text-muted-foreground")}>{untitled(n)}</span>
                      {where(n) && <span className="shrink-0 truncate text-[11px] text-muted-foreground max-sm:hidden">{where(n)}</span>}
                    </div>
                    {(n.snippet || n.description) && <div className="mt-0.5 truncate pl-7 text-[12px] text-muted-foreground">{q && n.snippet ? n.snippet : n.description}</div>}
                  </td>
                  <td className="py-2 align-top max-md:hidden">{n.type && <span className="rounded-sm bg-accent px-1.5 py-0.5 text-[12px]">{n.type}</span>}</td>
                  <td className="py-2 align-top max-md:hidden">
                    <div className="flex flex-wrap gap-1">
                      {(n.tags ?? []).slice(0, 4).map((t) => (
                        <span key={t} className="rounded-sm border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          {t}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-2 align-top text-[12px] text-muted-foreground">
                    {ago(n.updated)}
                    {n.by === "ai" && <div className="text-[11px]">AI 写的</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function Tab({ on, onClick, label, n }: { on: boolean; onClick: () => void; label: string; n: number }) {
  return (
    <button onClick={onClick} className={clsx("flex h-7 items-center gap-1 rounded-md px-2.5 text-[13px]", on ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent/60")}>
      {label}
      <span className="text-[11px] text-muted-foreground">{n}</span>
    </button>
  );
}
