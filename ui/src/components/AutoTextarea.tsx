import { useLayoutEffect, useRef } from "react";
import clsx from "clsx";

const NATIVE = CSS.supports("field-sizing: content");

/**
 * A textarea as tall as what's in it, between the caller's min-h and max-h. By field-sizing where the browser has it
 * (it follows a pane's resize too); measured elsewhere: on a phone without it a pasted link wrapped out of sight in a
 * one-line box (the person, 2026-12-17: 手机上粘贴东西进去之后，输入框太小了).
 */
export function AutoTextarea({ className, value, ...props }: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value"> & { value: string }) {
  const el = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const t = el.current;
    if (NATIVE || !t) return;
    t.style.height = "0";
    t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`;
  };
  useLayoutEffect(fit, [value]);
  // A new width wraps the text anew (a phone turned, a pane resized)
  useLayoutEffect(() => {
    const t = el.current;
    if (NATIVE || !t) return;
    let width = t.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (t.offsetWidth === width) return;
      width = t.offsetWidth;
      fit();
    });
    ro.observe(t);
    return () => ro.disconnect();
  }, []);
  return <textarea ref={el} value={value} className={clsx("field-sizing-content resize-none", className)} {...props} />;
}
