import { useEffect, useMemo, useState } from "react";
import { FileText, LayoutList, Plus, SquarePen } from "lucide-react";
import clsx from "clsx";
import * as core from "@gerdr/core";
import { onShowSession, useSession, useSessions, useUnread } from "@gerdr/core";
import { project, run } from "../lib/gerdr";
import { useOpenPanelPage } from "../lib/place";
import { CodeRow, newCodeTab, Section, showInCodeView, Stack, useCodeDirs, useCodeNoun, useCodeOrder, useCodeOverview, useCodeRows, useCodeStart, useCodeHome } from "../lib/code";
import { QuickAdd } from "./notes/Box";
import { NoteTree } from "./notes/NoteTree";
import { notePath, untitled, useNotes } from "../lib/notes";

// The panel's two lists, each a part of its own (ui.json "parts"), so a composed panel lays them out as the person
// wants (2026-12-10: "新建一个看板，然后使用内容看板的组件（对话列表 + 文章列表）来组合成我想要的 ui 结构"):
// - ContentTree: every page, as a tree; a row opens it in a pane on the right.
// - Chats: this panel's conversations, drawn as Code's rows. A conversation is a plain agent, as in Code (the person:
//   "不要那么重，应该就和 code 模式一样，一个单薄的 agent 对话就行了"): it works in its folder (~/Gerdr/<project>/<install>), where the pages' folders are,
//   and is told which page is open (the page's screen context), so one conversation can work on any of them.
// The panel's own screen (layout.tsx) is Code with the two stacked as its list (Side).

const FRESH_DAYS = 14;

/** The folder the pages' folders are in (~/Gerdr/<project>/content): new conversations start there. */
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
    // A page's pane is that page's row in the tree; a pane that belongs to a conversation goes with it; one a
    // piece on screen leads back to (inBlock: a Superagent task opened beside its list in a split) is that piece's
    const panes = rows.filter((r) => r.kind !== "page" && !(r.kind !== "session" && r.owner) && !(r as { inBlock?: string }).inBlock);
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
 * conversations in its folder (~/Gerdr/<project>/<install>), ⌘1–9 go by our list, and ours brought up from elsewhere (a notification) open as panes.
 */
export function CodeHooks() {
  const root = useRoot();
  const { order } = useConversations();
  useCodeDirs(root ? [{ path: root, name: "内容", default: true }] : []);
  useCodeStart(async (o) => (await run<{ session: string }>("chats.start", o)).session);
  // Nothing open: a new page, not the new-conversation page (the person, 2026-12-18: 「需要换成新内容」)
  useCodeHome(async () => notePath((await run<{ id: string }>("notes.blank")).id));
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
 * The panel's own list in Code's frame: the pages on top, the conversations below. As Gerdr's blocks where it has
 * them: the line between them resizes them, each folds, and Gerdr keeps the heights (the person, 2026-12-10: 线条这个
 * 无法拖动高度了吗; it never could, it was a border); the +s sit on their headers. Half each on an older Gerdr.
 */
export function Side() {
  const [adding, setAdding] = useState(false);
  const boxes = useNotes().list.filter((n) => n.input);
  const start = useStartChat();
  const openPage = useOpenPanelPage();
  const newNote = async () => openPage(notePath((await run<{ id: string }>("notes.save", { title: "" })).id));
  const dialog = adding && <QuickAdd pages={boxes} onClose={() => setAdding(false)} />;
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
            {boxes.length > 0 && (
              <IconButton title={`快速添加：${boxes.map(untitled).join("、")}`} onClick={() => setAdding(true)}>
                <SquarePen className="size-3.5" />
              </IconButton>
            )}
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

/** The 内容 tree: every page. The person, 2026-12-14: 「我的所有内容也要放在这里面」. */
export function ContentTree({ className, flush }: { className?: string; flush?: boolean }) {
  return <NoteTree className={className} flush={flush} />;
}

// In Code's frame (our own screen) the sidebar already keeps a margin from its edges, so the lists add none: theirs on top
// of it put our rows 8px further in than Code's and the Superagent's (the person, 2026-12-10: 左边的间隙太宽了). In a
// block of another panel's screen nothing frames them, and they keep theirs. Rows pad as Code's rows do (6px).

/** Starts one of our conversations, in its folder (~/Gerdr/<project>/<install>) (⌘T's). */
function useStartChat() {
  const root = useRoot();
  return () => newCodeTab(root ? { cwd: root } : undefined);
}

/** A conversation without a pane: listed while running, waiting or unread (see useConversations). */
function LooseChat({ id }: { id: string }) {
  const status = useSession(id)?.status;
  const busy = status === "running" || status === "waiting";
  const unread = useUnread(id);
  return busy || unread ? <CodeRow session={id} /> : null;
}

/**
 * This panel's conversations, as Code's rows: the open ones, then the recent ones; + starts one in its folder (~/Gerdr/<project>/<install>). `noAdd`: the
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
