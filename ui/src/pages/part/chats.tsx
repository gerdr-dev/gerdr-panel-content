import { Chats } from "../../components/Side";

// A part (ui.json "parts"): this panel's conversations as a list, for a composed panel's block. Its own screen has the
// same list under the contents (components/Side.tsx).
export default function ChatsPart() {
  return <Chats className="h-full" />;
}
