# 内容（Gerdr 面板）

给做自媒体的人管内容：每条内容是一个文件夹，稿子、文案、图、视频都在里面；交给 AI 在这个文件夹里做，做完在旁边的对话里接着改；发出去以后记下发到哪。照 Annulo「自媒体工作台」模板的内容模型做（`annulo-template-public/creator/docs/content-model.md`），去掉了选题、社媒发布和数据采集。

## 页面

- **自己的屏幕**（新版 Gerdr）：跟 Code 模式一样，左边是列表，右边是标签页和分屏。列表上半是**内容**（一棵页面树：作品、写法、各种笔记都是树里的页，作品页标着草稿 / 待发 / 已发；收藏和我的定位也是树里的页），下半是**对话**（和 Code 里的对话一样：Claude Code、Codex 都行）。点一页，它在右边开成一个标签；点一个对话，对话开在右边。旧版 Gerdr 还是原来的「菜单 + 列表 + 页面」。
- **一篇作品**：树里的一页（front matter 里 `content: "c3"`），属性下面一行是状态、交给 AI、对话、文件夹，正文和子页面下面是它的文件夹（Gerdr 的 `ArtifactsFolder`：文件树、预览、Markdown 直接改、拖文件进来）和发布记录。「交给 AI」开一段为这篇的对话，分屏开在它旁边。状态、对话、发布记录还在 `user/data/contents.json`，页的标题就是它的名字（改一边两边都改）。新建的作品放在最新那篇旁边，第一篇放进顶层的「作品」页（没有就建）；删掉作品页，作品和它的文件夹一起进废纸篓。`/c/<id>` 还能用，会跳到它的页。
- **内容树**（列表里「内容」一栏，`/` 和 `/notes` 是总览，`/n/<id>` 是一页）：像 Notion 一样一页页记，页面能套页面。各平台写法、拆解方法、运营和做视频的心得、灵感，用户和 AI 记的都在这。编辑器是 TipTap（和 Gerdr 文件夹里的 Markdown 编辑器同一版本，共用 `.gerdr-editor` 样式）：`/` 选块（标题、列表、待办、引用、代码、表格、图片、子页面），`[[` 链接另一页，块左边的 ⋮⋮ 拖动、+ 加一块、点一下是块菜单，选中文字出格式条，打字时 `# ` `- ` `[] ` 这些 Markdown 快捷方式照样用。每页有类型、标签、一句话描述（搜索和 AI 先看它），树里拖页面能排序、拖到另一页上就放进去，⌘K 能搜到每一页。截图或复制的图片可以直接粘贴到正文，图片保存在 `user/notes/.images/`，Markdown 里用相对路径引用。改了半秒后自己存。
- **收藏**（树里顶层「收藏」页下的子页，front matter 里 `favorite: "f3"`）：看到的好作品（视频、文章、帖子）贴进「收藏」页顶上的框，收成一页，同时开一段拆解对话。每条收藏有编号（`f3`）和一个按编号起名的文件夹（`~/Gerdr/<项目>/收藏/f3/`）：`原文.md` 是用户的原话和链接，AI 照 `skills/collect-analysis/` 拆解，写进 `拆解.md`（下下来的视频、关键帧也在这里），再用 `favorite_update` 写回名字、一句话总结和标签。它的页上面一行是拆解状态、接着聊、原作、文件夹，正文下面是它的文件夹；名字和一句话总结写回时页的标题和描述跟着改，删掉页收藏也一起删。`/favorites`、`/f/<id>` 还能用，会跳到对应的页。写内容的对话能用 `favorite_list` 找相关的拆解做参考。
- **写法**（`/writing`）：内容树里的一页「写法」（`local/writing.ts` 找它，没有就建一页空的），下面是「通用偏好」和每个平台一页，类型都是「写法」，是用户自己的。面板自带的默认写法留在 `skills/content-studio/`（`写作偏好.md`、`platforms/`），跟着面板更新，不拷进树里；AI 读用户的页，用户没有那个平台的页时才读默认。用户在对话里说的长期偏好，AI 用 `note_write` 记进对应的页。
- **我的定位**：树里顶层的一页（front matter 里 `kind: "profile"`，第一次从旧的 `user/data/profile.json` 表单转成一页），就是一个普通文档：写给谁、语气、关于我、不写什么。AI 写每条内容都把这页原文带上（`notes.positioning`）。这页不能删。`/profile` 会跳到它。

## 部件（拼自己的看板）

`ui/ui.json` 的 `parts` 列出别的面板能放进自己屏幕的部件：`/` 内容列表、`/part/chats` 对话列表，和整页 `/writing`（标了 `"page": true`，适合做成小入口 `<Tile>`，点开在右边分屏打开）。别的面板在自己的代码里用 `@gerdr/core` 的组件放它们，比如 Superagent 屏幕上加一个面板（`gerdr panel new 运营 --base superagent`），任务列表下面放内容列表、再一排入口：

