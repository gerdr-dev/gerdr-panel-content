import { usePanelPane } from "../lib/place";
import { ContentTree } from "../components/Side";
import Notes from "./notes";

// Home: the 内容 tree's overview (最近打开 and 目录). In a composed panel's block (a list's width beside Gerdr's panes)
// the tree itself, a row opening on the right; under Gerdr's list it keeps the list's margins (flush).
export default function Home() {
  const where = usePanelPane();
  if (where?.place === "side") return <ContentTree className="h-full" flush={!!where.inList} />;
  return <Notes />;
}
