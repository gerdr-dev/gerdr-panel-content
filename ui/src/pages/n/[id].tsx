// One note page, Notion-like: breadcrumb, icon, title, properties (类型 / 标签 / 描述), the text, the pages under it.
// Every change is saved by itself (half a second after typing stops), through one queue so the text and the
// properties never overwrite each other. A change made elsewhere (an agent, a hand edit) is loaded when there is
// nothing unsaved here.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { ChevronLeft, ChevronRight, ExternalLink, NotebookPen, FileText, Link as LinkIcon, MoreHorizontal, Plus, Settings2, Smile, Tag, AlignLeft, Shapes, X } from "lucide-react";
import clsx from "clsx";
import { toast } from "@gerdr/core";
import { run } from "../../lib/gerdr";
import { ago, useRun } from "../../lib/data";
import { ancestors, collectionOf, markOpened, NOTES_DIR, notePath, untitled, useNotes, type InputSettings, type Note, type NoteMeta } from "../../lib/notes";
import { useOpenPanelPage } from "../../lib/place";
import { usePageTitle } from "../../lib/code";
import NoteEditor, { type NoteEditorApi } from "../../components/notes/NoteEditor";
import { useTreeDrag } from "../../components/notes/treeDrag";
import { PageMenu } from "../../components/notes/PageMenu";
import { Popover, PopoverContent, PopoverTrigger } from "@gerdr/chat/ui/popover";
import { Combo } from "../../components/notes/Combo";
import { Box } from "../../components/notes/Box";
import { Settings } from "../../components/notes/Settings";
import { UserView } from "../../lib/views";
import { OnScreen, useSeen, useWork, WorkBar, WorkFiles } from "../../components/notes/Work";

const EMOJI = "📝 📒 📕 📗 📘 📙 📄 📌 📎 💡 🧠 🎯 🚀 🔥 ⭐ ✅ 🧩 🛠️ ⚙️ 🎨 🎬 🎮 🎵 📷 📈 📊 💬 ✍️ 🗂️ 🗒️ 🧪 🌱 🌍 🏠 💼 🧭 🔍 ❤️ 😀 🤖 🦊 🐱 🍀 ☕ 🌙 ⚡ 🔖 🏷️".split(" ");

type Patch = Partial<Pick<NoteMeta, "title" | "icon" | "type" | "tags" | "description" | "status" | "url" | "read">> & {
  body?: string;
  folder?: boolean;
  view?: string | null;
  input?: InputSettings | null;
};

export default function NotePage() {
  const { id = "" } = useParams();
  // Each page owns its save queue, including the final flush when switching pages.
  return <NoteBody key={id} id={id} />;
}

