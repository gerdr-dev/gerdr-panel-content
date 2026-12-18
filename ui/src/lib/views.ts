// The person's own views (ui/src/api.ts says how they are written): files in this panel's user/ui/views/, which Gerdr
// compiles with the panel. Through the namespace: a Gerdr from before 2026-12-18 has no user/ui/, and there the
// panel shows lists as it always did.

import * as core from "@gerdr/core";
import type { ReactNode } from "react";

const c = core as unknown as {
  useUserFiles?: (dir?: string) => string[];
  UserView?: (p: { file: string; props?: Record<string, unknown>; fallback?: ReactNode }) => ReactNode;
};

/** Where views go, in user/ui/. */
export const VIEWS_DIR = "views/";

/** The person's views: user/ui/views/ files, as stored in a page's `view` ("views/树状图.tsx"). */
export const useViews: () => string[] = c.useUserFiles ? () => c.useUserFiles!(VIEWS_DIR).filter((f) => /\.(tsx|jsx)$/.test(f)) : () => [];

/** A view's name as shown: its file name without the folder and extension. */
export const viewName = (file: string) => file.replace(/^.*\//, "").replace(/\.[^.]+$/, "");

/** Whether this Gerdr can draw views at all. */
export const canView = !!c.UserView;

/** Draws view `file` for the pages under `root`; `fallback` (the list) while it loads, when it's gone or broken. */
export const UserView = c.UserView ?? (({ fallback }: { fallback?: ReactNode }) => fallback ?? null);
