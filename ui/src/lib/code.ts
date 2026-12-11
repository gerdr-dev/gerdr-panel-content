import * as core from "@gerdr/core";
import type { ReactNode } from "react";

// The panel is a Code of its own when Gerdr can (core CodeView list="replace"): Gerdr's panes, tabs and keys on the
// right, the list on the left ours — the contents on top, the conversations below (the person, 2026-12-10: "上半部分是
// 文章、下半部分是任务…不要那么重，应该就和 code 模式一样，一个单薄的 agent 对话就行了"). A content opens as a pane
// beside the list (its page, core useOpenPage), a conversation as Code's own pane.
// Through the namespace: a Gerdr without these hooks gets the panel's old screen (layout.tsx), not a page that fails to load.

/** A pane of the panel's own Code (core CodeRowInfo). `page`: one of this panel's pages in a pane (a content). */
export type CodeRowInfo = {
  pane: string;
  kind: "session" | "terminal" | "file" | "browser" | "subagent" | "page" | "new";
  session?: string;
  current: boolean;
  owner?: string;
  page?: { key: string; path: string; title?: string };
};
type StartOpts = { agent: string; cwd: string; mode?: string; continueFrom?: string; fork?: boolean; forkText?: boolean; forkBefore?: string };
type Core = {
  CodeView?: (props: { sidebar?: ReactNode; list?: "add" | "replace" }) => ReactNode;
  CodeRow?: (props: { pane?: string; session?: string; current?: boolean }) => ReactNode;
  useCodeRows?: () => CodeRowInfo[];
  newCodeTab?: (opts?: { cwd?: string }) => void;
  showInCodeView?: (session: string, replace?: string, opts?: { beside?: boolean }) => void;
  useCodeDirs?: (dirs: { path: string; name?: string; default?: boolean }[]) => void;
  useCodeStart?: (fn: (o: StartOpts) => Promise<string>) => void;
  useCodeOrder?: (sessions: string[]) => void;
  useCodeOverview?: (sessions: string[]) => void;
  useCodeNoun?: (noun: string) => void;
  usePageTitle?: (title: string | undefined) => void;
  Stack?: (props: { id?: string; className?: string; children: ReactNode }) => ReactNode;
  Section?: (props: { id: string; title?: string; icon?: ReactNode; height?: number; folded?: boolean; actions?: ReactNode; children?: ReactNode }) => ReactNode;
  BotGroups?: (props: { panel: string; className?: string }) => ReactNode;
};
const c = core as unknown as Core;

// All of it or nothing: the list is ours to draw, and a content opens beside it only with useOpenPage and page panes
// (CodeRowInfo.page, 2026-12-10)
export const canHostCode = !!c.CodeView && !!c.CodeRow && !!c.useCodeRows && !!c.showInCodeView && !!c.useCodeStart && !!c.usePageTitle;
export const CodeView = c.CodeView!;
export const CodeRow = c.CodeRow!;
export const useCodeRows = c.useCodeRows ?? (() => []);
export const newCodeTab = (opts?: { cwd?: string }) => c.newCodeTab?.(opts);
export const showInCodeView = (session: string, opts?: { beside?: boolean }) => c.showInCodeView?.(session, undefined, opts);
export const useCodeDirs = c.useCodeDirs ?? (() => {});
export const useCodeStart = c.useCodeStart ?? (() => {});
export const useCodeOrder = c.useCodeOrder ?? (() => {});
export const useCodeOverview = c.useCodeOverview ?? (() => {});
export const useCodeNoun = c.useCodeNoun ?? (() => {});
/** In a pane: the pane's head and tab say what the page shows (a content's name) instead of the panel's. */
export const usePageTitle = c.usePageTitle ?? (() => {});
/**
 * Gerdr's blocks (a Gerdr from 2026-12-10 on): a column whose blocks share its height, resized by the line between them
 * and folded from their header, the person's heights kept by Gerdr. Undefined on an older one.
 */
export const Stack = c.Stack;
export const Section = c.Section;
/**
 * This panel's bots (收藏并分析 and the person's own), each a group of its conversations as the Superagent's secretary
 * heads its own (a Gerdr from 2026-12-11 on). Undefined on an older one: nothing drawn.
 */
export const BotGroups = c.BotGroups;
