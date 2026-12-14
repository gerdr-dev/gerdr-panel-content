import { useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, ExternalLink, FolderOpen, MessageSquare, Trash2 } from "lucide-react";
import clsx from "clsx";
import { ArtifactsFolder, PhoneBar, toast, useScreenContext, useSession } from "@gerdr/core";
import { Button } from "../../components/Button";
import { MoreMenu } from "../../components/MoreMenu";
import { openChat, run } from "../../lib/gerdr";
import { FAV_LABEL, FAV_TONE, useRun, type Favorite } from "../../lib/data";
import { canHostCode, showInCodeView, usePageTitle } from "../../lib/code";
import { confirmDialog } from "../../components/ask";

/**
 * One favourite: its name, status and link on top, its folder below (原文.md, 拆解.md, the video and frames its
 * conversation fetched). 接着聊 opens its conversation beside it (as a content's page does).
 */
export default function FavoritePage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { data: x, error } = useRun<Favorite>("favorites.get", { id });
  const session = useSession(x?.session);
  usePageTitle(x?.title);
  const show = (s: string) => (canHostCode ? showInCodeView(s, { beside: true }) : openChat(s));
  useScreenContext(
    x
      ? {
          title: `收藏「${x.title}」`,
          text: [`收藏 ${x.id}「${x.title}」，${FAV_LABEL[x.status]}`, x.url && `链接：${x.url}`, `文件夹：${x.folder}`].filter(Boolean).join("\n"),
        }
      : null,
  );
  useEffect(() => {
    if (x?.fresh) void run("favorites.seen", { id: x.id });
  }, [x?.id, x?.fresh]);

  if (error) return <div className="p-6 text-[13px] text-bad">{error}</div>;
  if (!x) return null;

  const talk = () =>
    run<{ session: string }>("favorites.chat", { id: x.id }).then(
      (r) => show(r.session),
      (e) => toast.error(e.message),
    );
  const remove = async () => {
    if (!(await confirmDialog({ title: `删掉收藏「${x.title}」？`, body: "它的文件夹会移到废纸篓。", danger: true }))) return;
    try {
      await run("favorites.remove", { id: x.id });
      nav("/favorites", { replace: true });
    } catch (e: any) {
      toast.error(e.message);
    }
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PhoneBar>
        <header className="flex shrink-0 items-center gap-2 border-b px-4 py-2 max-md:min-w-0 max-md:flex-1 max-md:gap-0.5 max-md:border-0 max-md:p-0">
          <Link to="/favorites" className="rounded-md p-1 text-muted-foreground hover:bg-accent md:hidden" aria-label="返回">
            <ArrowLeft className="size-4" />
          </Link>
          <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums max-md:hidden">{x.id}</span>
          <span className="min-w-0 truncate text-[15px] font-semibold max-md:text-[13px]">{x.title}</span>
          <span className={clsx("shrink-0 text-[12px]", FAV_TONE[x.status], x.status === "analyzing" && "animate-pulse")}>{FAV_LABEL[x.status]}</span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <Button title="接着聊" onClick={talk}>
              <MessageSquare className={clsx("size-3.5", session?.status === "running" && "animate-pulse")} />
              <span className="max-md:hidden">接着聊</span>
            </Button>
            {x.url && (
              <Button variant="ghost" size="icon" title="打开原作" onClick={() => window.open(x.url, "_blank")}>
                <ExternalLink className="size-4" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="max-md:hidden"
              title="在 Finder 中显示"
              onClick={() => run("favorites.reveal", { id: x.id }).catch((e) => toast.error(e.message))}
            >
              <FolderOpen className="size-4" />
            </Button>
            <MoreMenu items={[{ label: "删掉这条收藏", icon: <Trash2 className="size-3.5" />, danger: true, onSelect: remove }]} />
          </div>
        </header>
      </PhoneBar>
      {(x.summary || x.tags?.length) && (
        <div className="shrink-0 border-b px-4 py-2 text-[12px] text-muted-foreground">
          {x.summary && <p>{x.summary}</p>}
          {!!x.tags?.length && (
            <p className="mt-1 flex flex-wrap gap-1">
              {x.tags.map((t) => (
                <span key={t} className="rounded bg-muted px-1.5 text-[11px]">
                  {t}
                </span>
              ))}
            </p>
          )}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ArtifactsFolder dir={x.folder} />
      </div>
    </div>
  );
}
