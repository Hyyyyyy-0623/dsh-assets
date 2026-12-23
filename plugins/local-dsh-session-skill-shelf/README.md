# 会话技能架

一个 DeepSeek Harness（DSH）插件，把 **全局 Skill 管理** 和 **会话内 Skill 调用** 整合在同一个包里。

从 v1.1.0 起，本插件同时提供原来「可用 Skill」插件的全局目录与启停开关，以及「会话技能架」的会话内一键调用。安装这一个插件即可，不再需要单独安装旧的「可用 Skill」插件。

## 两个互补视图

### 左侧栏「可用 Skill」：全局目录与开关

- 打开 DSH 左侧栏的 **可用 Skill**，查看全局 Skill 目录。
- 每个 Skill 显示名称、说明、来源、提供方，以及可用的调用方式（模型自动触发、手动 `/名称`，或两者）。
- 每行有启用开关，状态会立即生效并保存到本机。停用后，模型自动加载、`skill` 工具和 `/名称` 调用都看不到该 Skill；重新启用即恢复。
- 页头的排序方式支持默认顺序、名称 A → Z 和名称 Z → A；已固定的 Skill 始终排在列表最前。
- 每行的星标按钮可以把 Skill 固定到顶部或取消固定。
- 每行的「用途分类」可以选择视频创作、图像设计、文档办公、开发工具、研究写作或其他；页头的分类筛选条会显示已经使用的分类及数量（当前选中的分类即使被清空也会暂时保留，以说明空结果）。
- 页面通过 `skills/change` 实时同步目录；连接中断时会自动重试。
- 这是全局目录，不绑定当前会话。依赖某个工作区 / preset 的 Skill 在会话技能架中按当前会话解析。

### 会话标题旁「技能」：当前会话技能架

- 在已开始的会话标题旁点击 **技能**；也可以在右侧栏引导页点击 **技能** 卡片。
- 「会话技能」标签按当前会话的工作区与 preset 读取可手动调用的 Skill，支持搜索、排序、刷新、实时更新和「仅手动」标记。
- 卡片右侧的星标按钮同样可以固定 / 取消固定 Skill；固定状态与全局「可用 Skill」页面共享。
- 卡片右侧同样可以设置用途分类；顶部的分类筛选条与全局页面共享同一份分类。
- 点击任意 Skill 即向当前对话发送 `/skill-name`，开始对应功能。输入框里的纯文本草稿或附件会一并发送。
- 提交被接受后输入框正常清空；如果 DSH 拒绝或未能提交，输入区会保留调用草稿，技能架会说明状态。
- 当会话正在运行时，提交成功的调用可能进入队列；技能架会显示排队状态，并在排队期间阻止重复点击。
- 如果输入框含有 `@` 结构化引用，插件不会把它悄悄降级成纯文本：提示会要求先发送或移除引用，再点击 Skill。

## 安装

需要 DSH `0.3.0-rc.4` 或兼容的 `0.3.x` 版本。在 DSH 的 Plugins（插件）页面选择 **Add plugin**，输入本仓库地址或选择本仓库目录：

```text
https://github.com/Hyyyyyy-0623/dsh-session-skill-shelf
```

安装后，会话标题旁会出现 **技能** 入口，左侧栏会出现 **可用 Skill** 入口。

## 数据与边界

- 全局目录来自 DSH 的 Skill 注册表；浏览器只收到名称、说明、来源、提供方和调用方式，不收到 Skill 正文或本地路径。
- 会话目录通过宿主 `sessionSkillCatalog.list` 读取，与 DSH 内置的 `/` 技能菜单使用同一会话事实来源。
- 目录读取使用长轮询：`skills/change`、会话切换 preset、工作区根目录变更会让目录立即重读，另有 12 秒兜底重读。连接中断时保留上次目录，同时禁止在会话技能架中继续点击并自动重试。
- 输入处于发送中、正在确认提交、已有调用排队或该 Skill 已从最新目录移除时，会话技能架不会发起调用。
- 全局目录读取和开关变更只允许 DSH owner 调用。
- 开关状态保存在本机：`$DSH_HOME/data/dsh-local-view-686f02c5-827f-428a-b5cb-c3034800b053/disabled-skills.json`；未设置 `DSH_HOME` 时使用 `~/.dsh`。写入失败时开关不会假装成功。
- 固定名单保存在同目录的 `pinned-skills.json`，两个视图共享；取消固定不会影响 Skill 的启用状态。默认排序时固定项按最近固定的顺序排列。
- 用途分类保存在同目录的 `skill-categories.json`，两个视图共享。每个 Skill 可选一个分类（视频创作 / 图像设计 / 文档办公 / 开发工具 / 研究写作 / 其他），也可以留空为「未分类」。
- 排序方式只保存在当前 Web 界面的 `localStorage` 中，不会和固定名单一起写入宿主数据目录。
- 停用只影响后续的模型加载、`skill` 工具读取和 `/名称` 调用，不会从已经加载该 Skill 的旧对话中删除既有指令。
- DSH `0.3.0-rc.4` 没有单 Skill 启用 API，所以全局开关通过可逆地包装 `SkillRegistry` 的 `snapshot` / `get` 读取实现；卸载插件时会恢复原始方法。
- 插件不保存凭据，也不写入 Skill 文件。卸载插件会撤下两个视图与入口；已保存的停用名单保留在本机数据目录中。

## 1.3.0 用途分类

- 在「可用 Skill」和会话「技能」架中均可为 Skill 设置用途分类，并在顶部按分类筛选。
- 全局页面和会话技能架共享分类与筛选结果；分类在会话切换、搜索、排序时仍然生效。

## 1.2.0 排序与固定

- 两个视图都可以选择默认顺序、名称升序或名称降序；已固定的 Skill 始终位于最前。
- 点击星标即可固定 / 取消固定，固定名单跨两个视图共享并持久化到本机。

## 1.1.1 稳定性优化

- 隐藏的会话技能架会中止目录长轮询，重新显示时再读取，避免后台会话持续占用请求。
- 全局目录和会话目录统一校验目录版本；异常响应不会触发紧凑重试循环。
- 启停开关提交前再次检查取消状态，并发切换保持串行；通知监听抛错不会把已保存成功的切换误报为失败。
- 会话技能架的筛选结果与排队状态只在相关数据变化时重新计算。

## English

One DSH plugin combining two complementary skill views:

- **Available skills** in the left sidebar: a global catalog with names, descriptions, sources, providers, invocation modes, and a persistent enable switch per skill. Disabling a skill blocks model loading, the skill tool, and `/name` invocation.
- **Skills** beside a started session title (also reachable from the right-sidebar guide): a session-scoped shelf resolved for that conversation's workspace and preset. Clicking a skill sends `/skill-name` in the current conversation, carrying a plain-text composer draft or attachments along. Submission, queue, and failure states are reflected; structured `@` references are never silently flattened.

Both views share a persistent pinned-skill list: use the star button to pin a skill to the top. Lists can be sorted by default order, name ascending, or name descending, while pinned skills always stay above the rest. Each skill can also be assigned one purpose category (video, image design, documents, development, research & writing, or other), and a category filter bar appears above each list.

Version 1.1.0 merges the former **Available skills** plugin into this one. A single installation is sufficient.

Requires DSH `0.3.0-rc.4` or a compatible `0.3.x` release. Install it from the Plugins page → **Add plugin** using this repository URL or directory.
