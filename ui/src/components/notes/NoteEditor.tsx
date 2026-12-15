/**
 * A note page's text: Gerdr's own Markdown editor (@gerdr/core MarkdownEditor, the one the artifacts folder edits .md
 * files with: `/` menu, block handle, selection bar, pasted images, lightbox, Notion's keys), plus what is the notes'
 * own:
 * - `[[` links another page (written as [title](n7.md), which works in any Markdown viewer too), drawn as a page block
 *   that always shows the page's current title;
 * - `/` 子页面 makes a page under this one and opens it, `/` 链接到页面 types [[ (⌘⌥9: a subpage too);
 * - a page's file path pasted as plain text becomes a link to it;
 * - a click on a page block opens it, a right click its menu (copy its link, a page under it, delete…).
 *
 * One editor for both, so they behave the same (the person, 2026-12-15: 「我们是不是有多个富文本编辑器…需要规整一下」).
 * The page blocks are tiptap nodes made here: everything tiptap comes from @tiptap/react and the extension packages at
 * Gerdr's version (3.31.3), never @tiptap/core directly: a second copy of core under another URL breaks it.
 */
import { Node as TNode, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { FileText, Link2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MarkdownEditor, toast, type EditorMenu, type EditorMenuItem } from "@gerdr/core";
import { noteOfHref, noteOfPath, untitled, type NoteMeta } from "../../lib/notes";
import { PageMenu } from "./PageMenu";

const ic = "size-4";

/** A page link as the editor inserts it: one block (pageRef) showing the page's title, not text to type in. */
const pageRef = (n: { id: string; title?: string }) => ({ type: "pageRef", attrs: { id: n.id, title: n.title ?? "" } });

const match = (q: string, ...hay: (string | undefined)[]) => {
  const s = q.trim().toLowerCase();
  return !s || hay.some((h) => h?.toLowerCase().includes(s));
};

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
  const selfId = useRef(self);
  selfId.current = self;
  const open = useRef(onOpenNote);
  open.current = onOpenNote;
  const sub = useRef(onSubpage);
  sub.current = onSubpage;
  const pageList = useRef(pages);
  pageList.current = pages;
  // A page link clicked: open it, or say it was deleted
  const openRef = useRef((id: string) => {
    if (pageList.current.length && !pageList.current.some((p) => p.id === id) && id !== selfId.current) toast("这页已经删了");
    else open.current(id);
  });
  const [refMenu, setRefMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  // Page blocks redraw their titles when the page list changes (a page renamed here, elsewhere, by an agent)
  const refViews = useMemo(() => new Set<() => void>(), []);
  useEffect(() => refViews.forEach((d) => d()), [pages, refViews]);

  // Made once: the editor reads its extensions, menus and blocks when it is made (the functions read refs)
  const own = useMemo(() => {
    const subpage = (e: Editor, r: { from: number; to: number }) => {
      e.chain().focus().deleteRange(r).run();
      void sub.current().then((n) => {
        if (!n) return;
        e.chain()
          .focus()
          .insertContent([{ type: "paragraph", content: [pageRef(n)] }])
          .run();
        // Straight into the new page, as Notion does (the link above is saved first: onOpenNote flushes)
        open.current(n.id);
      });
    };
    const blocks: EditorMenuItem[] = [
      { key: "subpage", label: "子页面", hint: "新建", icon: <FileText className={ic} />, words: "page subpage yemian zi", run: subpage },
      {
        key: "link",
        label: "链接到页面",
        hint: "[[",
        icon: <Link2 className={ic} />,
        words: "link page mention lianjie",
        run: (e, r) => e.chain().focus().deleteRange(r).insertContent("[[").run(),
      },
    ];
    const menus: EditorMenu[] = [
      {
        char: "[[",
        title: "链接到页面",
        empty: "没有这样的页面",
        allowSpaces: true,
        items: (query) =>
          pageList.current
            .filter((n) => match(query, n.title, n.description, n.type))
            .slice(0, 12)
            .map((n) => ({
              key: n.id,
              label: untitled(n),
              hint: n.type,
              icon: n.icon ? <span className="w-4 text-center leading-none">{n.icon}</span> : <FileText className={ic} />,
              run: (e, r) =>
                e
                  .chain()
                  .focus()
                  .deleteRange(r)
                  .insertContent([pageRef(n), { type: "text", text: " " }])
                  .run(),
            })),
      },
    ];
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
      renderMarkdown: (node: { attrs?: Record<string, string> }) =>
        `[${titleOf(node.attrs?.id ?? "", node.attrs?.title ?? "").replace(/([\\[\]])/g, "\\$1")}](${node.attrs?.id}.md)`,
      addNodeView:
        () =>
        ({ node, getPos, editor: ed }) => {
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
          // the page was deleted). Opening is onLinkClick's, as for any page link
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
    return {
      blocks,
      menus,
      extensions: [PageRef],
      keys: { "Mod-Alt-9": (e: Editor) => (subpage(e, { from: e.state.selection.from, to: e.state.selection.from }), true) },
    };
  }, [refViews]);

  return (
    <>
      <MarkdownEditor
        className="note-editor"
        path={path}
        value={value}
        onChange={onChange}
        onReady={(api) => onReady?.({ editor: api.editor, focusStart: api.focusStart })}
        placeholder="输入文字，或按 / 选择块，[[ 链接页面"
        extensions={own.extensions}
        blocks={own.blocks}
        menus={own.menus}
        keys={own.keys}
        // A link to a page reads as a page block
        readLink={(link) => {
          const id = noteOfHref(link.href);
          return id ? pageRef({ id, title: link.text ?? "" }) : null;
        }}
        // A page's file path pasted as plain text (copied from a chat, Finder, a terminal) becomes a link to that page;
        // 复制链接 also puts the link itself (text/html), which the editor pastes as it is
        onPaste={(editor, event) => {
          const data = event.clipboardData;
          if (!data || data.getData("text/html")) return false;
          const id = noteOfPath(data.getData("text/plain"));
          const n = id ? pageList.current.find((p) => p.id === id) : undefined;
          if (!n) return false;
          editor
            .chain()
            .focus()
            .insertContent([pageRef(n), { type: "text", text: " " }])
            .run();
          return true;
        }}
        onLinkClick={(href) => {
          const id = noteOfHref(href);
          if (!id) return false;
          openRef.current(id);
          return true;
        }}
        // Right click on a page block: that page's menu (copy its link, a page under it, delete…)
        onContextMenu={(event) => {
          const id = noteOfHref((event.target as HTMLElement | null)?.closest?.("a")?.getAttribute("href"));
          if (!id) return false;
          event.preventDefault();
          setRefMenu({ id, left: Math.min(event.clientX, window.innerWidth - 184), top: event.clientY });
          return true;
        }}
      />
      {refMenu && <PageMenu id={refMenu.id} at={{ left: refMenu.left, top: refMenu.top }} onClose={() => setRefMenu(null)} onOpen={(id) => open.current(id)} onRemoved={() => {}} />}
    </>
  );
}
