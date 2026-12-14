import { useEffect, useMemo, useState } from "react";
import { Bookmark, FileText, FolderOpen, LayoutList, PenLine, Plus, Search, Sparkles, UserRound } from "lucide-react";
import clsx from "clsx";
import * as core from "@gerdr/core";
import { onShowSession, useSession, useSessions, useUnread } from "@gerdr/core";
import { project, run } from "../lib/gerdr";
import { STATUS_LABEL, STATUS_TONE, useRun, type Content } from "../lib/data";
import { useOpenPanelPage } from "../lib/place";
import { CodeRow, newCodeTab, Section, showInCodeView, Stack, useCodeDirs, useCodeNoun, useCodeOrder, useCodeOverview, useCodeRows, useCodeStart } from "../lib/code";
import { NewContent } from "./NewContent";
import { NoteTree } from "./notes/NoteTree";
import { notePath, untitled, useNotes } from "../lib/notes";
import { run as runFn } from "../lib/gerdr";

// The panel's two lists, each a part of its own (ui.json "parts"), so a composed panel lays them out as the person
// wants (2026-12-10: "新建一个看板，然后使用内容看板的组件（对话列表 + 文章列表）来组合成我想要的 ui 结构"):
// - Contents: every content, one line each; a row opens its page in a pane on the right.
// - Chats: this panel's conversations, drawn as Code's rows. A conversation is a plain agent, as in Code (the person:
//   "不要那么重，应该就和 code 模式一样，一个单薄的 agent 对话就行了"): it works in 内容/, where every content's folder is,
//   and is told which content is open (the page's screen context), so one conversation can work on any of them.
// The panel's own screen (layout.tsx) is Code with the two stacked as its list (Side).

const FRESH_DAYS = 14;

/** The folder every content's folder is in (~/Gerdr/<project>/内容): new conversations start there. */
let rootCache = "";
function useRoot() {
  const [root, setRoot] = useState(rootCache);
  useEffect(() => {
    if (rootCache) return;
    run<{ path: string }>("chats.root").then((r) => setRoot((rootCache = r.path)), () => {});
  }, []);
  return root;
}

type Sess = { id: string; status: string; updatedAt?: number; tags?: Record<string, string> };

/** The conversations in list order: open panes first (as Code lists them), then this panel's recent ones without a pane. */
function useConversations() {
  const rows = useCodeRows();
  const mine = useSessions((s) => s.tags?.panel === project) as Sess[];
  return useMemo(() => {
    // A content's page is that content's row in Contents; a pane that belongs to a conversation goes with it
    const panes = rows.filter((r) => r.kind !== "page" && !(r.kind !== "session" && r.owner));
    const inPane = new Set(panes.map((r) => r.session).filter(Boolean));
    const since = Date.now() - FRESH_DAYS * 86400_000;
    // Without a pane only what still needs the person: running, waiting, or (LooseChat) ended unread. A closed one
    // leaves the list, as in Code (the person, 2026-12-11: 「关闭的意思就是关闭对话，期望就是不出现在对话列表里」);
    // listing the last 14 days' ones kept every closed conversation there, so × did nothing visible
    const loose = mine
      .filter((s) => !inPane.has(s.id) && (s.status !== "idle" || (s.updatedAt ?? 0) > since))
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .map((s) => s.id);
    return { rows, panes, loose, order: [...panes.flatMap((r) => (r.session && r.kind === "session" ? [r.session] : [])), ...loose] };
  }, [rows, mine]);
}

/**
 * What Code does differently while this panel shows, mounted with its own screen (whether or not a list is drawn: a
 * composed panel may show only its parts, a phone's drawer may be closed): ⌘T and the new-conversation page start our
 * conversations in 内容/, ⌘1–9 go by our list, and ours brought up from elsewhere (a notification) open as panes.
 */
export function CodeHooks() {
  const root = useRoot();
  const { order } = useConversations();
  useCodeDirs(root ? [{ path: root, name: "内容", default: true }] : []);
  useCodeStart(async (o) => (await run<{ session: string }>("chats.start", o)).session);
  useCodeNoun("新对话");
  useCodeOrder(order);
  useCodeOverview(order);
  useEffect(() => onShowSession(project, (s) => showInCodeView(s)), []);
  useNoteSearch();
  return null;
}

