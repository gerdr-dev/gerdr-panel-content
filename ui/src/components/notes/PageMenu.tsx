// A page's menu (its ⋯ in the tree and on the page, a right click on a row or a link): its conversation, a page
// under it, its link, a copy, delete. Gerdr's own dropdown menu (@gerdr/chat/ui): its look, keyboard and open / close animation.

import { useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Link2, MessageSquare, Plus, Trash2 } from "lucide-react";
import { toast } from "@gerdr/core";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@gerdr/chat/ui/dropdown-menu";
import { run } from "../../lib/gerdr";
import { copyNoteLink, type Note } from "../../lib/notes";
import { confirmDialog } from "../ask";
import { useShowChat } from "./Work";

/** How long a menu's or dialog's closing animation runs before whoever opened it unmounts it (Gerdr's: ~150ms). */
export const LEAVE_MS = 160;

/**
 * Mounted while open (the callers' `{menu && <PageMenu …/>}`): it opens at once and, closed, plays its closing
 * animation before telling onClose. at: hangs from that point of the window (a right click; a list that clips what
 * overflows it); else from under where it's placed (the page's ⋯), right-aligned.
 */
export function PageMenu({
  id,
  onClose,
  onOpen,
  onRemoved,
  at,
  folder,
  here,
}: {
  id: string;
  /** The page has files: deleting it takes its folder too. */
  folder?: boolean;
  /** The menu is the open page's own. */
  here?: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
  onRemoved: () => void;
  at?: { left: number; top: number };
}) {
  const [open, setOpen] = useState(true);
  const change = (o: boolean) => {
    if (o) return;
    setOpen(false);
    setTimeout(onClose, LEAVE_MS);
  };
  const showChat = useShowChat();
  // Any page has one, whether or not it shows its files (the person, 2026-12-24: 在所有的内容上点击三个点就能唤起). The page
  // opens first: the conversation goes beside the tab in front, and what is on screen is what the AI takes 「这篇」 to be.
  const talk = async () => {
    if (!here) onOpen(id);
    showChat((await run<{ session: string }>("work.chat", { id })).session);
  };
  const remove = async () => {
    const yes = await confirmDialog({
      title: "删掉这页？",
      body: folder ? "这页带着一个文件夹：文件夹、下面的页面和它们的文件夹也一起删，都会进系统废纸篓。" : "它的对话会关掉。它和下面的页面，连同 AI 给它们做的文件，都会进系统废纸篓。",
      danger: true,
    });
    if (!yes) return;
    await run("notes.remove", { id });
    onRemoved();
  };
  return (
    <DropdownMenu open={open} onOpenChange={change} modal={false}>
      {/* Nothing to see: only where the menu hangs from. A right click's point is in window coordinates, but a panel
          can sit under a transformed ancestor, which makes `fixed` relative to that ancestor and put the menu far
          from the cursor: that anchor hangs from document.body instead. */}
      {at ? (
        createPortal(
          <DropdownMenuTrigger asChild>
            <span aria-hidden className="pointer-events-none fixed size-0" style={at} />
          </DropdownMenuTrigger>,
          document.body,
        )
      ) : (
        <DropdownMenuTrigger asChild>
          <span aria-hidden className="pointer-events-none absolute top-full right-0 size-0" />
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent align={at ? "start" : "end"} className="w-44" onClick={(e) => e.stopPropagation()} onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem onSelect={() => void talk().catch((e) => toast.error(e.message))}>
          <MessageSquare className="size-3.5" />
          对话
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={async () => onOpen((await run<Note>("notes.save", { title: "", parent: id })).id)}>
          <Plus className="size-3.5" />
          新建子页面
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            copyNoteLink(id, (nid) => run<Note>("notes.get", { id: nid })).then(
              () => toast.success("已复制：粘到另一页里是链接，粘到对话里是文件路径"),
              (e) => toast.error(`没复制上：${e.message}`),
            )
          }
        >
          <Link2 className="size-3.5" />
          复制链接
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={async () => onOpen((await run<Note>("notes.duplicate", { id })).id)}>
          <Copy className="size-3.5" />
          复制一份
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => void remove().catch((e) => toast.error(e.message))}>
          <Trash2 className="size-3.5" />
          删除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
