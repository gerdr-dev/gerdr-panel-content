import { useEffect, useRef } from "react";
import { Bookmark, FileText, FolderOpen, NotebookPen, PenLine, UserRound } from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import clsx from "clsx";
import { onShowSession, PhoneBar, usePhoneMenu } from "@gerdr/core";
import { project, run, showSession } from "./lib/gerdr";
import type { Content } from "./lib/data";
import { ContentList } from "./components/ContentList";
import { BoxWideProvider, useBoxWide, usePanelPane, useWide } from "./lib/place";
import { canHostCode, CodeView } from "./lib/code";
import { CodeHooks, Side } from "./components/Side";
import { AskHost } from "./components/ask";

// The menu on the left and the page on the right (内容 adds the list of contents between them); below md the menu is a row of tabs above the page.
// Drawn outside its own screen (a composed panel's block, a split: usePanelPane) there is no menu and no list
// column, and wide means the page's own box is: a block is a list's width, so it is the list alone, and what is picked
// there opens in a pane on the right, the content without the list again beside it.
const MENU = [
  { to: "/", label: "内容", icon: FileText, end: true },
  { to: "/notes", label: "笔记", icon: NotebookPen, end: false },
  { to: "/favorites", label: "收藏夹", icon: Bookmark, end: false },
  { to: "/library", label: "资料库", icon: FolderOpen, end: true },
  { to: "/writing", label: "写法", icon: PenLine, end: true },
  { to: "/profile", label: "我的定位", icon: UserRound, end: true },
];

// Its own screen, where Gerdr can: Code of its own, the contents and the conversations as its list (components/Side.tsx),
// a content's page and each conversation as panes on the right. The menu-and-page screen below is for a Gerdr without
// CodeView, and for the panel's pages put elsewhere (a composed panel's block, a pane).
export default function Layout() {
  const where = usePanelPane();
  if (!where && canHostCode)
    return (
      <>
        <CodeHooks />
        <AskHost />
        <CodeView list="replace" sidebar={<Side />} />
      </>
    );
  return (
    <>
      <AskHost />
      <Paged where={where} />
    </>
  );
}

function Paged({ where }: { where: ReturnType<typeof usePanelPane> }) {
  const box = useRef<HTMLDivElement>(null);
  const boxWide = useBoxWide(box, !!where);
  return (
    <BoxWideProvider value={where ? (boxWide ?? false) : null}>
      <div ref={box} className="h-full">
        <Frame own={!where} />
      </div>
    </BoxWideProvider>
  );
}

function Frame({ own }: { own: boolean }) {
  const nav = useNavigate();
  // A content's conversation brought up from elsewhere (a notification, the inbox): open that content, its chat beside
  useEffect(() => {
    // Only its own screen answers: a page in a block or a pane isn't where its conversations go
    if (!own) return;
    return onShowSession(project, async (session) => {
      const list = await run<Content[]>("contents.list").catch(() => []);
      const c = list.find((x) => x.session === session || x.sessions?.includes(session));
      if (c) nav(`/c/${c.id}`);
      else showSession(session);
    });
  }, [nav, own]);
  usePhoneMenu(MENU.map((m) => ({ label: m.label, icon: <m.icon className="size-4" />, onSelect: () => nav(m.to) })));
  const path = useLocation().pathname;
  // 内容 stays lit on a content's own page (/c/<id>)
  const inContents = path === "/" || path.startsWith("/c/");
  const active = (to: string) => (to === "/" ? inContents : to === "/favorites" ? path === to || path.startsWith("/f/") : to === "/notes" ? path === to || path.startsWith("/n/") : path === to);
  const wide = useWide();
  return (
    <div className="flex h-full">
      <nav className={clsx("hidden w-48 shrink-0 flex-col gap-0.5 border-r bg-sidebar px-2 py-3", own && "md:flex")}>
        <div className="px-2 pb-2 text-[11px] font-medium text-muted-foreground">内容</div>
        {MENU.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.end}
            className={() => clsx("flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-accent/60", active(it.to) && "bg-accent font-medium")}
          >
            <it.icon className="size-3.5 text-muted-foreground" />
            {it.label}
          </NavLink>
        ))}
      </nav>
      {/* Wide screens: every content in a column, the open one on the right. Here rather than in the pages so it stays
          mounted while moving between contents (filter, search and scroll kept); on a phone the home page is the list */}
      {own && wide && inContents && <ContentList selected={path.startsWith("/c/") ? decodeURIComponent(path.slice(3)) : undefined} className="w-72 shrink-0 border-r" />}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* On a phone the pages ride in Gerdr's top bar, right of ☰ (PhoneBar), instead of a strip of their own.
            A content's own page puts its header there instead: it has its back arrow, the drawer has these pages */}
        {/* A part (/part/…) is a list for a block, with no menu of its own */}
        {!path.startsWith("/c/") && !path.startsWith("/part/") && (
          <PhoneBar>
            <nav className="flex min-w-0 gap-0.5 overflow-x-auto md:hidden [scrollbar-width:none]">
              {MENU.map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.end}
                  className={() =>
                    clsx("flex shrink-0 items-center rounded-md px-2.5 py-1.5 text-[13px]", active(it.to) ? "bg-accent font-medium" : "text-muted-foreground")
                  }
                >
                  {it.label}
                </NavLink>
              ))}
            </nav>
          </PhoneBar>
        )}
        <div className="min-h-0 flex-1">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