// Through the namespace: a Gerdr without it would stop the page from loading on a named import
const useSearchItems = ((core as Record<string, unknown>).useSearchItems as ((items: unknown[], o?: { heading?: string }) => void) | undefined) ?? (() => {});

/** Every page of the 内容 tree in ⌘K, under 内容. */
function useNoteSearch() {
  const { list, byId } = useNotes();
  const open = useOpenPanelPage();
  useSearchItems(
    list.map((n) => ({
      id: n.id,
      label: untitled(n),
      detail: n.type,
      keywords: [n.description, ...(n.tags ?? []), n.parent ? untitled(byId.get(n.parent)) : ""].join(" "),
      icon: n.icon ? <span className="w-4 text-center">{n.icon}</span> : <FileText className="size-4" />,
      onSelect: () => open(notePath(n.id)),
    })),
    { heading: "内容" },
  );
}

/**
 * The panel's own list in Code's frame: the contents on top, the conversations below. As Gerdr's blocks where it has
 * them: the line between them resizes them, each folds, and Gerdr keeps the heights (the person, 2026-12-10: 线条这个
 * 无法拖动高度了吗; it never could, it was a border); the +s sit on their headers. Half each on an older Gerdr.
 */
export function Side() {
  const [creating, setCreating] = useState(false);
  const start = useStartChat();
  const openPage = useOpenPanelPage();
  const newNote = async () => openPage(notePath((await runFn<{ id: string }>("notes.save", { title: "" })).id));
  const made = (c: Content & { session?: string }) => {
    openPage(notePath(c.page));
    if (c.session) showInCodeView(c.session, { beside: true });
  };
  const dialog = creating && <NewContent whole onClose={() => setCreating(false)} onMade={made} />;
  if (!Stack || !Section)
    return (
      <div className="flex h-full min-h-0 flex-col">
        <ContentTree className="min-h-0 flex-1 basis-0 pt-1" flush />
        <Chats className="min-h-0 flex-1 basis-0 border-t" titled flush />
        {dialog}
      </div>
    );
  return (
    <Stack id="side">
      <Section
        id="notes"
        title="内容"
        actions={
          <span className="flex items-center gap-0.5">
            <IconButton title="总览" onClick={() => openPage("/notes")}>
              <LayoutList className="size-3.5" />
            </IconButton>
            <IconButton title="新作品（可以直接交给 AI 写）" onClick={() => setCreating(true)}>
              <Sparkles className="size-3.5" />
            </IconButton>
            <AddButton title="新建一页" onClick={newNote} />
          </span>
        }
      >
        <ContentTree className="absolute inset-0" flush />
      </Section>
      <Section id="chats" title="对话" actions={<AddButton title="新对话（⌘T）" onClick={start} />}>
        <Chats className="absolute inset-0" noAdd flush />
      </Section>
      {dialog}
    </Stack>
  );
}

/**
 * The 内容 tree (every page: works, 写法, notes) with the pages every content shares under it (收藏夹, 资料库, 我的定位;
 * 写法 is a page of the tree now). The person, 2026-12-14: 「我的所有内容也要放在这里面…也不应该单独存在一个内容」.
 */
export function ContentTree({ className, flush }: { className?: string; flush?: boolean }) {
  const open = useOpenPanelPage();
  const front = useCodeRows().find((r) => r.kind === "page" && r.current)?.page?.path;
  return (
    <div className={clsx("flex flex-col", className)}>
      <NoteTree className="min-h-0 flex-1" flush={flush} />
      <div className={clsx("flex shrink-0 flex-wrap gap-0.5 border-t pt-1 pb-1.5", !flush && "px-2")}>
        <Place icon={<Bookmark />} label="收藏夹" on={front === "/favorites" || !!front?.startsWith("/f/")} onClick={() => open("/favorites")} />
        <Place icon={<FolderOpen />} label="资料库" on={front === "/library"} onClick={() => open("/library")} />
        <Place icon={<UserRound />} label="我的定位" on={front === "/profile"} onClick={() => open("/profile")} />
      </div>
    </div>
  );
}