function NoteBody({ id }: { id: string }) {
  const notes = useNotes();
  const [state, setState] = useState<"saved" | "saving" | "dirty">("saved");
  // The file notification can beat the save reply, especially on mobile. Reading our own write before
  // known is updated used to remount TipTap under the keyboard. Resume only once the whole queue drains.
  const { data: note, error } = useRun<Note>("notes.get", { id }, NOTES_DIR, state !== "saved");
  const open = useOpenPanelPage();
  const work = useWork(note?.id === id && note.folder ? id : undefined);

  // What this page last loaded or saved: a load that differs from it came from elsewhere
  const known = useRef<{ body: string; etag: string } | null>(null);
  const [shown, setShown] = useState<Pick<Note, "body" | "etag"> | null>(null);
  const pending = useRef<Patch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const [meta, setMeta] = useState<Patch>({});

  useEffect(() => markOpened(id), [id]);
  useSeen(id);

  useLayoutEffect(() => {
    if (!note || Object.keys(pending.current).length) return;
    if (!known.current || (note.etag !== known.current.etag && note.body !== known.current.body)) {
      setShown({ body: note.body, etag: note.etag });
    }
    known.current = { body: note.body, etag: note.etag };
    setMeta({});
  }, [note]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    if (!Object.keys(patch).length) return saving.current;
    pending.current = {};
    setState("saving");
    const queued = saving.current.then(async () => {
      let n: Note;
      try {
        n = await run<Note>("notes.save", { id, ...patch, etag: known.current?.etag || undefined });
      } catch (e) {
        // Changed elsewhere meanwhile: keep what is typed here on top of the file as it is now.
        try {
          n = await run<Note>("notes.save", { id, ...patch });
        } catch {
          if (saving.current === queued) {
            pending.current = { ...patch, ...pending.current };
            setState("dirty");
          }
          toast.error(`没存上：${(e as Error).message}`);
          return;
        }
      }
      known.current = { body: n.body, etag: n.etag };
      if (saving.current === queued && !Object.keys(pending.current).length) setState("saved");
    });
    saving.current = queued;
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

  const editorApi = useRef<NoteEditorApi | null>(null);
  const subpage = useCallback(async () => {
    await flush();
    const n = await run<Note>("notes.save", { title: "", parent: id });
    return { id: n.id, title: "未命名" };
  }, [flush, id]);

  const cur: NoteMeta | undefined = note && note.id === id ? ({ ...note, ...meta, folder: meta.folder === undefined ? note.folder : meta.folder ? note.folder || id : undefined } as NoteMeta) : undefined;
  // From the page list when the page itself isn't loaded yet: the pane's title is right on the first frame
  const named = cur ?? notes.byId.get(id);
  usePageTitle(named ? `${named.icon ? `${named.icon} ` : ""}${untitled(named)}` : undefined);
  const kids = notes.kids.get(id) ?? [];
  const trail = useMemo(() => ancestors(notes.byId, id), [id, notes.byId]);

  if (error && (!note || error.includes("没有这篇"))) return <div className="p-8 text-[13px] text-bad">{error.includes("没有这篇") ? "这页不在了（可能被删了）。" : error}</div>;
  // Nothing while the first load is on its way (a few ms: a text there only blinked); a page seen before draws at once
  if (!note || !cur || !shown) return null;
  // Nothing in it yet: it can start from a template
  const blank = !cur.title && !note.body.trim() && !meta.body?.trim() && !kids.length && !cur.input && !cur.folder && !cur.read;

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
      <OnScreen n={cur} work={work} />
      <TopBar trail={trail} cur={cur} state={state} onChange={change} onOpen={(nid) => open(notePath(nid))} onHome={() => open("/notes")} onRemoved={() => (cur.parent ? open(notePath(cur.parent)) : open("/notes"))} />
      <div className="@container/note min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[860px] px-3 pt-2 pb-40 @sm/note:px-5 @sm/note:pt-5 @2xl/note:px-14 @2xl/note:pt-10">
          <Head cur={cur} onChange={change} onEnter={() => editorApi.current?.focusStart()} />
          {blank && <Templates id={id} />}
          {(work || cur.status) && <WorkBar n={cur} work={work} statuses={collectionOf(notes.byId, id)?.input?.statuses ?? []} onStatus={(s) => change({ status: s }, true)} />}
          {cur.input && <Box n={cur} />}
          <NoteEditor
            key={shown.etag}
            path={note.path}
            value={shown.body}
            self={id}
            onChange={(body) => change({ body })}
            pages={notes.list.filter((n) => n.id !== id)}
            onOpenNote={(nid) => void flush().then(() => open(notePath(nid)))}
            onSubpage={subpage}
            onReady={(api) => (editorApi.current = api)}
          />
          <Children id={id} view={cur.view} kids={kids} tree={notes} onOpen={(nid) => open(notePath(nid))} onAdd={async () => open(notePath((await subpage()).id))} />
          {work && <WorkFiles work={work} />}
        </div>
      </div>
    </div>
  );
}

function TopBar({ trail, cur, state, onChange, onOpen, onHome, onRemoved }: { trail: NoteMeta[]; cur: NoteMeta; state: string; onChange: (p: Patch, now?: boolean) => void; onOpen: (id: string) => void; onHome: () => void; onRemoved: () => void }) {
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const up = trail.at(-1);
  const upName = up ? untitled(up) : "内容";
  return (
    <div className="@container/bar shrink-0">
    {/* Narrow, it is a conversation's bar on a phone (Gerdr's PaneBar, PhonePath): its line, size, colour and edges, the
        ‹ under ☰ and the ⋯ under + */}
    <div className="flex h-8 items-center gap-1 border-b pr-2.5 pl-4 text-[12px] @xl/bar:h-10 @xl/bar:border-b-0 @xl/bar:px-3 @xl/bar:text-[13px]">
      {/* A phone, a narrow split: the whole path squeezed in left no name readable, so only the page
          above, a click away. Not this one's: Gerdr's bar right over it says that, without a ‹ (ui.json ownBack) */}
      <div className="flex min-w-0 flex-1 @xl/bar:hidden">
        <button onClick={() => (up ? onOpen(up.id) : onHome())} title={`回到 ${upName}`} className="flex h-7 min-w-0 items-center gap-2 rounded-md pr-2 hover:bg-accent">
          <ChevronLeft className="size-4 shrink-0" />
          {up?.icon && <span className="shrink-0">{up.icon}</span>}
          <span className="truncate">{upName}</span>
        </button>
      </div>
      <div className="hidden min-w-0 flex-1 items-center gap-0.5 overflow-hidden @xl/bar:flex">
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
      <span className="w-[7em] shrink-0 text-right text-[11px] whitespace-nowrap text-muted-foreground">
        {state === "saved" ? `${ago(cur.updated)}改过` : state === "saving" ? "保存中…" : "未保存"}
      </span>
      <button onClick={() => setSettings(true)} title="页面设置" aria-label="页面设置" className="flex size-7 items-center justify-center rounded-md hover:bg-accent @xl/bar:text-muted-foreground">
        <Settings2 className="size-4" />
      </button>
      {settings && <Settings cur={cur} onChange={onChange} onClose={() => setSettings(false)} />}
      <div className="relative">
        <button onClick={() => setMenu((m) => !m)} className="flex size-7 items-center justify-center rounded-md hover:bg-accent @xl/bar:text-muted-foreground">
          <MoreHorizontal className="size-4" />
        </button>
        {menu && <PageMenu here id={cur.id} folder={!!cur.folder} onClose={() => setMenu(false)} onOpen={onOpen} onRemoved={onRemoved} />}
      </div>
    </div>
    </div>
  );
}

