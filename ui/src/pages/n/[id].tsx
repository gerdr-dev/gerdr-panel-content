// One note page, Notion-like: breadcrumb, icon, title, properties (类型 / 标签 / 描述), the text, the pages under it.
// Every change is saved by itself (half a second after typing stops), through one queue so the text and the
// properties never overwrite each other. A change made elsewhere (an agent, a hand edit) is loaded when there is
// nothing unsaved here.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { ChevronRight, NotebookPen, FileText, MoreHorizontal, Plus, Smile, Tag, AlignLeft, Shapes, X } from "lucide-react";
import clsx from "clsx";
import { toast } from "@gerdr/core";
import { run } from "../../lib/gerdr";
import { ago, useRun } from "../../lib/data";
import { markOpened, NOTES_DIR, notePath, untitled, useNotes, type Note, type NoteMeta } from "../../lib/notes";
import { useOpenPanelPage } from "../../lib/place";
import { usePageTitle } from "../../lib/code";
import NoteEditor, { type NoteEditorApi } from "../../components/notes/NoteEditor";
import { useTreeDrag } from "../../components/notes/treeDrag";
import { PageMenu } from "../../components/notes/PageMenu";
import { Popover, PopoverContent, PopoverTrigger } from "@gerdr/chat/ui/popover";
import { Combo } from "../../components/notes/Combo";
import { FavAdd, FavBar, FavFiles, useFav, useWork, WorkBar, WorkFiles } from "../../components/notes/Work";

const EMOJI = "📝 📒 📕 📗 📘 📙 📄 📌 📎 💡 🧠 🎯 🚀 🔥 ⭐ ✅ 🧩 🛠️ ⚙️ 🎨 🎬 🎮 🎵 📷 📈 📊 💬 ✍️ 🗂️ 🗒️ 🧪 🌱 🌍 🏠 💼 🧭 🔍 ❤️ 😀 🤖 🦊 🐱 🍀 ☕ 🌙 ⚡ 🔖 🏷️".split(" ");

type Patch = Partial<Pick<NoteMeta, "title" | "icon" | "type" | "tags" | "description">> & { body?: string };

