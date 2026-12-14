import { useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import { useRun, type Content } from "../../lib/data";

// A content is a page of the 内容 tree now (front matter `content: "c3"`, drawn by pages/n/[id].tsx with
// components/notes/Work.tsx). /c/<id> stays as an address (links, notifications, older Gerdr lists) and goes on to it.
export default function ContentPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { data: c, error } = useRun<Content>("contents.get", { id });
  useEffect(() => {
    if (c?.id === id && c.page) nav(`/n/${c.page}`, { replace: true });
  }, [c, id, nav]);
  return error ? <div className="p-6 text-[13px] text-bad">{error}</div> : null;
}