// In Code's frame (our own screen) the sidebar already keeps a margin from its edges, so the lists add none: theirs on top
// of it put our rows 8px further in than Code's and the Superagent's (the person, 2026-12-10: 左边的间隙太宽了). In a
// block of another panel's screen nothing frames them, and they keep theirs. Rows pad as Code's rows do (6px).

/** Starts one of our conversations, in 内容/ (⌘T's). */
function useStartChat() {
  const root = useRoot();
  return () => newCodeTab(root ? { cwd: root } : undefined);
}

/**
 * Every content, one line each, newest change first; a row opens its page on the right. `titled`: a header of its own
 * (in a composed panel's block the block's header names it). The search row filters by name or number. `places`: the
 * shared pages under the list (with `titled` by default). `onCreating`: the + is on the block's header instead, which
 * opens the new-content box through `creating`. `flush`: no side margin of its own, in a frame that has one (see above Side's helpers).
 */
export function Contents({
  className,
  titled,
  places = titled,
  creating: asked,
  onCreating,
  flush,
}: {
  className?: string;
  titled?: boolean;
  places?: boolean;
  creating?: boolean;
  onCreating?: (on: boolean) => void;
  flush?: boolean;
}) {
  const open = useOpenPanelPage();
  const [own, setOwn] = useState(false);
  const creating = asked ?? own;
  const setCreating = onCreating ?? setOwn;
  const [q, setQ] = useState("");
  const { data: contents, error } = useRun<Content[]>("contents.list");
  // Which of our pages is in front: its row is lit
  const front = useCodeRows().find((r) => r.kind === "page" && r.current)?.page?.path;
  // Conversations started from a content (its 交给 AI) say which one: that row shows AI at work
  const busy = useSessions((s) => !!s.tags?.content && (s.status === "running" || s.status === "waiting")) as Sess[];
  const working = useMemo(() => new Set(busy.map((s) => s.tags!.content)), [busy]);
  const s = q.trim().toLowerCase();
  const list = (contents ?? []).filter((c) => !s || c.title.toLowerCase().includes(s) || c.id === s);
  return (
    <section className={clsx("flex flex-col", className)}>
      {titled && <Head label="内容" onAdd={() => setCreating(true)} addTitle="新建内容" />}
      {/* In the list's box, with the + at its end the row ends 4px in, to align with the block header */}
      <div className={clsx("flex shrink-0 items-center gap-1 pt-1 pb-1", flush ? !titled && !onCreating && "pr-1" : "px-2")}>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3 -translate-y-1/2 text-muted-foreground" />
          <input
            className="h-7 w-full rounded-md bg-muted/60 pr-2 pl-6 text-[12px] outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring/40"
            placeholder="搜名字或编号"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {!titled && !onCreating && <AddButton title="新建内容" onClick={() => setCreating(true)} />}
      </div>
      <div className={clsx("min-h-0 flex-1 overflow-y-auto pb-1", !flush && "px-2")}>
        {error && <p className="px-2 py-2 text-[12px] text-bad">{error}</p>}
        {contents && !contents.length && <p className="px-2 py-3 text-[12px] text-muted-foreground">还没有内容。点 + 新建一条，或者在对话里让 AI 写一篇。</p>}
        {contents && contents.length > 0 && !list.length && <p className="px-2 py-3 text-[12px] text-muted-foreground">没有符合的内容</p>}
        {list.map((c) => (
          <button
            key={c.id}
            onClick={() => open(`/c/${c.id}`)}
            className={clsx(
              "flex h-7 w-full items-center gap-2 rounded-md px-1.5 text-left text-[13px] hover:bg-accent/60 max-md:h-10",
              front === `/c/${c.id}` && "bg-accent hover:bg-accent",
            )}
          >
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
            {working.has(c.id) ? (
              <Sparkles className="size-3 shrink-0 animate-pulse text-brand" />
            ) : (
              c.fresh && <span className="size-1.5 shrink-0 rounded-full bg-brand" title="AI 做完了" />
            )}
            <span className={clsx("shrink-0 text-[11px]", STATUS_TONE[c.status])}>{STATUS_LABEL[c.status]}</span>
          </button>
        ))}
      </div>
      {/* The pages every content shares. In a composed panel they are parts of their own too, put where the person wants */}
      {places && (
        // Wrapping whole entries, never their names: in a narrow sidebar four in a row broke 收藏夹 onto two lines
        <div className={clsx("flex shrink-0 flex-wrap gap-0.5 pb-1.5", !flush && "px-2")}>
          <Place icon={<Bookmark />} label="收藏夹" on={front === "/favorites" || !!front?.startsWith("/f/")} onClick={() => open("/favorites")} />
          <Place icon={<FolderOpen />} label="资料库" on={front === "/library"} onClick={() => open("/library")} />
          <Place icon={<PenLine />} label="写法" on={front === "/writing"} onClick={() => open("/writing")} />
          <Place icon={<UserRound />} label="我的定位" on={front === "/profile"} onClick={() => open("/profile")} />
        </div>
      )}
      {creating && (
        <NewContent
          whole
          onClose={() => setCreating(false)}
          onMade={(c) => {
            open(notePath(c.page));
            if (c.session) showInCodeView(c.session, { beside: true });
          }}
        />
      )}
    </section>
  );
}