export default function NotePage() {
  const { id = "" } = useParams();
  const notes = useNotes();
  const { data: note, error } = useRun<Note>("notes.get", { id }, NOTES_DIR);
  const open = useOpenPanelPage();
  const work = useWork(note?.id === id ? note.content : undefined);
  const fav = useFav(note?.id === id ? note.favorite : undefined);

  // What this page last loaded or saved: a load that differs from it came from elsewhere
  const known = useRef<{ body: string; etag: string } | null>(null);
  // Which page's text the editor was given: drawn only when it is this page's, so switching pages never mounts an editor
  // with the last page's text under the new page's title (it got saved into the new page once, 2026-12-14)
  const [shown, setShown] = useState<{ id: string; body: string; v: number } | null>(null);
  const pending = useRef<Patch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const [state, setState] = useState<"saved" | "saving" | "dirty">("saved");
  const [meta, setMeta] = useState<Patch>({});

  useEffect(() => markOpened(id), [id]);

  useLayoutEffect(() => {
    known.current = null;
    setShown(null);
    setMeta({});
    pending.current = {};
  }, [id]);

  useLayoutEffect(() => {
    if (!note || note.id !== id) return;
    const dirty = Object.keys(pending.current).length > 0;
    if (!known.current || (!dirty && note.etag !== known.current.etag && note.body !== known.current.body)) {
      setShown((s) => ({ id, body: note.body, v: (s?.v ?? 0) + 1 }));
    }
    if (!dirty) {
      known.current = { body: note.body, etag: note.etag };
      setMeta({});
    }
  }, [note, id]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    if (!Object.keys(patch).length) return saving.current;
    pending.current = {};
    setState("saving");
    saving.current = saving.current.then(async () => {
      try {
        const n = await run<Note>("notes.save", { id, ...patch, etag: known.current?.etag || undefined });
        known.current = { body: n.body, etag: n.etag };
        setState(Object.keys(pending.current).length ? "dirty" : "saved");
      } catch (e) {
        // Changed elsewhere meanwhile: keep what is typed here (it's the newer intent), on top of the file as it is now
        try {
          const n = await run<Note>("notes.save", { id, ...patch });
          known.current = { body: n.body, etag: n.etag };
          setState("saved");
        } catch {
          setState("dirty");
          toast.error(`没存上：${(e as Error).message}`);
        }
      }
    });
    return saving.current;
  }, [id]);

  const change = useCallback(
    (p: Patch, now = false) => {
      pending.current = { ...pending.current, ...p };
      setMeta((m) => ({ ...m, ...p }));
      setState("dirty");
      if (timer.current) clearTimeout(timer.current);
      if (now) void flush();
      else timer.current = setTimeout(() => void flush(), 500);
    },
    [flush],
  );

  // Leaving the page (another note, closing it) saves what's waiting
  useEffect(() => () => void flush(), [flush]);

  const onBody = useCallback(
    (md: string) => {
      if (!known.current) return;
      // The editor reports its normalized form right after loading: that isn't an edit
      if (md === known.current.body || md.trim() === known.current.body.trim()) {
        if (!pending.current.body) return;
      }
      change({ body: md });
    },
    [change],
  );

  const editorApi = useRef<NoteEditorApi | null>(null);
  const subpage = useCallback(async () => {
    await flush();
    const n = await run<Note>("notes.save", { title: "", parent: id });
    return { id: n.id, title: "未命名" };
  }, [flush, id]);

  const cur: NoteMeta | undefined = note && note.id === id ? ({ ...note, ...meta } as NoteMeta) : undefined;
  // From the page list when the page itself isn't loaded yet: the pane's title is right on the first frame
  const named = cur ?? notes.byId.get(id);
  usePageTitle(named ? `${named.icon ? `${named.icon} ` : ""}${untitled(named)}` : undefined);
  const kids = notes.kids.get(id) ?? [];
  const trail = useMemo(() => {
    const out: NoteMeta[] = [];
    let p = cur?.parent ? notes.byId.get(cur.parent) : undefined;
    for (let i = 0; p && i < 30; i++) {
      out.unshift(p);
      p = p.parent ? notes.byId.get(p.parent) : undefined;
    }
    return out;
  }, [cur?.parent, notes.byId]);

  if (error) return <div className="p-8 text-[13px] text-bad">{error.includes("没有这篇") ? "这页不在了（可能被删了）。" : error}</div>;
  // Nothing while the first load is on its way (a few ms: a text there only blinked); a page seen before draws at once
  if (!note || !cur || !shown || shown.id !== id) return null;

  return (
    // ⌘S is ours here (Gerdr's is "stash the composer's message", data-own-keys leaves it to us): save now
    <div
      className="flex h-full min-h-0 flex-col"
      data-own-keys="meta+s ctrl+s"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          void flush();
        }
      }}
    >
      <TopBar trail={trail} cur={cur} state={state} onOpen={(nid) => open(notePath(nid))} onHome={() => open("/notes")} onRemoved={() => (cur.parent ? open(notePath(cur.parent)) : open("/notes"))} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[860px] px-14 pt-10 pb-40 max-sm:px-6">
          <Head cur={cur} onChange={change} onEnter={() => editorApi.current?.focusStart()} />
          {work && <WorkBar c={work} />}
          {fav && <FavBar x={fav} />}
          {kids.some((k) => k.favorite) && <FavAdd />}
          <NoteEditor
            key={`${id}:${shown.v}`}
            path={note.path}
            value={shown.body}
            self={id}
            onChange={onBody}
            pages={notes.list.filter((n) => n.id !== id)}
            onOpenNote={(nid) => void flush().then(() => open(notePath(nid)))}
            onSubpage={subpage}
            onReady={(api) => (editorApi.current = api)}
          />
          <Children kids={kids} tree={notes} onOpen={(nid) => open(notePath(nid))} onAdd={async () => open(notePath((await subpage()).id))} />
          {work && <WorkFiles c={work} />}
          {fav && <FavFiles x={fav} />}
        </div>
      </div>
    </div>
  );
}

