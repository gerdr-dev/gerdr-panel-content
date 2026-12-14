// 写法: how the user writes, kept as notes (笔记) of type 写法 — a 写法 page with 通用偏好 and a page per platform under
// it. They're the user's own; this panel's defaults stay in skills/content-studio (写作偏好.md, platforms/) and keep
// updating with the panel, read where the user has no page of their own (the skill says how).

import { list, save, type NoteMeta } from "./notes";

const TYPE = "写法";

/** The top 写法 page: a 写法 note not under another one. */
function findRoot(notes: NoteMeta[]) {
  const byId = new Map(notes.map((n) => [n.id, n]));
  return notes.find((n) => n.type === TYPE && (!n.parent || byId.get(n.parent)?.type !== TYPE));
}

/** The 写法 page's id, made the first time (empty: the defaults are in the skill, not copied here). */
export function root(_: unknown, ctx: Ctx) {
  const found = findRoot(list(null, ctx));
  if (found) return { id: found.id };
  const n = save(
    {
      title: "写法",
      icon: "✍️",
      type: TYPE,
      description: "我写东西的偏好：通用偏好和各平台怎么写。写之前先读「通用偏好」，再读要发的平台那页",
      body: "在这页下面加「通用偏好」和每个平台一页（类型都是「写法」），写你自己的语气、用词、不要的写法和各平台的格式。AI 写东西前会读它们；没有的平台用内容面板自带的默认写法。\n",
    },
    ctx,
  );
  return { id: n.id };
}