```tsx
<UnderList>
  <Section id="contents" panel="content" path="/" />
  <Tiles><Tile panel="content" path="/writing" /></Tiles>
</UnderList>
```

按住 ⌥ 能在界面上拖着换位置、拿掉、加部件，松开后交给那个面板的 AI 改代码。

## 对话

对话就是普通的 agent，跟 Code 里一样，只是工作目录是 `~/Gerdr/<项目>/内容/`（每条内容的文件夹都在这里），所以一段对话能新写一条、改一条、几条一起改。用户发话时开着哪条内容，Gerdr 会一起告诉它（「正在看」），「这篇」就是那条。它带着内容工具（下面）和 content-studio skill。

## 数据和文件

- 每条内容有编号（`c3`，像任务的 `t687`），文件夹按编号起：`~/Gerdr/<项目>/内容/c3/`（`ctx.artifacts.folder`，按 id 认，在 Finder 里挪位置也找得到）。改名只改列表上的名字，文件夹不动：这条内容的 AI 就在这个文件夹里干活（cwd），文件夹跟着名字改，等于把它脚下的地方挪走了。编号之前按名字起的旧文件夹，列表第一次读到时改成编号，旧名字留一个指过去的链接（之前对话里的路径还能打开）。资料库在 `~/Gerdr/<项目>/资料库/`。
- 列表、定位、预设在 `user/data/`（`contents.json`、`profile.json`、`presets.json`），只属于这个人，不进仓库。
- 对话（`chats.start`，⌘T 和新对话页面用它）的工作目录是 `内容/`。「交给 AI」开的对话带标签 `content=<id>`，任务文件夹是那条内容的文件夹；再交给 AI 默认接着那段说。
- 笔记一页一个 Markdown 文件：`user/notes/<id>.md`（`n7`），类型、标签、描述、上级页面、顺序这些写在开头的 front matter 里（值是 JSON，也是合法 YAML），正文是 Markdown，页面之间的链接写成 `[标题](n7.md)`，在别的 Markdown 查看器里也点得开。文件名只是编号，改标题不动文件。函数在 `local/notes.ts`（`list` / `get` / `save` / `move` / `remove` / `duplicate` / `search` / `vocab`），面板外的对话用 `gerdr panel run notes.search '{"q":"小红书"}' --project <项目>/content` 搜，再按返回的 `path` 读文件。
- AI 拿到的笔记工具：`note_search`、`note_read`、`note_write`（新建的页记成「AI 写的」）。
- AI 拿到的工具（`local/agent.ts`）：`content_create`、`content_info`、`content_list`、`content_update`、`content_add_post`，加上笔记的 `note_search` / `note_read` / `note_write`（写法也是笔记）；怎么做内容写在 `skills/content-studio/SKILL.md`。
- `triggers/workers.json`：AI 做完一轮（不是用户自己在对话里说的那轮），这条内容标「AI 做完了」，面板按钮上加一个点。
- `triggers/favorites.json`：收藏的拆解对话做完一轮，那条收藏标出来、按钮加点；它忘了写回状态时，「拆解中」收成「已拆解」。
- 收藏夹页面通过 `favorites.analyze` 保存作品，打开普通面板对话来拆解。历史收藏仍可点「接着聊」。
- AI 拿到的收藏工具包括 `favorite_add`（在对话里收藏）、`favorite_update`（写回名字、总结、标签和状态）和 `favorite_list`（写内容时找参考）。
- 可以在 `user/settings.json` 里设置 `{ "collect": { "agent": "<角色 id>" } }`，选择新收藏的拆解 Agent。留空时使用 Gerdr 默认 Agent。

## 收件口：从别处交过来的写稿活

`intakes/write.json`「写内容」：秘书或别的面板的 AI 遇到要写的自媒体内容，照它的说明判断，交过来就建一条内容、马上交给 AI 写（`contents.intake`），和点「交给 AI」开的是同一种对话，照写法、定位、收藏写，稿子落进内容列表。没有自己的 bot、记忆和对话分组。

```sh
gerdr panel intake default/content:write "写一篇知乎回答：同时开多个 coding agent 怎么管"
```

输入 `{ text, files?, from? }`（`from` 写是谁交来的），返回 `{ summary, id, folder, session }`。不想要就在 `user/intakes/write.json` 写 `{ "off": true }`。

## 没做的

- 选题（用户不要：新建就直接开始做）。
- 发到社媒、排期、数据采集（Annulo 的社媒插件那一套）。
