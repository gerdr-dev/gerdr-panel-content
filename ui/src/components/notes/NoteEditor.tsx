/**
 * A note page's text: rich text that is saved back as Markdown (tiptap + @tiptap/markdown), Notion-like to edit:
 * - `/` opens the block menu (headings, lists, to-dos, quote, code, table, image, a subpage, a link to a page);
 * - `[[` links another page (written as [title](n7.md), which works in any Markdown viewer too);
 * - a handle left of the block under the mouse: ⋮⋮ drags the block, + adds one below, a click opens its menu;
 * - selecting text shows a small bar (bold, italic, strike, code, link);
 * - Markdown shortcuts as you type (# , - , 1. , [] , > , ```).
 *
 * The same tiptap version and Markdown tweaks as Gerdr's own Markdown editor (the artifacts folder, core
 * components/folder/MdEditor.tsx), and its .gerdr-editor styles: one tiptap on the page (the host's package.json wins
 * a version conflict, so a different version here would mix two). Everything tiptap comes from @tiptap/react and the
 * extension packages, never @tiptap/core directly: a second copy of core under another URL breaks it.
 */
import { EditorContent, Extension, Node as TNode, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { Markdown } from "@tiptap/markdown";
import Image from "@tiptap/extension-image";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import Suggestion from "@tiptap/suggestion";
import { NodeSelection, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import {
  Bold,
  Code,
  Copy,
  FileText,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  SquareCode,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Type,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { toast } from "@gerdr/core";
import { openLightbox } from "@gerdr/chat";
import { noteOfHref, noteOfPath, untitled, type NoteMeta } from "../../lib/notes";
import { promptDialog } from "../ask";
import { LEAVE_MS, PageMenu } from "./PageMenu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@gerdr/chat/ui/dropdown-menu";
import { Popover, PopoverAnchor, PopoverContent } from "@gerdr/chat/ui/popover";

// ---- Markdown written as people write it (from core MdEditor.tsx: keep the two in step) ----

/**
 * The page as Markdown. A link that is its own URL goes back bare, as it was typed: the link mark only knows how to wrap
 * ([url](url)), its text never reaches it (marks render as an opening and a closing, tiptap/markdown).
 */
const toMarkdown = (editor: { getMarkdown: () => string }) => editor.getMarkdown().replace(/\[(https?:\/\/[^\]\s]+)\]\(\1\)/g, "$1");

type Json = { type?: string; attrs?: Record<string, unknown>; content?: Json[] };
type Helpers = { renderChildren: (nodes: Json | Json[], separator?: string) => string };

function compactTable(node: Json, h: Helpers) {
  const rows = (node.content ?? []).map((row) =>
    (row.content ?? []).map((cell) => ({
      text: (cell.content ?? [])
        .map((c) => h.renderChildren(c))
        .join("\n")
        .replace(/[ \t]*\r?\n[ \t]*/g, "<br>")
        .replace(/\s+/g, " ")
        .trim(),
      header: cell.type === "tableHeader",
      align: cell.attrs?.align as string | undefined,
    })),
  );
  const cols = Math.max(0, ...rows.map((r) => r.length));
  if (!cols) return "";
  const line = (cells: string[]) => `| ${Array.from({ length: cols }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  const head = rows[0].some((c) => c.header) ? rows[0] : [];
  const body = head.length ? rows.slice(1) : rows;
  const align = Array.from({ length: cols }, (_, i) => rows.find((r) => r[i]?.align)?.[i]?.align);
  const sep = `|${align.map((a) => (a === "left" ? ":---" : a === "right" ? "---:" : a === "center" ? ":---:" : "---")).join("|")}|`;
  return [line(head.map((c) => c.text)), sep, ...body.map((r) => line(r.map((c) => c.text)))].join("\n");
}

function escapeText(text: string) {
  return text
    .replace(/\\(?=[\\`*_[\]~<&])/g, "\\\\")
    .replace(/[`*]/g, "\\$&")
    .replace(/(^|[^\p{L}\p{N}])_|_(?=$|[^\p{L}\p{N}])/gu, (m) => m.replace("_", "\\_"))
    .replace(/~~/g, "\\~\\~")
    .replace(/\[([^\]]*)\]\(/g, "\\[$1\\](")
    .replace(/<(?=[A-Za-z/!?])/g, "&lt;")
    .replace(/&(?=#?\w+;)/g, "&amp;");
}

type MdApi = {
  codeTypes: Set<string>;
  encodeTextForMarkdown: (text: string, node: { marks?: (string | { type: string })[] }, parent?: { type?: string }) => string;
};

const mdTweaks = Extension.create({
  name: "mdTweaks",
  priority: 1,
  onBeforeCreate() {
    const m = (this.editor as unknown as { markdown?: MdApi }).markdown;
    if (!m) return;
    m.encodeTextForMarkdown = (text, node, parent) => {
      const inCode = (parent?.type && m.codeTypes.has(parent.type)) || (node.marks ?? []).some((x) => m.codeTypes.has(typeof x === "string" ? x : x.type));
      return inCode ? text : escapeText(text);
    };
  },
});

// ---- the menus ----

type Range = { from: number; to: number };
type Cmd = { key: string; label: string; hint?: string; icon: ReactNode; words: string; run: (e: Editor, r: Range) => void };

type MenuState = {
  kind: "slash" | "page";
  items: { key: string; label: string; hint?: string; icon: ReactNode; pick: () => void }[];
  index: number;
  rect: DOMRect | null;
};

// ---- Notion's keys (NoteKeys) ----

/** The block the selection is in: a list item when in a list (so ⌘D / ⌘⇧↑ act on the item), else the top-level block. */
function blockOfSel(state: EditorState): { pos: number; size: number; node: import("@tiptap/pm/model").Node } | null {
  const sel = state.selection;
  if (sel instanceof NodeSelection) return { pos: sel.from, size: sel.node.nodeSize, node: sel.node };
  const $f = sel.$from;
  for (let d = $f.depth; d > 0; d--) {
    const n = $f.node(d);
    if (n.type.name === "listItem" || n.type.name === "taskItem") return { pos: $f.before(d), size: n.nodeSize, node: n };
  }
  if ($f.depth < 1) return null;
  const n = $f.node(1);
  return { pos: $f.before(1), size: n.nodeSize, node: n };
}

/** ⌘D: the block copied right below it, the cursor moving along into the copy. */
function duplicateBlock(editor: Editor) {
  const { state, view } = editor;
  const b = blockOfSel(state);
  if (!b) return false;
  const tr = state.tr.insert(b.pos + b.size, b.node.copy(b.node.content));
  const sel = state.selection;
  tr.setSelection(sel instanceof NodeSelection ? NodeSelection.create(tr.doc, b.pos + b.size) : TextSelection.create(tr.doc, sel.from + b.size, sel.to + b.size));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** ⌘⇧↑ / ⌘⇧↓: the block swaps places with the one above / below it (among its siblings). */
function moveBlock(editor: Editor, dir: -1 | 1) {
  const { state, view } = editor;
  const b = blockOfSel(state);
  if (!b) return false;
  const $p = state.doc.resolve(b.pos);
  const i = $p.index();
  const sib = $p.parent.maybeChild(i + dir);
  if (!sib) return true;
  const shift = dir < 0 ? -sib.nodeSize : sib.nodeSize;
  const tr = state.tr.delete(b.pos, b.pos + b.size);
  tr.insert(dir < 0 ? b.pos - sib.nodeSize : b.pos + sib.nodeSize, b.node);
  const sel = state.selection;
  tr.setSelection(sel instanceof NodeSelection ? NodeSelection.create(tr.doc, b.pos + shift) : TextSelection.create(tr.doc, sel.from + shift, sel.to + shift));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** ⌘Enter in a to-do: tick / untick it. */
function toggleTodo(editor: Editor) {
  const { state, view } = editor;
  const $f = state.selection.$from;
  for (let d = $f.depth; d > 0; d--) {
    const n = $f.node(d);
    if (n.type.name === "taskItem") {
      view.dispatch(state.tr.setNodeMarkup($f.before(d), undefined, { ...n.attrs, checked: !n.attrs.checked }));
      return true;
    }
  }
  return false;
}

/** ⌘K: a link on the selected text (or off, on a link). */
function linkPrompt(editor: Editor) {
  const c = () => editor.chain().focus().extendMarkRange("link");
  if (editor.isActive("link")) return c().unsetLink().run();
  if (editor.state.selection.empty) return false;
  void promptDialog({ title: "加链接", body: "链接到另一篇笔记用 [[", placeholder: "https://…" }).then((href) => href && c().setLink({ href }).run());
  return true;
}

const ic = "size-4";

/** A page link as the editor inserts it: one block (pageRef) showing the page's title, not text to type in. */
const pageRef = (n: { id: string; title?: string }) => ({ type: "pageRef", attrs: { id: n.id, title: n.title ?? "" } });

function blockCommands(opts: { onSubpage: () => Promise<{ id: string; title: string } | null>; onOpen: (id: string) => void }): Cmd[] {
  const c = (e: Editor, r: Range) => e.chain().focus().deleteRange(r);
  return [
    { key: "p", label: "正文", icon: <Type className={ic} />, words: "text paragraph zhengwen wenben", run: (e, r) => c(e, r).setParagraph().run() },
    { key: "h1", label: "标题 1", hint: "#", icon: <Heading1 className={ic} />, words: "h1 heading title biaoti", run: (e, r) => c(e, r).setHeading({ level: 1 }).run() },
    { key: "h2", label: "标题 2", hint: "##", icon: <Heading2 className={ic} />, words: "h2 heading biaoti", run: (e, r) => c(e, r).setHeading({ level: 2 }).run() },
    { key: "h3", label: "标题 3", hint: "###", icon: <Heading3 className={ic} />, words: "h3 heading biaoti", run: (e, r) => c(e, r).setHeading({ level: 3 }).run() },
    { key: "ul", label: "无序列表", hint: "-", icon: <List className={ic} />, words: "bullet list ul liebiao", run: (e, r) => c(e, r).toggleBulletList().run() },
    { key: "ol", label: "有序列表", hint: "1.", icon: <ListOrdered className={ic} />, words: "number ordered list ol liebiao", run: (e, r) => c(e, r).toggleOrderedList().run() },
    { key: "todo", label: "待办", hint: "[]", icon: <ListChecks className={ic} />, words: "todo task check daiban", run: (e, r) => c(e, r).toggleTaskList().run() },
    { key: "quote", label: "引用", hint: ">", icon: <Quote className={ic} />, words: "quote blockquote yinyong", run: (e, r) => c(e, r).toggleBlockquote().run() },
    { key: "code", label: "代码块", hint: "```", icon: <SquareCode className={ic} />, words: "code block daima", run: (e, r) => c(e, r).toggleCodeBlock().run() },
    { key: "hr", label: "分割线", hint: "---", icon: <Minus className={ic} />, words: "divider hr line fengexian", run: (e, r) => c(e, r).setHorizontalRule().run() },
    { key: "table", label: "表格", icon: <TableIcon className={ic} />, words: "table biaoge", run: (e, r) => c(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    {
      key: "image",
      label: "图片",
      hint: "链接",
      icon: <ImageIcon className={ic} />,
      words: "image picture tupian",
      run: (e, r) => {
        c(e, r).run();
        void promptDialog({ title: "插入图片", placeholder: "图片地址（https://…）" }).then((src) => src && e.chain().focus().setImage({ src }).run());
      },
    },
    {
      key: "subpage",
      label: "子页面",
      hint: "新建",
      icon: <FileText className={ic} />,
      words: "page subpage yemian zi",
      run: (e, r) => {
        c(e, r).run();
        void opts.onSubpage().then((n) => {
          if (!n) return;
          e.chain().focus().insertContent([{ type: "paragraph", content: [pageRef(n)] }]).run();
          // Straight into the new page, as Notion does (the link above is saved first: onOpenNote flushes)
          opts.onOpen(n.id);
        });
      },
    },
    { key: "link", label: "链接到页面", hint: "[[", icon: <Link2 className={ic} />, words: "link page mention lianjie", run: (e, r) => c(e, r).insertContent("[[").run() },
  ];
}

const match = (q: string, ...hay: (string | undefined)[]) => {
  const s = q.trim().toLowerCase();
  return !s || hay.some((h) => h?.toLowerCase().includes(s));
};

// ---- pasted images ----

// Keep the bytes next to the Markdown. The dot directory stays out of ctx.fs.list's recursive page scan.
async function saveImage(dir: string, file: File) {
  const ext = /^image\/(png|jpeg|gif|webp|avif|bmp|svg\+xml)$/i.exec(file.type)?.[1]?.replace("+xml", "");
  if (!ext) throw new Error(`不支持 ${file.type}`);
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join("");
  const src = `.images/${id}.${ext}`;
  const res = await fetch(`/api/fs/file?path=${encodeURIComponent(dir + src)}&ifMatch=none`, {
    method: "PUT",
    headers: { "X-Gerdr": "1" },
    body: file,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || res.statusText);
  return { type: "image", attrs: { src } };
}

async function pasteImages(editor: Editor, dir: string, files: File[]) {
  // Keep the paste at the original selection if the person moves on while a file is being written.
  let { from, to } = editor.state.selection;
  const track = ({ transaction: tr }: { transaction: Transaction }) => {
    from = tr.mapping.map(from, -1);
    to = tr.mapping.map(to, -1);
  };
  editor.on("transaction", track);
  try {
    const images = await Promise.all(files.map((file) => saveImage(dir, file)));
    if (editor.isDestroyed) return;
    const sel = editor.state.selection;
    const here = sel.from === from && sel.to === to;
    editor.commands.insertContentAt({ from, to }, images, { updateSelection: here });
    // At the end TipTap selects the last image. Typing would replace it instead of using the trailing paragraph.
    const after = editor.state.selection;
    if (here && after instanceof NodeSelection && after.node.type.name === "image" && after.$to.nodeAfter?.isTextblock) {
      editor.commands.setTextSelection(after.to + 1);
    }
  } catch (err) {
    toast.error(`图片没粘贴上：${(err as Error).message}`);
  } finally {
    editor.off("transaction", track);
  }
}

// ---- the editor ----

export type NoteEditorApi = { focusStart: () => void; editor: Editor };

export default function NoteEditor({
  path,
  value,
  onChange,
  pages,
  onOpenNote,
  onSubpage,
  onReady,
  self,
}: {
  path: string;
  /** This page's id: a link to itself isn't "deleted" though it isn't in `pages`. */
  self?: string;
  /** The Markdown when mounted (remount with a key to load another version). */
  value: string;
  /** The Markdown after an edit. Loading a document must not enqueue a save. */
  onChange: (md: string) => void;
  /** Every page, for [[ links. */
  pages: NoteMeta[];
  onOpenNote: (id: string) => void;
  /** Creates a page under this one (/ 子页面): its id and title, or null. */
  onSubpage: () => Promise<{ id: string; title: string } | null>;
  onReady?: (api: NoteEditorApi) => void;
}) {
  const dir = path.slice(0, path.lastIndexOf("/") + 1);
  const change = useRef(onChange);
  change.current = onChange;
  const selfId = useRef(self);
  selfId.current = self;
  // A page link clicked: open it, or say it was deleted
  const openRef = useRef((id: string) => {
    if (pageList.current.length && !pageList.current.some((p) => p.id === id) && id !== selfId.current) toast("这页已经删了");
    else open.current(id);
  });
  const open = useRef(onOpenNote);
  open.current = onOpenNote;
  const sub = useRef(onSubpage);
  sub.current = onSubpage;
  const pageList = useRef(pages);
  pageList.current = pages;
  const [refMenu, setRefMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  // Page blocks redraw their titles when the page list changes (a page renamed here, elsewhere, by an agent)
  const refViews = useMemo(() => new Set<() => void>(), []);
  useEffect(() => refViews.forEach((d) => d()), [pages, refViews]);

  // The open menu (/ or [[), driven by the suggestion plugins through refs (they're made once)
  const [menu, setMenu] = useState<MenuState | null>(null);
  // Menus are placed inside this box (absolute): the panel is drawn in a transformed box, where position: fixed
  // isn't relative to the window
  const root = useRef<HTMLDivElement>(null);
  const menuRef = useRef<MenuState | null>(null);
  const show = (m: MenuState | null) => {
    menuRef.current = m;
    setMenu(m);
  };

  const extensions = useMemo(() => {
    const cmds = blockCommands({ onSubpage: () => sub.current(), onOpen: (id) => open.current(id) });
    const keys = (props: { event: KeyboardEvent }) => {
      const m = menuRef.current;
      if (!m) return false;
      const n = m.items.length;
      if (props.event.key === "ArrowDown") return n ? (show({ ...m, index: (m.index + 1) % n }), true) : true;
      if (props.event.key === "ArrowUp") return n ? (show({ ...m, index: (m.index - 1 + n) % n }), true) : true;
      if (props.event.key === "Enter" || props.event.key === "Tab") {
        const it = m.items[m.index];
        if (!it) return false;
        it.pick();
        return true;
      }
      if (props.event.key === "Escape") return show(null), true;
      return false;
    };
    type P = { items: (MenuState["items"][number] & Record<string, unknown>)[]; command: (it: unknown) => void; clientRect?: (() => DOMRect | null) | null };
    const renderer = (kind: MenuState["kind"]) => () => {
      const draw = (p: P, fresh: boolean) =>
        show({
          kind,
          items: p.items.map((it) => ({ ...it, pick: () => p.command(it) })),
          index: fresh ? 0 : Math.min(menuRef.current?.index ?? 0, Math.max(0, p.items.length - 1)),
          rect: p.clientRect?.() ?? null,
        });
      return { onStart: (p: P) => draw(p, true), onUpdate: (p: P) => draw(p, false), onExit: () => show(null), onKeyDown: keys };
    };
    const Slash = Extension.create({
      name: "slashMenu",
      addProseMirrorPlugins() {
        return [
          Suggestion({
            editor: this.editor,
            pluginKey: new PluginKey("noteSlash"),
            char: "/",
            allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
            items: ({ query, editor }) =>
              cmds
                .filter((c) => match(query, c.label, c.words, c.key))
                .map((c) => ({ key: c.key, label: c.label, hint: c.hint, icon: c.icon, pick: () => {}, run: c.run })),
            command: ({ editor, range, props }) => (props as { run: Cmd["run"] }).run(editor, range),
            render: renderer("slash") as never,
          }),
        ];
      },
    });
    const PageLink = Extension.create({
      name: "pageLink",
      addProseMirrorPlugins() {
        return [
          Suggestion({
            editor: this.editor,
            pluginKey: new PluginKey("notePage"),
            char: "[[",
            allowSpaces: true,
            allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
            items: ({ query }) =>
              pageList.current
                .filter((n) => match(query, n.title, n.description, n.type))
                .slice(0, 12)
                .map((n) => ({
                  key: n.id,
                  label: untitled(n),
                  hint: n.type,
                  icon: n.icon ? <span className="w-4 text-center leading-none">{n.icon}</span> : <FileText className={ic} />,
                  pick: () => {},
                  note: n,
                })),
            command: ({ editor, range, props }) => {
              const n = (props as { note: NoteMeta }).note;
              editor
                .chain()
                .focus()
                .deleteRange(range)
                .insertContent([pageRef(n), { type: "text", text: " " }])
                .run();
            },
            render: renderer("page") as never,
          }),
        ];
      },
    });
    // A link to another page, as Notion's: one block that always shows the page's title (from the page list, live as
    // pages are renamed), never text typed into (the person, 2026-12-14: 做成整块). In the file it is [title](n7.md), the
    // title written at save time (and kept current by notes.save when the page is renamed)
    const titleOf = (id: string, fallback: string) => {
      const n = pageList.current.find((p) => p.id === id);
      return n ? untitled(n) : fallback || "未命名";
    };
    const PageRef = TNode.create({
      name: "pageRef",
      group: "inline",
      inline: true,
      atom: true,
      selectable: true,
      addAttributes: () => ({ id: { default: null }, title: { default: "" } }),
      // A copied page link (复制链接, <a href="n7.md">) pastes as one; above the link mark's rule
      parseHTML: () => [
        {
          tag: "a[href]",
          priority: 60,
          getAttrs: (el: HTMLElement) => {
            const id = noteOfHref(el.getAttribute("href"));
            return id ? { id, title: el.textContent ?? "" } : false;
          },
        },
      ],
      renderHTML: ({ node }) => ["a", { href: `${node.attrs.id}.md` }, titleOf(node.attrs.id, node.attrs.title)],
      renderMarkdown: (node: Json) => `[${titleOf(node.attrs?.id, node.attrs?.title).replace(/([\\[\]])/g, "\\$1")}](${node.attrs?.id}.md)`,
      addNodeView: () => ({ node, getPos, editor: ed }) => {
        const a = document.createElement("a");
        a.href = `${node.attrs.id}.md`;
        a.contentEditable = "false";
        a.draggable = false;
        // Pressed and dragged, it starts a selection as text would (the browser can't start one in a non-editable
        // element, it dragged the link: the person, 2026-12-14 录屏, 鼠标在 icon 上不能框选); pressed and let go, it opens
        a.addEventListener("mousedown", (e) => {
          if (e.button !== 0 || e.shiftKey || e.ctrlKey) return;
          e.preventDefault();
          const view = (ed as Editor).view;
          const at = typeof getPos === "function" ? getPos() : undefined;
          if (at == null) return;
          const sx = e.clientX;
          const sy = e.clientY;
          let moved = false;
          const move = (ev: MouseEvent) => {
            if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
            moved = true;
            const hit = view.posAtCoords({ left: ev.clientX, top: ev.clientY });
            if (!hit) return;
            const anchor = hit.pos >= at ? at : at + node.nodeSize;
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, anchor, hit.pos)));
          };
          const up = () => {
            window.removeEventListener("mousemove", move);
            window.removeEventListener("mouseup", up);
            if (moved) return view.focus();
            openRef.current(node.attrs.id);
          };
          window.addEventListener("mousemove", move);
          window.addEventListener("mouseup", up);
        });
        // Out of the editable text the browser follows an <a> itself: the whole window went to n7.md (a 404 page when
        // the page was deleted). Opening is handleClick's, as for any page link
        const stop = (e: Event) => e.preventDefault();
        a.addEventListener("click", stop);
        a.addEventListener("auxclick", stop);
        const draw = () => {
          a.textContent = titleOf(node.attrs.id, node.attrs.title);
          const gone = pageList.current.length > 0 && !pageList.current.some((p) => p.id === node.attrs.id) && node.attrs.id !== selfId.current;
          a.classList.toggle("page-gone", gone);
          a.title = gone ? "这页已经删了" : "";
        };
        draw();
        refViews.add(draw);
        return { dom: a, destroy: () => void refViews.delete(draw) };
      },
    } as never);
    return [
      StarterKit.configure({ link: false }),
      // Not inclusive: typing right after a link writes plain text, not more of the link. A link to a page reads as a
      // page block (PageRef)
      Link.extend({
        inclusive: () => false,
        parseMarkdown: (token: { href: string; title?: string; text?: string; raw?: string; tokens?: unknown[] }, h: Helpers) => {
          const id = noteOfHref(token.href);
          if (id) return pageRef({ id, title: token.text ?? "" });
          // A bare URL (GFM autolink) runs on to the next space, so "https://gerdr.dev；Creght 等" took the Chinese after
          // it into the link and saving wrote it back as [https://gerdr.dev；Creght](…): the link ends at the last ASCII
          // character, the rest stays text
          if (token.raw && token.raw === token.text && /^https?:\/\//.test(token.raw)) {
            const url = /^https?:\/\/[!-~]+/.exec(token.raw)![0];
            const rest = token.raw.slice(url.length);
            const link = { type: "text", text: url, marks: [{ type: "link", attrs: { href: url, title: null } }] };
            return (rest ? [link, { type: "text", text: rest }] : [link]) as never;
          }
          return h.applyMark("link", h.parseInline(token.tokens || []), { href: token.href, title: token.title || null });
        },
      } as never).configure({ openOnClick: false, autolink: true }),
      PageRef,
      Markdown.configure({ markedOptions: { gfm: true } }),
      mdTweaks,
      Image.extend({
        // Resolve only for display. Copying a block and saving Markdown both keep its portable src.
        addNodeView: () => ({ HTMLAttributes }) => {
          const img = document.createElement("img");
          const { src, ...attrs } = HTMLAttributes;
          for (const [key, value] of Object.entries(attrs)) if (value != null) img.setAttribute(key, String(value));
          img.src = src?.startsWith(".images/") ? `/api/fs/raw?path=${encodeURIComponent(dir + src)}` : src;
          return { dom: img };
        },
      }),
      Table.extend({ renderMarkdown: (node: Json, h: Helpers) => compactTable(node, h) }).configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === "heading" ? `标题 ${node.attrs.level}` : node.type.name === "paragraph" ? "输入文字，或按 / 选择块，[[ 链接页面" : "",
      }),
      Slash,
      PageLink,
      // Notion's editor keys, beside what TipTap already has (⌘B/I/U/E, ⌘⇧S, ⌘⌥0–3 text / headings, ⌘⇧7/8/9 lists,
      // Tab / ⇧Tab in lists): the person, 2026-12-14: 「cmd+d 是复制一行…notion 在编辑器还有什么快捷键，常见的都加上」
      Extension.create({
        name: "noteKeys",
        addKeyboardShortcuts() {
          const ed = this.editor as Editor;
          return {
            "Mod-d": () => duplicateBlock(ed),
            "Mod-Shift-ArrowUp": () => moveBlock(ed, -1),
            "Mod-Shift-ArrowDown": () => moveBlock(ed, 1),
            "Mod-Alt-4": () => ed.chain().focus().toggleTaskList().run(),
            "Mod-Alt-5": () => ed.chain().focus().toggleBulletList().run(),
            "Mod-Alt-6": () => ed.chain().focus().toggleOrderedList().run(),
            "Mod-Alt-8": () => ed.chain().focus().toggleCodeBlock().run(),
            "Mod-Alt-9": () => (cmds.find((c) => c.key === "subpage")?.run(ed, { from: ed.state.selection.from, to: ed.state.selection.from }), true),
            "Mod-Enter": () => toggleTodo(ed),
            "Mod-k": () => linkPrompt(ed),
          };
        },
      }),
    ];
  }, [dir]);

  const editor = useEditor({
    extensions,
    content: value,
    contentType: "markdown",
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor }) => change.current(toMarkdown(editor)),
    editorProps: {
      // The browser makes a copied link's address absolute (n7.md → http://<this host>/n7.md): back to the page's own
      // relative link, so 复制链接 pastes as a link between notes
      transformPastedHTML: (html) => html.split(`href="${location.origin}/`).join('href="'),
      // A page's file path pasted as plain text (copied from a chat, Finder, a terminal) becomes a link to that page;
      // 复制链接 also puts the link itself (text/html), which the editor pastes as it is
      handlePaste: (_view, event, slice) => {
        const data = event.clipboardData;
        const ed = editorRef.current;
        if (!data || !ed) return false;
        // A copied picture often carries HTML too. Leave rich selections containing actual text to ProseMirror.
        const images = Array.from(data.files).filter((file) => file.type.startsWith("image/"));
        const html = data.getData("text/html");
        if (images.length && !(html && slice.content.textBetween(0, slice.content.size).trim())) {
          void pasteImages(ed, dir, images);
          return true;
        }
        if (html) return false;
        const id = noteOfPath(data.getData("text/plain"));
        const n = id ? pageList.current.find((p) => p.id === id) : undefined;
        if (!n) return false;
        ed.chain().focus().insertContent([pageRef(n), { type: "text", text: " " }]).run();
        return true;
      },
      // Right click on a page block: that page's menu (copy its link, a page under it, delete…)
      handleDOMEvents: {
        contextmenu: (view, event) => {
          // Right-clicking an image selects it first, as a left click would. Gerdr's menu enables Cut / Copy only when
          // something is selected, so without this an image had to be clicked before it could be cut (user report).
          const target = event.target as HTMLElement | null;
          if (target instanceof HTMLImageElement && view.dom.contains(target)) {
            // posAtDOM on a leaf node view may land just before or just inside it; take the one whose DOM is this image
            const at = view.posAtDOM(target, 0);
            const pos = [at, at - 1].find((p) => p >= 0 && view.nodeDOM(p) === target);
            if (pos === undefined) return false;
            const sel = view.state.selection;
            view.focus();
            if (!(sel instanceof NodeSelection && sel.from === pos)) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
            // The menu reads the DOM selection, and ProseMirror's state can already be this image while the DOM's isn't:
            // a note that starts with an image opens with it node-selected and the caret elsewhere. Put the DOM's on it
            // too (the same range ProseMirror writes for a node selection).
            const dom = view.dom.ownerDocument.getSelection();
            if (dom?.isCollapsed) {
              const range = view.dom.ownerDocument.createRange();
              range.selectNode(target);
              dom.removeAllRanges();
              dom.addRange(range);
            }
            return false;
          }
          const id = noteOfHref(target?.closest?.("a")?.getAttribute("href"));
          if (!id) return false;
          event.preventDefault();
          setRefMenu({ id, left: Math.min(event.clientX, window.innerWidth - 184), top: event.clientY });
          return true;
        },
      },
      handleClick: (view, _pos, event) => {
        // Only a plain left click opens a link: a right click (or ⌃-click, the Mac's right click) is for the menu
        if (event.button !== 0 || event.ctrlKey) return false;
        // A click on an image opens Gerdr's lightbox (zoom, pan, ← → through the note's images), as in a chat. Selecting
        // it for cut / delete is still a right click, its ⋮⋮ handle or the arrow keys.
        if (event.target instanceof HTMLImageElement && view.dom.contains(event.target)) {
          const imgs = Array.from(view.dom.querySelectorAll("img"));
          const items = imgs.map((img) => {
            const raw = new URL(img.currentSrc || img.src, location.href);
            const file = raw.origin === location.origin && raw.pathname === "/api/fs/raw" ? raw.searchParams.get("path") : null;
            return { url: img.currentSrc || img.src, alt: img.alt || undefined, path: file ?? undefined };
          });
          openLightbox(items, imgs.indexOf(event.target), event.target);
          return true;
        }
        const a = (event.target as HTMLElement | null)?.closest?.("a");
        const href = a?.getAttribute("href");
        if (!href) return false;
        const id = noteOfHref(href);
        if (id) {
          openRef.current(id);
          return true;
        }
        if (/^https?:\/\//.test(href)) {
          window.open(href, "_blank", "noopener");
          return true;
        }
        return false;
      },
    },
  });

  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  useEffect(() => {
    if (!editor) return;
    onReady?.({ editor, focusStart: () => editor.chain().focus("start").run() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  if (!editor) return null;
  return (
    // Keys Gerdr has a meaning for that are the editor's while typing here (⌘D duplicate, ⌘K link, ⌘E code, ⌘S save;
    // core commands.ts data-own-keys): the page's own ⌘S is listed again, this being the nearest such element
    <div className="relative" ref={root} data-own-keys="meta+s ctrl+s meta+d ctrl+d meta+k ctrl+k meta+e ctrl+e meta+shift+arrowup meta+shift+arrowdown">
      <BlockHandle editor={editor} />
      <EditorContent editor={editor} className="gerdr-editor note-editor" />
      {refMenu && <PageMenu id={refMenu.id} at={{ left: refMenu.left, top: refMenu.top }} onClose={() => setRefMenu(null)} onOpen={(id) => open.current(id)} onRemoved={() => {}} />}
      {/* The space under the text, as in Notion: a click there writes on a new empty line at the end (the last one
          when it is empty already), instead of only reaching the end of the last line */}
      <div
        className="h-12 cursor-text"
        onMouseDown={(e) => {
          e.preventDefault();
          const last = editor.state.doc.lastChild;
          if (last?.type.name === "paragraph" && !last.content.size) editor.chain().focus("end").run();
          else editor.chain().insertContentAt(editor.state.doc.content.size, { type: "paragraph" }).focus("end").run();
        }}
      />
      <SelectionBar editor={editor} host={root} />
      {menu && <Menu state={menu} host={root} onHover={(i) => show({ ...menu, index: i })} />}
    </div>
  );
}

/** A rectangle Radix's popper can hang a popover from (a caret, a selection): its virtualRef. */
const virtualAt = (rect: () => DOMRect | null) => ({ current: { getBoundingClientRect: () => rect() ?? new DOMRect() } });

/**
 * The / and [[ menus under the caret, in Gerdr's popover (@gerdr/chat/ui: its look and opening animation; it flips
 * above the caret near the window's bottom). The typing stays in the editor: the suggestion plugin moves and picks
 * (↑↓ Enter), closes it (Esc, the caret leaving), and an item's pick runs its command (which removes the typed /query).
 */
function Menu({ state, onHover }: { state: MenuState; host: React.RefObject<HTMLDivElement | null>; onHover: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const rect = useRef(state.rect);
  rect.current = state.rect;
  const anchor = useMemo(() => virtualAt(() => rect.current ?? null), []);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>(`[data-i="${state.index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [state.index]);
  return (
    <Popover open>
      <PopoverAnchor virtualRef={anchor as never} />
      <PopoverContent
        ref={box}
        side="bottom"
        align="start"
        sideOffset={6}
        updatePositionStrategy="always"
        className="max-h-80 w-64 overflow-y-auto p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
      >
        <div className="px-2 pt-1 pb-1 text-[11px] text-muted-foreground">{state.kind === "slash" ? "块" : "链接到页面"}</div>
        {!state.items.length && <div className="px-2 py-1.5 text-[12px] text-muted-foreground">{state.kind === "slash" ? "没有这种块" : "没有这样的页面"}</div>}
        {state.items.map((it, i) => (
          <button
            key={it.key}
            data-i={i}
            type="button"
            onMouseEnter={() => onHover(i)}
            onClick={it.pick}
            className={clsx("flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-[13px]", i === state.index && "bg-accent")}
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-sm border bg-background text-muted-foreground">{it.icon}</span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.hint && <span className="shrink-0 text-[11px] text-muted-foreground">{it.hint}</span>}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

// ---- the block handle ----

/** The top-level block at height y (client coordinates), or null. */
function blockAt(editor: Editor, y: number): HTMLElement | null {
  const root = editor.view.dom as HTMLElement;
  let best: HTMLElement | null = null;
  for (const el of Array.from(root.children) as HTMLElement[]) {
    const r = el.getBoundingClientRect();
    if (y >= r.top - 4 && y <= r.bottom + 4) return el;
    if (r.top > y) break;
    best = el;
  }
  return best && y - best.getBoundingClientRect().bottom < 12 ? best : null;
}

/** The position before top-level block element `el`. */
function blockPos(editor: Editor, el: HTMLElement): number | null {
  try {
    const p = editor.view.posAtDOM(el, 0);
    const $p = editor.state.doc.resolve(p);
    return $p.depth === 0 ? p : $p.before(1);
  } catch {
    return null;
  }
}

function BlockHandle({ editor }: { editor: Editor }) {
  const [hover, setHover] = useState<{ el: HTMLElement; top: number } | null>(null);
  const [menuAt, setMenuAt] = useState<{ pos: number; top: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = wrap.current?.parentElement;
    if (!host) return;
    const move = (e: MouseEvent) => {
      if (menuAt || e.buttons) return;
      const el = blockAt(editor, e.clientY);
      if (!el) return setHover(null);
      const hr = host.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
      setHover({ el, top: r.top - hr.top + Math.max(0, (Math.min(lh, r.height) - 24) / 2) });
    };
    const leave = () => !menuAt && setHover(null);
    host.addEventListener("mousemove", move);
    host.addEventListener("mouseleave", leave);
    return () => {
      host.removeEventListener("mousemove", move);
      host.removeEventListener("mouseleave", leave);
    };
  }, [editor, menuAt]);

  const add = () => {
    if (!hover) return;
    const pos = blockPos(editor, hover.el);
    if (pos == null) return;
    const node = editor.state.doc.nodeAt(pos);
    if (!node) return;
    const at = pos + node.nodeSize;
    // An empty paragraph: type / in it. Otherwise a new paragraph below with / in it, opening the menu
    if (node.type.name === "paragraph" && !node.textContent) editor.chain().focus().setTextSelection(pos + 1).insertContent("/").run();
    else editor.chain().focus().insertContentAt(at, { type: "paragraph" }).setTextSelection(at + 1).insertContent("/").run();
  };

  // A block dragged by its handle is dropped by us, anywhere in the editor's box: between the blocks nearest the
  // pointer's height, the pointer over the margin on the left or the space under the last block included (the text's
  // own drop only took the pointer over the text: the person, 2026-12-14 录屏, 拖到最后、鼠标在左侧也要能放)
  const dragging = useRef<number | null>(null);
  const [line, setLine] = useState<number | null>(null);
  useEffect(() => {
    const host = wrap.current?.parentElement;
    if (!host) return;
    const slot = (y: number) => {
      const kids = Array.from((editor.view.dom as HTMLElement).children) as HTMLElement[];
      const hr = host.getBoundingClientRect();
      for (let i = 0; i < kids.length; i++) {
        const r = kids[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) return { i, top: r.top - hr.top - 2 };
      }
      const last = kids[kids.length - 1];
      return { i: kids.length, top: last ? last.getBoundingClientRect().bottom - hr.top + 1 : 0 };
    };
    const over = (e: DragEvent) => {
      if (dragging.current == null) return;
      e.preventDefault();
      e.stopPropagation(); // not the text's drop cursor too
      setLine(slot(e.clientY).top);
    };
    const drop = (e: DragEvent) => {
      const from = dragging.current;
      if (from == null) return;
      e.preventDefault();
      e.stopPropagation(); // the text doesn't drop it a second time
      dragging.current = null;
      setLine(null);
      const { state, view } = editor;
      const node = state.doc.nodeAt(from);
      if (!node) return;
      const { i } = slot(e.clientY);
      const kids = Array.from((view.dom as HTMLElement).children) as HTMLElement[];
      const at = i < kids.length ? blockPos(editor, kids[i]) : state.doc.content.size;
      (view as unknown as { dragging: unknown }).dragging = null;
      if (at == null || (at >= from && at <= from + node.nodeSize)) return;
      const tr = state.tr.delete(from, from + node.nodeSize);
      const to = at > from ? at - node.nodeSize : at;
      tr.insert(to, node);
      tr.setSelection(NodeSelection.create(tr.doc, to));
      view.dispatch(tr.scrollIntoView());
      view.focus();
    };
    const end = () => ((dragging.current = null), setLine(null));
    host.addEventListener("dragover", over, true);
    host.addEventListener("drop", drop, true);
    window.addEventListener("dragend", end);
    return () => {
      host.removeEventListener("dragover", over, true);
      host.removeEventListener("drop", drop, true);
      window.removeEventListener("dragend", end);
    };
  }, [editor]);

  const dragStart = (e: React.DragEvent) => {
    if (!hover) return;
    const pos = blockPos(editor, hover.el);
    if (pos == null) return;
    dragging.current = pos;
    editor.commands.setNodeSelection(pos);
    const slice = editor.state.selection.content();
    (editor.view as unknown as { dragging: unknown }).dragging = { slice, move: true };
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", hover.el.textContent ?? "");
    e.dataTransfer.setDragImage(hover.el, 0, 0);
  };

  const openMenu = () => {
    if (!hover) return;
    const pos = blockPos(editor, hover.el);
    if (pos == null) return;
    editor.commands.setNodeSelection(pos);
    setMenuAt({ pos, top: hover.top + 26 });
  };

  return (
    <div ref={wrap}>
      {/* The margin left of the text counts as the editor: the pointer on its way to + / ⋮⋮ (outside the text's box)
          crossed a gap there and the handle hid before it could be clicked (the person, 2026-12-14) */}
      <div className="absolute top-0 bottom-0 -left-[60px] w-[60px]" />
      {hover && (
        <div className="note-handle absolute -left-[52px] z-10 flex items-center" style={{ top: hover.top }}>
          <button type="button" title="在下面加一块" onMouseDown={(e) => e.preventDefault()} onClick={add} className="flex size-6 items-center justify-center rounded-sm text-muted-foreground/70 hover:bg-accent hover:text-foreground">
            <Plus className="size-4" />
          </button>
          <button
            type="button"
            title="拖动移动，点击打开菜单"
            draggable
            onDragStart={dragStart}
            onDragEnd={() => setHover(null)}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={openMenu}
            className="flex h-6 w-5 cursor-grab items-center justify-center rounded-sm text-muted-foreground/70 hover:bg-accent hover:text-foreground active:cursor-grabbing"
          >
            <GripVertical className="size-4" />
          </button>
        </div>
      )}
      {line != null && <div className="pointer-events-none absolute right-0 left-0 z-10 h-0.5 rounded-full bg-brand" style={{ top: line }} />}
      {menuAt && <BlockMenu editor={editor} pos={menuAt.pos} top={menuAt.top} onClose={() => (setMenuAt(null), setHover(null))} />}
    </div>
  );
}

/**
 * A block's menu (a click on its ⋮⋮): Gerdr's dropdown menu (@gerdr/chat/ui), hanging from the handle. Mounted while
 * open; closed, it plays its closing animation before telling onClose.
 */
function BlockMenu({ editor, pos, top, onClose }: { editor: Editor; pos: number; top: number; onClose: () => void }) {
  const [open, setOpen] = useState(true);
  const close = () => {
    setOpen(false);
    setTimeout(onClose, LEAVE_MS);
  };
  const node = editor.state.doc.nodeAt(pos);
  const turn = (f: (c: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => f(editor.chain().focus().setTextSelection(pos + 1)).run();
  const textual = node && ["paragraph", "heading"].includes(node.type.name);
  const row = (label: string, icon: ReactNode, run: () => void, danger?: boolean) => (
    <DropdownMenuItem variant={danger ? "destructive" : "default"} onSelect={run} className="text-[13px]">
      {icon}
      {label}
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu open={open} onOpenChange={(o) => !o && close()} modal={false}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none absolute -left-[32px] size-0" style={{ top: top - 2 }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52" onCloseAutoFocus={(e) => e.preventDefault()}>
        {row("删除", <Trash2 className={ic} />, () => editor.chain().focus().setNodeSelection(pos).deleteSelection().run(), true)}
        {row("复制一份", <Copy className={ic} />, () => {
          if (node) editor.chain().focus().insertContentAt(pos + node.nodeSize, node.toJSON()).run();
        })}
        {textual && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="py-1 text-[11px] font-normal text-muted-foreground">转成</DropdownMenuLabel>
            {row("正文", <Type className={ic} />, () => turn((c) => c.setParagraph()))}
            {row("标题 1", <Heading1 className={ic} />, () => turn((c) => c.setHeading({ level: 1 })))}
            {row("标题 2", <Heading2 className={ic} />, () => turn((c) => c.setHeading({ level: 2 })))}
            {row("标题 3", <Heading3 className={ic} />, () => turn((c) => c.setHeading({ level: 3 })))}
            {row("无序列表", <List className={ic} />, () => turn((c) => c.toggleBulletList()))}
            {row("待办", <ListChecks className={ic} />, () => turn((c) => c.toggleTaskList()))}
            {row("引用", <Quote className={ic} />, () => turn((c) => c.toggleBlockquote()))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---- the selection bar ----

/**
 * The format bar over selected text, in Gerdr's popover (@gerdr/chat/ui): it hangs over the selection (under it when
 * there's no room above) and comes and goes with Gerdr's animation. Focus stays in the text.
 */
function SelectionBar({ editor }: { editor: Editor; host: React.RefObject<HTMLDivElement | null> }) {
  // During a backwards drag the bar would appear directly under the pointer, covering the previous line.
  const [selecting, setSelecting] = useState(false);
  useEffect(() => {
    const dom = editor.view.dom;
    let frame = 0;
    let pressed = false;
    const start = (e: PointerEvent) => {
      if (e.button !== 0) return;
      cancelAnimationFrame(frame);
      pressed = true;
      setSelecting(true);
    };
    const end = () => {
      if (!pressed) return;
      pressed = false;
      // Clicking inside a selection collapses it on mouseup, after pointerup. Don't reopen on the old range.
      frame = requestAnimationFrame(() => setSelecting(false));
    };
    dom.addEventListener("pointerdown", start, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("blur", end);
    return () => {
      cancelAnimationFrame(frame);
      dom.removeEventListener("pointerdown", start, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", end);
    };
  }, [editor]);
  const { selection, doc } = editor.state;
  const { from, to, empty } = selection;
  // Class names are minified in production. A block, an atom or just a paragraph break has no text to format.
  // The native range can already be collapsed while ProseMirror is still waiting for selectionchange.
  const isText = !selecting && editor.isFocused && !empty && !(selection instanceof NodeSelection)
    && !editor.view.dom.ownerDocument.getSelection()?.isCollapsed && !!doc.textBetween(from, to).trim();
  const sel = useRef({ from, to });
  if (isText) sel.current = { from, to };
  const anchor = useMemo(
    () =>
      virtualAt(() => {
        try {
          const a = editor.view.coordsAtPos(sel.current.from);
          const b = editor.view.coordsAtPos(sel.current.to);
          const top = Math.min(a.top, b.top);
          const left = Math.min(a.left, b.left);
          return new DOMRect(left, top, Math.max(a.left, b.left) - left || 1, Math.max(a.bottom, b.bottom) - top);
        } catch {
          return null;
        }
      }),
    [editor],
  );
  const c = () => editor.chain().focus();
  const items = [
    { k: "b", icon: Bold, on: editor.isActive("bold"), run: () => c().toggleBold().run(), t: "粗体" },
    { k: "i", icon: Italic, on: editor.isActive("italic"), run: () => c().toggleItalic().run(), t: "斜体" },
    { k: "s", icon: Strikethrough, on: editor.isActive("strike"), run: () => c().toggleStrike().run(), t: "删除线" },
    { k: "c", icon: Code, on: editor.isActive("code"), run: () => c().toggleCode().run(), t: "行内代码" },
    {
      k: "l",
      icon: Link2,
      on: editor.isActive("link"),
      t: "链接",
      run: () => {
        if (editor.isActive("link")) return c().unsetLink().run();
        void promptDialog({ title: "加链接", body: "链接到另一篇笔记用 [[", placeholder: "https://…" }).then((href) => href && c().setLink({ href }).run());
      },
    },
  ];
  return (
    <Popover open={isText}>
      <PopoverAnchor virtualRef={anchor as never} />
      <PopoverContent
        side="top"
        sideOffset={8}
        updatePositionStrategy="always"
        className="flex w-auto items-center gap-0.5 p-0.5"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
      >
        {items.map(({ k, icon: Icon, on, run, t }) => (
          <button key={k} type="button" title={t} onClick={run} className={clsx("flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground", on && "bg-accent text-foreground")}>
            <Icon className="size-4" />
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