function TopBar({ trail, cur, state, onOpen, onHome, onRemoved }: { trail: NoteMeta[]; cur: NoteMeta; state: string; onOpen: (id: string) => void; onHome: () => void; onRemoved: () => void }) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 px-3 text-[13px]">
      <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
        <button onClick={onHome} className="flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground">
          <NotebookPen className="size-3.5" />
          内容
        </button>
        <ChevronRight className="size-3 shrink-0 text-muted-foreground/60" />
        {trail.map((t) => (
          <span key={t.id} className="flex min-w-0 shrink items-center gap-0.5">
            <button onClick={() => onOpen(t.id)} className="flex min-w-0 items-center gap-1 truncate rounded-sm px-1.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground">
              {t.icon && <span>{t.icon}</span>}
              <span className="truncate">{untitled(t)}</span>
            </button>
            <ChevronRight className="size-3 shrink-0 text-muted-foreground/60" />
          </span>
        ))}
        <span className="flex min-w-0 items-center gap-1 truncate px-1.5">
          {cur.icon && <span>{cur.icon}</span>}
          <span className="truncate">{untitled(cur)}</span>
        </span>
      </div>
      {/* Reserve the longest timestamp across all save states so typing never shifts the breadcrumb. */}
      <span className={clsx("shrink-0 whitespace-nowrap text-right text-[11px] text-muted-foreground", cur.by === "ai" ? "w-[11.5em]" : "w-[7em]")}>
        {state === "saved" ? `${cur.by === "ai" ? "AI 写的 · " : ""}${ago(cur.updated)}改过` : state === "saving" ? "保存中…" : "未保存"}
      </span>
      <div className="relative">
        <button onClick={() => setMenu((m) => !m)} className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent">
          <MoreHorizontal className="size-4" />
        </button>
        {menu && <PageMenu id={cur.id} work={!!(cur.content || cur.favorite)} onClose={() => setMenu(false)} onOpen={onOpen} onRemoved={onRemoved} />}
      </div>
    </div>
  );
}

function Head({ cur, onChange, onEnter }: { cur: NoteMeta; onChange: (p: Patch, now?: boolean) => void; onEnter: () => void }) {
  const [picking, setPicking] = useState(false);
  const title = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const t = title.current;
    if (!t) return;
    t.style.height = "0";
    t.style.height = `${t.scrollHeight}px`;
  }, [cur.title]);
  // A new page starts in its title
  useEffect(() => {
    if (!cur.title) title.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur.id]);
  return (
    <div className="group/head mb-4">
      <div className="relative">
        <Popover open={picking} onOpenChange={setPicking}>
        <PopoverTrigger asChild>
        {cur.icon ? (
          <button className="mb-2 -ml-1 rounded-md px-1 text-[56px] leading-none hover:bg-accent">
            {cur.icon}
          </button>
        ) : (
          <button className="mb-1 flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] text-muted-foreground opacity-0 group-hover/head:opacity-100 hover:bg-accent">
            <Smile className="size-3.5" />
            加图标
          </button>
        )}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-2">
          <EmojiPicker onPick={(e) => (onChange({ icon: (e ?? null) as string | undefined }, true), setPicking(false))} />
        </PopoverContent>
        </Popover>
      </div>
      <textarea
        ref={title}
        rows={1}
        value={cur.title}
        placeholder="未命名"
        onChange={(e) => onChange({ title: e.target.value.replace(/\n/g, "") })}
        onKeyDown={(e) => {
          if (e.key === "Enter" || (e.key === "ArrowDown" && !e.shiftKey)) {
            e.preventDefault();
            onEnter();
          }
        }}
        className="w-full resize-none overflow-hidden bg-transparent text-[32px] leading-tight font-bold outline-none placeholder:text-muted-foreground/40"
      />
      <Props cur={cur} onChange={onChange} />
    </div>
  );
}

