# 内容（Gerdr 面板）

一棵页面树，像 Notion：什么都是一页，页面能套页面。页面能带文件夹、能交给 AI、能收东西，这些都是**页面的设置**，任何一页都能开，代码不认识「作品」「收藏」这些名字（2026-12-17 用户：「固定逻辑太多了，需要简化。我们是在做一个共用的内容管理能力」）。加新功能时照这个来：加成页面的设置或模板，不加新的页面种类。

## 页面设置

页面右上角的设置（`components/notes/Settings.tsx`），AI 用 `note_write` 也能改：

- **文件和对话**（`folder`）：页面上显示它的文件夹（`ArtifactsFolder`：文件树、预览、直接改）和「交给 AI」「对话」按钮。关掉只是不显示。没开的页也能聊：任何一页的 ⋯ 菜单（右键也是）里都有「对话」，打开这页和它的对话，聊过的接着聊。把一页拖到任何一段对话上，等于复制它的链接粘到输入框里。
- **AI 必读**（`read`）：面板里的对话开始时，告诉 AI 先读这些页。
- **输入框**（`input`）：页面顶部一个输入框，写进去的每一条变成这页下面的一个子页（自带文件和对话），按设置里「要 AI 做什么」交给 AI；留空就只建页。按钮文字、提示文字、交给哪个 Agent、子页有哪些状态、目录里显不显示状态、要不要接别处交来的活，都在这里。子页的状态和「交给 AI」的预设取自上面最近一个带输入框的页，隔几层都行。

**模板**（`templates/*.md`，和页面同样的格式）：空白新页上可以选「作品」「收藏」「写法」「我的定位」，选了就是把设置和正文填进去，之后是普通的一页，能改名、移动、删除。加模板就是加一个文件。

## 界面

- **自己的屏幕**：跟 Code 模式一样，左边上半是页面树、下半是对话，右边是标签页和分屏。旧版 Gerdr 还是原来的「菜单 + 页面」。`/` 和 `/notes` 是总览，`/n/<id>` 是一页；`/c/<编号>` 是早先作品的地址，会跳到它的页。列表顶上的「快速添加」是所有带输入框的页的入口。
- **编辑器**是 TipTap（和 Gerdr 文件夹里的 Markdown 编辑器同一版本，共用 `.gerdr-editor` 样式）：`/` 选块，`[[` 链接另一页，块左边的 ⋮⋮ 拖动，`# ` `- ` `[] ` 这些 Markdown 快捷方式照样用。每页有类型、标签、一句话描述（搜索和 AI 先看它）；树里拖页面能排序、放进另一页；⌘K 能搜到每一页。粘贴的图片存在 `user/notes/.images/`。改了半秒后自己存。

## 部件（拼自己的看板）

`ui/src/pages/part/` 下的每个文件都是别的面板能放进自己屏幕的部件（标题和说明写在文件开头的 `/** */` 注释里）：`/part/contents` 页面树、`/part/chats` 对话列表；用户自己做的部件放在 `user/ui/parts/`，规则一样；任何一页也能做成小入口 `<Tile>`（`/n/<id>`），点开在右边分屏打开。别的面板在自己的代码里用 `@gerdr/core` 的组件放它们，比如 Superagent 屏幕上加一个面板（`gerdr panel new 运营 --base superagent`），任务列表下面放页面树、再一排入口：

```tsx
<UnderList>
  <Section id="contents" panel="content" path="/" />
  <Tiles><Tile panel="content" path="/n/n3" /></Tiles>
</UnderList>
```

按住 ⌃⌥（Windows 上是 Ctrl+Alt）两秒，能在界面上拖着换位置、拿掉、加部件，松开就改好；Gerdr 在代码里找不到位置的，交给那个面板的 AI 改。

## 对话

对话就是普通的 agent，跟 Code 里一样，工作目录是 `~/Gerdr/<项目>/<安装名>/`（目录市场装的是 `content/`，早先建过 `内容/` 的照旧用它；同一个项目装两份各用各的），所以一段对话能新写一条、改一条、几条一起改。用户发话时开着哪页，Gerdr 会一起告诉它（「正在看」）。每段对话开始时 AI 知道：哪些页必读、哪些页带输入框（新东西放哪）、自己是为哪页开的（`local/agent.ts` 的 `instructions`）。

AI 的工具只有一组：`note_search`（能按上级页、状态、类型、标签筛）、`note_read`、`note_write`（新建、改、往某个小标题下面加一段）。怎么做内容写在 `skills/content-studio/`，怎么收藏和拆解写在 `skills/collect-analysis/`，由模板里的「要 AI 做什么」点名用。

## 数据和文件

- 一页一个 Markdown 文件：`user/notes/<id>.md`，属性写在开头的 front matter 里（`local/_pages.ts` 开头列了每一项），正文是 Markdown，页面之间的链接写成 `[标题](n7.md)`。文件名只是编号，改标题不动文件；编号不重复用。
- 自己会变的东西（哪段对话在做、AI 做完没看）在 `user/data/pages.json`（`local/_runs.ts`），不写进页面文件，免得开着的编辑器被刷新。
- 文件夹：`~/Gerdr/<项目>/<安装名>/<编号>/`，按编号起名、按 key 找（`ctx.artifacts.folder`），在 Finder 里挪了也找得到；路径不存。改标题不动文件夹：AI 就在里面干活。早先的作品是 `c3`、收藏是 `f3`（在 `收藏/` 下），照旧能用。
- 面板外的对话：`gerdr panel run notes.search '{"q":"小红书"}' --project <项目>/content`，再按返回的 `path` 读文件；往某页的输入框里放一条用 `work.submit '{"page":"n5","text":"…"}'`。
- `triggers/pages.json`：AI 做完一轮（不是用户自己在对话里说的那轮），这页标「AI 做完了」，面板按钮上加一个点。
- 2026-12-17 之前作品、收藏各有一份 JSON（`contents.json`、`favorites.json`），第一次读列表时转成普通页（`local/_migrate.ts`，只跑一次）：旧 JSON 留着不动，改动前的页面备份在 `user/backup/`，发布记录写进正文的「发布记录」一节。

## 收件口：从别处交过来的写稿活

`intakes/write.json`「写内容」：秘书或别的面板的 AI 交来的写稿活，放进打开了「别处交来的写稿任务放进这页」的那一页（`work.intake`），和写进它的输入框一样；哪页都没开就建在最上层。

```sh
gerdr panel intake default/content:write "写一篇知乎回答：同时开多个 coding agent 怎么管"
```

输入 `{ text, files?, from? }`，返回 `{ summary, id, folder, session }`。不想要就在 `user/intakes/write.json` 写 `{ "off": true }`。

## 没做的

- 选题（用户不要：新建就直接开始做）。
- 发到社媒、排期、数据采集（Annulo 的社媒插件那一套）。
