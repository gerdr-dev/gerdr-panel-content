// 收藏 is a page of the 内容 tree now: this address (old links, other panels) opens it.

import { Navigate } from "react-router";
import { useRun } from "../lib/data";
import { notePath } from "../lib/notes";

export default function Favorites() {
  const { data, error } = useRun<{ id: string }>("favorites.home");
  if (error) return <div className="p-8 text-[13px] text-bad">{error}</div>;
  return data ? <Navigate to={notePath(data.id)} replace /> : null;
}
