// A page's menu (its ⋯ in the tree and on the page): a page under it, its link, a copy, delete.

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Copy, Link2, Plus, Trash2 } from "lucide-react";
import { toast } from "@gerdr/core";
import clsx from "clsx";
import { run } from "../../lib/gerdr";
import { copyNoteLink, type Note } from "../../lib/notes";
import { confirmDialog } from "../ask";

/** at: drawn over everything at that point (from a list that clips what overflows it); else under its button. */
export function PageMenu({
  id,
  onClose,
  onOpen,
  onRemoved,
  className,
  at,
  work,
}: {
  id: string;
  /** The page is a content: deleting it takes its folder too. */
  work?: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
  onRemoved: () => void;
  className?: string;
  at?: { left: number; top: number };
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener("mousedown", off);
    return () => window.removeEventListener("mousedown", off);
  }, [onClose]);
  const item = (label: string, icon: React.ReactNode, f: () => void, danger?: boolean) => (
    <button
      onClick={() => {
        onClose();
        f();
      }}
      className={clsx("flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-[13px] hover:bg-accent", danger && "text-bad")}
    >
      {icon}
      {label}
    </button>
  );
  const box = (
    <div
      ref={ref}
      className={clsx("pop z-50 w-44 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg", at ? "fixed" : "absolute right-0 mt-1", className)}
      style={at}
      onClick={(e) => e.stopPropagation()}
    >
      {item("新建子页面", <Plus className="size-3.5" />, async () => onOpen((await run<Note>("notes.save", { title: "", parent: id })).id))}
      {item("复制链接", <Link2 className="size-3.5" />, () =>
        copyNoteLink(id, (nid) => run<Note>("notes.get", { id: nid })).then(
          () => toast.success("已复制：粘到另一页里是链接，粘到对话里是文件路径"),
          (e) => toast.error(`没复制上：${e.message}`),
        ),
      )}
      {item("复制一份", <Copy className="size-3.5" />, async () => onOpen((await run<Note>("notes.duplicate", { id })).id))}
      {item(
        "删除",
        <Trash2 className="size-3.5" />,
        async () => {
          if (!(await confirmDialog({
              title: "删掉这页？",
              body: work ? "这页带着一个文件夹（稿子、图、视频、拆解）：文件夹和下面的页面也一起删，都会进系统废纸篓。" : "它下面的页面也一起删，都会进系统废纸篓。",
              danger: true,
            }))) return;
          await run("notes.remove", { id });
          onRemoved();
        },
        true,
      )}
    </div>
  );
  return at ? createPortal(box, document.body) : box;
}