function Head({ cur, onChange, onEnter }: { cur: NoteMeta; onChange: (p: Patch, now?: boolean) => void; onEnter: () => void }) {
  const [picking, setPicking] = useState(false);
  const title = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const t = title.current;
    // Native sizing also follows pane resizes. Keep the old fallback for older browsers.
    if (!t || CSS.supports("field-sizing: content")) return;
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
        className="field-sizing-content w-full resize-none overflow-hidden bg-transparent text-[24px] @sm/note:text-[28px] @2xl/note:text-[32px] leading-tight font-bold outline-none placeholder:text-muted-foreground/40"
      />
      <Props cur={cur} onChange={onChange} />
    </div>
  );
}

/**
 * What a new page can start from (templates/*.md). Gone once something is written. While this page is all there is (the
 * panel just added), each says what it is for: the names alone tell a newcomer nothing.
 */
function Templates({ id }: { id: string }) {
  const { data } = useRun<NoteMeta[]>("notes.templates", undefined, "templates");
  const { list, loaded } = useNotes();
  if (!data?.length || !loaded) return null; // before the pages are read there seem to be none: no cards flashing by
  const apply = (t: NoteMeta) => run("notes.applyTemplate", { id, template: t.id }).catch((e) => toast.error(e.message));
  if (list.length <= 1)
    return (
      <div className="mb-6">
        <div className="pb-2 text-[12px] text-muted-foreground">第一次用？先建一页，之后写的东西都放进去</div>
        <div className="grid grid-cols-1 gap-2 @lg/note:grid-cols-2">
          {data.map((t) => (
            <button key={t.id} onClick={() => apply(t)} className="flex items-start gap-3 rounded-lg border bg-card px-3.5 py-3 text-left hover:bg-accent">
              <span className="text-[18px] leading-6">{t.icon}</span>
              <span className="min-w-0">
                <span className="block text-[13px] leading-6 font-medium text-foreground">{t.title}</span>
                <span className="block text-[12px] leading-5 text-muted-foreground">{t.description}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  return (
    <div className="mb-5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
      从模板开始
      {data.map((t) => (
        <button key={t.id} title={t.description} onClick={() => apply(t)} className="rounded-md border px-2 py-1 text-foreground hover:bg-accent">
          {t.icon} {t.title}
        </button>
      ))}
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
      <div className="flex w-14 shrink-0 items-center gap-1.5 text-muted-foreground @sm/note:w-24">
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
            placeholder="随便起，用来筛选和搜索"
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
      {(cur.folder || cur.url) &&
        row(
          <LinkIcon className="size-3.5" />,
          "链接",
          <>
            <input
              value={cur.url ?? ""}
              placeholder="原作或相关的网页"
              onChange={(e) => onChange({ url: e.target.value })}
              className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1.5 outline-none placeholder:text-muted-foreground/50 hover:bg-accent/60 focus:bg-accent/60"
            />
            {/^https?:\/\//.test(cur.url ?? "") && (
              <button onClick={() => window.open(cur.url, "_blank")} title="打开" aria-label="打开链接" className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent">
                <ExternalLink className="size-3.5" />
              </button>
            )}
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

// The page's subpages: a list, or the person's own view of them (`view`, set by their agent, lib/views.ts), the list
// standing in while the view loads or when it is broken
function Children({
  id,
  view,
  kids,
  tree,
  onOpen,
  onAdd,
}: {
  id: string;
  view?: string;
  kids: NoteMeta[];
  tree: ReturnType<typeof useNotes>;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  const { rowProps, look } = useTreeDrag(tree.kids, tree.byId);
  // Right click on a row: the page's menu at the pointer (the person, 2026-12-14: 这里加上右键菜单)
  const [menu, setMenu] = useState<{ n: NoteMeta; left: number; top: number } | null>(null);
  // Keep the whole row one drag target: crossing from the title to its edge just before release can lose the drop.
  const list = (
    <>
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
    </>
  );
  return (
    <div className="mt-2 border-t pt-3">
      <div className="mb-1 flex items-center gap-2 text-[12px] text-muted-foreground">
        <span>子页面{kids.length ? ` · ${kids.length}` : ""}</span>
        <button onClick={onAdd} className="flex items-center gap-0.5 rounded-sm px-1 py-0.5 hover:bg-accent hover:text-foreground">
          <Plus className="size-3" />
          新建
        </button>
      </div>
      {view ? <UserView file={view} props={{ root: id }} fallback={list} /> : list}
      {menu && <PageMenu id={menu.n.id} folder={!!menu.n.folder} at={{ left: menu.left, top: menu.top }} onClose={() => setMenu(null)} onOpen={onOpen} onRemoved={() => {}} />}
    </div>
  );
}
