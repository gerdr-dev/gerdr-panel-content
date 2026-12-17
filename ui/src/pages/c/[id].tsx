import { Navigate, useParams } from "react-router";
import { useRun } from "../../lib/data";
import { notePath } from "../../lib/notes";

// /c/<number>: the address works had before they were plain pages (2026-12-17). Panes left open on one, old links and
// notifications still use it; it goes on to the page that has that folder.
export default function OldAddress() {
  const { id = "" } = useParams();
  const { data, error } = useRun<{ id: string }>("work.find", { key: id });
  if (error) return <div className="p-8 text-[13px] text-bad">{error}</div>;
  return data ? <Navigate to={notePath(data.id)} replace /> : null;
}