/** The icons to pick from, in Gerdr's popover (Head). */
function EmojiPicker({ onPick }: { onPick: (e: string | null) => void }) {
  const [own, setOwn] = useState("");
  return (
    <div>
      <div className="grid grid-cols-8 gap-0.5">
        {EMOJI.map((e) => (
          <button key={e} onClick={() => onPick(e)} className="flex size-8 items-center justify-center rounded-sm text-[20px] hover:bg-accent">
            {e}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-1 border-t pt-2">
        <input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="或粘贴一个表情" className="h-7 min-w-0 flex-1 rounded-md bg-muted/60 px-2 text-[12px] outline-none" onKeyDown={(e) => e.key === "Enter" && own.trim() && onPick(own.trim())} />
        <button onClick={() => onPick(null)} className="h-7 rounded-md px-2 text-[12px] text-muted-foreground hover:bg-accent">
          去掉
        </button>
      </div>
    </div>
  );
}

/** The page's properties, as Notion's rows: kind, tags, a one-line description (what search and the AI see first). */
function Props({ cur, onChange }: { cur: NoteMeta; onChange: (p: Patch, now?: boolean) => void }) {
  const { data: vocab } = useRun<{ types: string[]; tags: string[] }>("notes.vocab", undefined, NOTES_DIR);
  const [tag, setTag] = useState("");
  const tags = cur.tags ?? [];
  const addTag = (t: string) => {
    const v = t.trim();
    if (v && !tags.includes(v)) onChange({ tags: [...tags, v] }, true);
    setTag("");
  };
  const row = (icon: React.ReactNode, label: string, body: React.ReactNode) => (
    <div className="flex min-h-8 items-center gap-2 text-[13px]">
      <div className="flex w-24 shrink-0 items-center gap-1.5 text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">{body}</div>
    </div>
  );
  return (
    <div className="mt-3 border-b pb-3">
      {row(
        <Shapes className="size-3.5" />,
        "类型",
        <div className="w-full max-w-72">
          <Combo
            value={cur.type ?? ""}
            placeholder="写法 / 拆解 / 运营 / 视频 / 灵感…"
            options={vocab?.types ?? []}
            onChange={(v) => onChange({ type: v })}
            onPick={(v) => onChange({ type: v }, true)}
          />
        </div>,
      )}
      {row(
        <Tag className="size-3.5" />,
        "标签",
        <>
          {tags.map((t) => (
            <span key={t} className="flex items-center gap-0.5 rounded-sm bg-accent px-1.5 py-0.5 text-[12px]">
              {t}
              <button onClick={() => onChange({ tags: tags.filter((x) => x !== t) }, true)} className="text-muted-foreground hover:text-foreground">
                <X className="size-3" />
              </button>
            </span>
          ))}
          <Combo
            value={tag}
            placeholder={tags.length ? "" : "加标签，回车"}
            options={(vocab?.tags ?? []).filter((t) => !tags.includes(t))}
            onChange={setTag}
            onPick={addTag}
            keepOpen
            onKeyDown={(e) => {
              if (e.key === ",") {
                e.preventDefault();
                addTag(tag);
              } else if (e.key === "Backspace" && !tag && tags.length) onChange({ tags: tags.slice(0, -1) }, true);
            }}
            onBlur={() => tag.trim() && addTag(tag)}
          />
        </>,
      )}
      {row(
        <AlignLeft className="size-3.5" />,
        "描述",
        <input
          value={cur.description ?? ""}
          placeholder="一句话说清楚里面是什么（搜索和 AI 先看这个）"
          onChange={(e) => onChange({ description: e.target.value })}
          className="h-7 w-full rounded-md bg-transparent px-1.5 outline-none placeholder:text-muted-foreground/50 hover:bg-accent/60 focus:bg-accent/60"
        />,
      )}
    </div>
  );
}

function Children({ kids, tree, onOpen, onAdd }: { kids: NoteMeta[]; tree: ReturnType<typeof useNotes>; onOpen: (id: string) => void; onAdd: () => void }) {
  const { rowProps, look } = useTreeDrag(tree.kids, tree.byId);
  // Right click on a row: the page's menu at the pointer (the person, 2026-12-14: 这里加上右键菜单)
  const [menu, setMenu] = useState<{ n: NoteMeta; left: number; top: number } | null>(null);
  return (
    <div className="mt-2 border-t pt-3">
      <div className="mb-1 flex items-center gap-2 text-[12px] text-muted-foreground">
        <span>子页面{kids.length ? ` · ${kids.length}` : ""}</span>
        <button onClick={onAdd} className="flex items-center gap-0.5 rounded-sm px-1 py-0.5 hover:bg-accent hover:text-foreground">
          <Plus className="size-3" />
          新建
        </button>
      </div>
      {/* Keep the whole row one drag target: crossing from the title to its edge just before release can lose the drop. */}
      {kids.map((k) => (
        <button
          key={k.id}
          {...rowProps(k)}
          onClick={() => onOpen(k.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ n: k, left: Math.min(e.clientX, window.innerWidth - 184), top: e.clientY });
          }}
          className={clsx(
            "relative flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[14px] [&>*]:pointer-events-none",
            look(k.id).dragging && "opacity-40",
            look(k.id).drop === "inside" ? "bg-brand/15 ring-1 ring-brand/50" : "hover:bg-accent",
            menu?.n.id === k.id && "bg-accent",
          )}
        >
          {look(k.id).drop === "before" && <span className="absolute -top-px right-1 left-2 h-0.5 rounded-full bg-brand" />}
          {look(k.id).drop === "after" && <span className="absolute right-1 -bottom-px left-2 h-0.5 rounded-full bg-brand" />}
          {k.icon ? <span className="w-5 text-center">{k.icon}</span> : <FileText className="size-4 text-muted-foreground" />}
          <span className="truncate underline decoration-border underline-offset-4">{untitled(k)}</span>
          {k.description && <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">{k.description}</span>}
        </button>
      ))}
      {menu && <PageMenu id={menu.n.id} work={!!(menu.n.content || menu.n.favorite)} at={{ left: menu.left, top: menu.top }} onClose={() => setMenu(null)} onOpen={onOpen} onRemoved={() => {}} />}
    </div>
  );
}
