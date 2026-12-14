// A favourite is a page of the 内容 tree now (under 「收藏」): this address (old links, notifications) opens it.

import { Navigate, useParams } from "react-router";
import { useRun } from "../../lib/data";
import { notePath } from "../../lib/notes";

export default function FavoritePage() {
  const { id = "" } = useParams();
  const { data, error } = useRun<{ page: string }>("favorites.get", { id });
  if (error) return <div className="p-8 text-[13px] text-bad">{error}</div>;
  return data ? <Navigate to={notePath(data.page)} replace /> : null;
}
