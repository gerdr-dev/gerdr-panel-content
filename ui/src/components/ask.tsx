// The panel's own confirm / prompt boxes, in place of the browser's window.confirm / window.prompt (which look like
// the system's and block the page). Call confirmDialog / promptDialog from anywhere; <AskHost /> (in layout.tsx) draws
// the one open.

import { useEffect, useRef, useState } from "react";
import { Dialog, inputCls } from "./Dialog";
import { Button } from "./Button";

type Req =
  | { kind: "confirm"; title: string; body?: string; ok?: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: "prompt"; title: string; body?: string; ok?: string; value?: string; placeholder?: string; resolve: (v: string | null) => void };

let show: ((r: Req | null) => void) | null = null;
let pending: Req | null = null;

function open(r: Req) {
  if (show) show(r);
  else pending = r;
}

/** Asks yes / no: true when confirmed. danger: the button is red (deleting). */
export function confirmDialog(o: { title: string; body?: string; ok?: string; danger?: boolean }) {
  return new Promise<boolean>((resolve) => open({ kind: "confirm", ...o, resolve }));
}

/** Asks for a line of text: the text, or null when cancelled. */
export function promptDialog(o: { title: string; body?: string; ok?: string; value?: string; placeholder?: string }) {
  return new Promise<string | null>((resolve) => open({ kind: "prompt", ...o, resolve }));
}

export function AskHost() {
  const [req, setReq] = useState<Req | null>(null);
  useEffect(() => {
    show = setReq;
    if (pending) setReq(pending), (pending = null);
    return () => {
      show = null;
    };
  }, []);
  if (!req) return null;
  return <AskBox key={Math.random()} req={req} onDone={() => setReq(null)} />;
}

function AskBox({ req, onDone }: { req: Req; onDone: () => void }) {
  const [text, setText] = useState(req.kind === "prompt" ? (req.value ?? "") : "");
  const input = useRef<HTMLInputElement>(null);
  const okBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (req.kind === "prompt") input.current?.select();
    else okBtn.current?.focus();
  }, [req.kind]);
  const finish = (ok: boolean) => {
    if (req.kind === "confirm") req.resolve(ok);
    else req.resolve(ok ? text.trim() || null : null);
    onDone();
  };
  return (
    <Dialog title={req.title} onClose={() => finish(false)} whole>
      {req.body && <p className="mb-3 text-[13px] text-muted-foreground">{req.body}</p>}
      {req.kind === "prompt" && (
        <input
          ref={input}
          className={inputCls}
          value={text}
          placeholder={req.placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && finish(true)}
        />
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => finish(false)}>
          取消
        </Button>
        <Button
          ref={okBtn}
          onClick={() => finish(true)}
          className={req.kind === "confirm" && req.danger ? "bg-bad text-white hover:bg-bad/90" : undefined}
        >
          {req.ok ?? (req.kind === "confirm" && req.danger ? "删除" : "确定")}
        </Button>
      </div>
    </Dialog>
  );
}
