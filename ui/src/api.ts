// What the person's own views are written against: files in this panel's user/ui/ (views/…), which their agent writes
// when they ask for a way to see pages that the panel doesn't have (a tree chart, a grid, a board, filters). A page
// shows one when their agent sets it (`view`), and the overview can be switched to one; Gerdr compiles them with the panel (core
// useUserFiles / UserView) and an update of the panel never touches them. So what is here stays as it is: add to it,
// never rename or change what something already means, or the views people have stop working.
//
// A view: `export default function View({ root }: ViewProps) { … }`, importing from "@/api" and from the panel's
// packages (react, lucide-react, clsx). Tailwind classes and the theme's tokens (bg-background, text-muted-foreground,
// border, bg-accent…) work as in the panel's own pages.

import { useMemo } from "react";
import { run } from "./lib/gerdr";
import { notePath, untitled as untitledOf, useNotes, type NoteMeta } from "./lib/notes";
import { useOpenPanelPage } from "./lib/place";

/** A page of the tree: its properties, without its text. */
export type Page = NoteMeta;

/** What a view is drawn with. */
export type ViewProps = {
  /** The page whose subpages it shows; "" for the whole tree (the overview). */
  root: string;
};

/** Every page, kept up to date as pages change (here, by an agent, by hand). */
export function usePages(): {
  /** In tree order: parents before children, siblings in their order. */
  pages: Page[];
  byId: Map<string, Page>;
  /** The pages right under `id` ("" for the top level), in order. */
  children: (id: string) => Page[];
  /** false until the first load is in. */
  loaded: boolean;
} {
  const { list, byId, kids, loaded } = useNotes();
  return useMemo(() => ({ pages: list, byId, children: (id: string) => kids.get(id) ?? [], loaded }), [list, byId, kids, loaded]);
}

/** Opens a page where the panel opens pages (beside the list). */
export function useOpenPage(): (id: string) => void {
  const open = useOpenPanelPage();
  return (id: string) => open(notePath(id));
}

/** A page's name as shown: its title, or 未命名. */
export const untitled = (p: { title?: string }) => untitledOf(p);

/** Changes a page's properties (title, icon, status, tags, type, description, url, parent); only the ones given change. */
export function savePage(id: string, patch: Partial<Pick<Page, "title" | "icon" | "status" | "tags" | "type" | "description" | "url" | "parent">>): Promise<Page> {
  return run<Page>("notes.save", { id, ...patch });
}

/** Makes a page under `parent` ("" for the top level) and returns it. */
export function newPage(parent: string, title = ""): Promise<Page> {
  return run<Page>("notes.save", { title, ...(parent ? { parent } : {}) });
}
