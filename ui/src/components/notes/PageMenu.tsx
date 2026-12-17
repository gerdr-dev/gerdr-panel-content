// A page's menu (its ⋯ in the tree and on the page, a right click on a row or a link): a page under it, its link, a
// copy, delete. Gerdr's own dropdown menu (@gerdr/chat/ui): its look, keyboard and open / close animation.

import { useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Link2, Plus, Trash2 } from "lucide-react";
import { toast } from "@gerdr/core";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@gerdr/chat/ui/dropdown-menu";
import { run } from "../../lib/gerdr";
import { copyNoteLink, type Note } from "../../lib/notes";
import { confirmDialog } from "../ask";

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
  work,
}: {
  id: string;
  /** The page has a folder of its own (a content, a favourite): deleting it takes the folder too. */
  work?: boolean;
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
  const remove = async () => {
    const yes = await confirmDialog({
      title: "删掉这页？",
      body: work ? "这页带着一个文件夹（稿子、图、视频、拆解）：文件夹和下面的页面也一起删，都会进系统废纸篓。" : "它下面的页面也一起删，都会进系统废纸篓。",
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
