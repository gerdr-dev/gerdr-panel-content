import { Chats } from "../../components/Side";
import { usePanelPane } from "../../lib/place";

/**
 * 这个面板里和 AI 的对话
 * @title 对话列表
 * @en Chats — Your conversations with this panel's AI
 * @order 2
 */

// A part (Gerdr lists every file in pages/part/, shown by the comment above): this panel's conversations as a list, for
// a composed panel's block. Its own screen has the same list under the contents (components/Side.tsx).
export default function ChatsPart() {
  // Under Gerdr's list the block keeps the list's margins round it: none of our own there (flush)
  return <Chats className="h-full" flush={!!usePanelPane()?.inList} />;
}
