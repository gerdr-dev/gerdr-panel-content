// A text field with the panel's own suggestion list (in place of <datalist>, which the browser draws as a system
// dropdown): typed text filters the options, ↑↓ moves, Enter picks (or takes what's typed), Esc closes. The list is
// Gerdr's own popover (@gerdr/chat/ui): its look and open / close animation; the typing stays in the field.

import { useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Plus } from "lucide-react";
import { Popover, PopoverAnchor, PopoverContent } from "@gerdr/chat/ui/popover";

export function Combo({
  value,
  onChange,
  onPick,
  options,
  placeholder,
  className,
  keepOpen,
  onKeyDown,
  onBlur,
}: {
  value: string;
  onChange: (v: string) => void;
  /** An option picked or Enter on what's typed. */
  onPick: (v: string) => void;
  options: string[];
  placeholder?: string;
  className?: string;
  /** Stay open after a pick (adding several tags). */
  keepOpen?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const q = value.trim().toLowerCase();
  const items = useMemo(() => {
    const list = options.filter((o) => !q || o.toLowerCase().includes(q)).slice(0, 8);
    return q && !options.some((o) => o.toLowerCase() === q) ? [...list, `\u0000${value.trim()}`] : list;
  }, [options, q, value]);
  const pick = (v: string) => {
    onPick(v.replace(/^\u0000/, ""));
    setI(0);
    if (!keepOpen) {
      setOpen(false);
      input.current?.blur();
    }
  };
  return (
    <Popover open={open && items.length > 0} onOpenChange={(o) => !o && setOpen(false)}>
    <div className="relative min-w-24 flex-1">
      <PopoverAnchor asChild>
      <input
        ref={input}
        value={value}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => (onChange(e.target.value), setOpen(true), setI(0))}
        onBlur={() => {
          setOpen(false);
          onBlur?.();
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown") return e.preventDefault(), setOpen(true), setI((x) => Math.min(x + 1, items.length - 1));
          if (e.key === "ArrowUp") return e.preventDefault(), setI((x) => Math.max(x - 1, 0));
          if (e.key === "Escape") return setOpen(false), onChange(""), setTimeout(() => input.current?.blur());
          if (e.key === "Enter") {
            e.preventDefault();
            if (open && items[i]) return pick(items[i]);
            if (value.trim()) return pick(value.trim());
          }
          onKeyDown?.(e);
        }}
        className={clsx("h-7 w-full rounded-md bg-transparent px-1.5 outline-none placeholder:text-muted-foreground/50 hover:bg-accent/60 focus:bg-accent/60", className)}
      />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="max-h-64 w-56 overflow-y-auto p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.target === input.current && e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
      >
          {items.map((o, k) => {
            const fresh = o.startsWith("\u0000");
            return (
              <button
                key={o}
                type="button"
                onMouseEnter={() => setI(k)}
                onClick={() => pick(o)}
                className={clsx("flex w-full items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-[13px]", k === i && "bg-accent")}
              >
                {fresh && <Plus className="size-3.5 text-muted-foreground" />}
                <span className="truncate">{fresh ? `新建「${o.slice(1)}」` : o}</span>
              </button>
            );
          })}
      </PopoverContent>
    </div>
    </Popover>
  );
}
