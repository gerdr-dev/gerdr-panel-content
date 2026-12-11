import { Chats } from "../../components/Side";
import { usePanelPane } from "../../lib/place";

// A part (ui.json "parts"): this panel's conversations as a list, for a composed panel's block. Its own screen has the
// same list under the contents (components/Side.tsx).
export default function ChatsPart() {
  // Under Gerdr's list the block keeps the list's margins round it: none of our own there (flush)
  return <Chats className="h-full" flush={!!usePanelPane()?.inList} />;
}
