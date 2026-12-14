// 写法 is a page of the notes now (local/writing.ts): this address (the menu's entry, a part other panels put on their
// screen) opens it.

import { useEffect, useState } from "react";
import { Navigate } from "react-router";
import { run } from "../lib/gerdr";
import { notePath } from "../lib/notes";

export default function Writing() {
  const [id, setId] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    run<{ id: string }>("writing.root").then((r) => setId(r.id), (e) => setError(e.message));
  }, []);
  if (error) return <div className="p-8 text-[13px] text-bad">{error}</div>;
  return id ? <Navigate to={notePath(id)} replace /> : <div className="p-8 text-[13px] text-muted-foreground">打开中…</div>;
}
