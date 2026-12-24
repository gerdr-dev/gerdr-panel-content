---
name: page-views
description: Make a new way to see pages in the 内容 panel — a tree chart, a grid of cards, a board by status, a timeline, filters — when the user asks for one. Read it before writing or changing a view, or when the user asks why a view is blank or wrong.
---

# 给页面做一个视图

内容面板只自带「列表」。用户想用别的样子看一页下面的子页（树状图、卡片网格、按状态分栏、时间线、能筛选的表……），就由你写一个**视图文件**。它是用户自己的，面板升级不会动它。

## 放在哪

`<面板目录>/user/ui/views/<名字>.tsx`。名字就是用户在总览右上角切换时看到的选项名，用用户的话起（`树状图.tsx`、`卡片.tsx`）。面板目录可以从 `note_read` 返回的 `path` 推出来：它是 `<面板目录>/user/notes/<id>.md`。

写好后保存就生效，不用构建或重启。

## 怎么写

只从 `@/api` 拿数据和动作，不要 import 面板里别的文件（`@/lib/…`、`@/components/…`）。那些会随面板升级变化，`@/api` 是固定的约定。先读一遍 `<面板目录>/ui/src/api.ts`。

```tsx
import { usePages, useOpenPage, untitled, type ViewProps } from "@/api";

export default function 树状图({ root }: ViewProps) {
  const { children, loaded } = usePages();
  const open = useOpenPage();
  if (!loaded) return null;
  const draw = (id: string): React.ReactNode =>
    children(id).map((p) => (
      <li key={p.id}>
        <button onClick={() => open(p.id)}>{p.icon} {untitled(p)}</button>
        <ul className="ml-4">{draw(p.id)}</ul>
      </li>
    ));
  return <ul>{draw(root)}</ul>;
}
```

- `root`：画的是哪一页下面的子页；`""` 是整棵树（总览页的「目录」）。
- 能用的包只有面板 `ui/package.json` 里写了的（react、lucide-react、clsx）。不要加新包。
- 样式用 Tailwind class 和主题色（`bg-background`、`text-muted-foreground`、`border`、`bg-accent`、`text-ok`…），深浅色都要好看。不要写死颜色。
- 视图放在页面正文下面，宽度跟着页面走。内容宽了就在视图里面横向滚动，别把页面撑宽。

## 让页面用上

- 某一页：`note_write` 给那页设 `view: "views/<名字>.tsx"`（设回 `""` 就是列表）。页面设置里没有这一项，换样子、换回列表都由你来设。
- 总览页的「目录」：用户在「目录」右边的下拉里选，每台设备各记各的。告诉用户去那里选就行。

## 写完自己看

用 `gerdr panel status` 看有没有编译或运行时报错。视图出错时，页面会退回列表继续显示，报错只出现在这里。打开那一页截图看一眼，再告诉用户做好了、在哪里选。改一个已有的视图时，只改用户说的那部分。