/** A conversation without a pane: listed while running, waiting or unread (see useConversations). */
function LooseChat({ id }: { id: string }) {
  const status = useSession(id)?.status;
  const busy = status === "running" || status === "waiting";
  const unread = useUnread(id);
  return busy || unread ? <CodeRow session={id} /> : null;
}

/**
 * This panel's conversations, as Code's rows: the open ones, then the recent ones; + starts one in 内容/. `noAdd`: the
 * + is on the block's header, not under the list. `flush`: as Contents'.
 */
export function Chats({ className, titled, noAdd, flush }: { className?: string; titled?: boolean; noAdd?: boolean; flush?: boolean }) {
  const { panes, loose } = useConversations();
  const start = useStartChat();
  return (
    <section className={clsx("flex flex-col", className)}>
      {titled && <Head label="对话" onAdd={start} addTitle="新对话（⌘T）" />}
      <div className={clsx("min-h-0 flex-1 overflow-y-auto pt-1 pb-2", !flush && "px-2")}>
        {panes.map((r) => (
          <CodeRow key={r.pane} pane={r.pane} />
        ))}
        {loose.map((id) => (
          <LooseChat key={id} id={id} />
        ))}
        {!panes.length && !loose.length && <p className="px-2 py-2 text-[12px] text-muted-foreground">让 AI 写一篇、改一篇，或者几篇一起改。</p>}
        {!titled && !noAdd && (
          <button
            onClick={start}
            className="mt-0.5 flex h-7 w-full items-center gap-2 rounded-md px-2 text-[12px] text-muted-foreground hover:bg-accent/60 hover:text-foreground max-md:h-10"
          >
            <Plus className="size-3.5" /> 新对话
          </button>
        )}
      </div>
    </section>
  );
}

/** A section's title, laid out as Code's group titles, with its + on the right. */
function Head({ label, onAdd, addTitle }: { label: string; onAdd: () => void; addTitle: string }) {
  return (
    <div className="flex h-8 shrink-0 items-center pr-2 pl-4 text-[11px] font-medium text-muted-foreground select-none max-md:h-10">
      <span className="flex-1">{label}</span>
      <AddButton title={addTitle} onClick={onAdd} />
    </div>
  );
}

function IconButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground">
      {children}
    </button>
  );
}

function AddButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Plus className="size-3.5" />
    </button>
  );
}

/** One of the pages every content shares (收藏夹, 资料库, 写法, 我的定位): small, under the contents. */
function Place({ icon, label, on, onClick }: { icon: React.ReactElement<{ className?: string }>; label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "flex h-6 min-w-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[11px] text-muted-foreground hover:bg-accent/60 hover:text-foreground [&_svg]:size-3 [&_svg]:shrink-0",
        on && "bg-accent text-foreground",
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}
