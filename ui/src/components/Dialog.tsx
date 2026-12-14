import { useState } from "react";
import { X } from "lucide-react";
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from "@gerdr/chat/ui/alert-dialog";
import { LEAVE_MS } from "./notes/PageMenu";

/**
 * A dialog: Gerdr's own (@gerdr/chat/ui alert-dialog: its look and open / close animation), with a title row and its ×.
 * Closed by Esc or the ×. Mounted while open (the callers' `{x && <Dialog …/>}`): it plays its closing animation
 * before telling onClose. Portaled to the window, so it's over Code's list too (where the panel's own area is hidden).
 */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; whole?: boolean }) {
  const [open, setOpen] = useState(true);
  const close = () => {
    setOpen(false);
    setTimeout(onClose, LEAVE_MS);
  };
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && close()}>
      <AlertDialogContent className={`gap-0 bg-popover p-0 text-popover-foreground ${wide ? "sm:max-w-xl" : "sm:max-w-md"}`}>
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <AlertDialogTitle className="text-[14px] font-semibold">{title}</AlertDialogTitle>
          <button className="rounded-md p-1 text-muted-foreground hover:bg-accent" onClick={close} aria-label="关闭">
            <X className="size-4" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export const inputCls = "w-full rounded-md border bg-background px-2.5 py-1.5 text-[13px] outline-none focus:border-ring";
