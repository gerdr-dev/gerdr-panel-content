// Types and small hooks over the panel's local functions (local/contents.ts …). Pages only draw.

import { useCallback, useEffect, useRef, useState } from "react";
import { usePanelChange } from "@gerdr/core";
import { run } from "./gerdr";

export type Status = "draft" | "ready" | "published";
export const STATUS_LABEL: Record<Status, string> = { draft: "草稿", ready: "待发", published: "已发" };
export const STATUS_TONE: Record<Status, string> = { draft: "text-muted-foreground", ready: "text-warn", published: "text-ok" };

export type Post = { id: string; platform: string; url?: string; title?: string; note?: string; at: number };
export type Content = {
  id: string;
  title: string;
  status: Status;
  source?: string;
  session?: string;
  sessions?: string[];
  fresh?: boolean;
  posts?: Post[];
  createdAt: number;
  updatedAt: number;
  folder: string;
  /** Its page in the 内容 tree (n19). */
  page: string;
};
export type Preset = { id: string; label: string; note: string; mode: "here" | "new" };

// The last result of each call (function + input), for this page's life: a page opened again (another note, back to
// one) draws what it had at once instead of a loading state, and the fresh result replaces it a moment later
const cache = new Map<string, unknown>();

/** Calls a function and keeps its result, again whenever the panel's data changes (a button, an agent's tool call). */
export function useRun<T>(fn: string, input?: unknown, watch = "user/data", paused = false) {
  const key = JSON.stringify(input ?? null);
  const ck = `${fn}\n${key}`;
  const [got, setGot] = useState<{ ck: string; data?: T }>(() => ({ ck, data: cache.get(ck) as T | undefined }));
  const data = got.ck === ck ? got.data : (cache.get(ck) as T | undefined);
  const setData = (d: T) => (cache.set(ck, d), setGot({ ck, data: d }));
  const [error, setError] = useState<string>();
  const v = usePanelChange(watch);
  // Ignore reads superseded by a refresh or a pause, including their errors. Resuming reads once from disk.
  const request = useRef(0);
  const load = useCallback(
    () => {
      const seq = ++request.current;
      return run<T>(fn, input).then(
        (d) => {
          if (seq !== request.current) return;
          setData(d);
          setError(undefined);
        },
        (e) => {
          if (seq === request.current) setError(e.message);
        },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fn, key],
  );
  useEffect(() => {
    if (paused) return;
    void load();
    return () => { request.current++; };
  }, [load, v, paused]);
  return { data, error, reload: load };
}

export function ago(ms: number) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "刚刚";
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} 天前`;
  const d = new Date(ms);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export type FavStatus = "saved" | "analyzing" | "done" | "failed";
export const FAV_LABEL: Record<FavStatus, string> = { saved: "已收藏", analyzing: "整理中", done: "已拆解", failed: "整理未完成" };
export const FAV_TONE: Record<FavStatus, string> = { saved: "text-muted-foreground", analyzing: "text-brand", done: "text-ok", failed: "text-bad" };
export type Favorite = {
  id: string;
  title: string;
  url?: string;
  text: string;
  status: FavStatus;
  summary?: string;
  tags?: string[];
  session?: string;
  sessions?: string[];
  fresh?: boolean;
  from?: { panel?: string; session?: string; task?: string; label?: string };
  createdAt: number;
  updatedAt: number;
  folder: string;
};
