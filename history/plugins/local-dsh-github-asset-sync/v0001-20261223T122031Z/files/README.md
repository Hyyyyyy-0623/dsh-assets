# GitHub 资产同步

把当前 DeepSeek Harness 会话中生成或优化过的 **skill**、**本地 DSH 插件**自动上传到自己的 GitHub 仓库；每次更新都会写入中文更新说明，并把完整版本快照保存在线上仓库。开关位于输入框下方，按会话保存，默认关闭。

默认目标仓库：`https://github.com/Hyyyyyy-0623/dsh-assets`（建立时为私有；可见性由 GitHub 仓库设置决定）。仓库中的目录约定：

```text
skills/<skill-name>/...
plugins/<package-name>/...
history/<skills|plugins>/<asset>/...
```

`<package-name>` 会把 `@scope/` 变成 `scope-`，例如 `@local/dsh-github-asset-sync` 存放在 `plugins/local-dsh-github-asset-sync/`。

## 使用

1. 安装并启用本插件后，在任意会话输入框下方会看到「GitHub 资产同步」一行。
2. 点击旁边的开关（`role="switch"`）。打开后，Host 会立即检查本会话已记录的新建或修改过的 skill / 插件，随后在每轮结束时自动检查增量。
3. 状态会显示「正在同步…」「已上传 N 个资产」「已是最新」或「同步失败」。成功后会出现可点击的短提交号。点击「详情」会打开可用键盘关闭的详情对话框，列出目标仓库与分支、生效范围（仅当前会话）、当前状态、最近提交、本次资产名、变更文件数、跳过数量和完整错误信息；窄屏下也可以在对话框里点「立即同步」。
4. 「立即同步」会重新扫描本会话的资产并上传；同步中它保持焦点但显示为忙碌。失败时修正问题（例如网络或 Git 凭据）后点击「立即同步」或重新打开开关即可重试。
5. 再次点击开关即可关闭。关闭后不会启动后续上传；如果当时有上传正在进行，状态会变为「已关闭 · 正在完成当前上传…」，**已开始的推送仍可能完成**，但不会删除已推送的内容。新会话默认关闭。

切换通过 Host 的同一个操作完成：界面调用 `/dsh-github-asset-sync` RPC 的 `setEnabled`，Agent 工具调用 `github_asset_sync` 的 `set_enabled`，两边共用同一份会话状态。开关状态和最近一次同步结果保存在 `~/.dsh/data/dsh-github-asset-sync/state.json`（实际 DSH 数据目录随 `DSH_HOME` / 本机用户目录）。

## 自动识别哪些资产

- **Skills**：DSH 本地 skill provider 的根目录下、直接子目录包（含 `SKILL.md`）或直接放置的 `<name>.md`。根目录包括当前工作区 / Git 根目录下的 `.dsh/skills`、`.agents/skills`，以及 `~/.dsh/skills`、`~/.agents/skills`。
- **本地插件包**：含 `package.json` 且其中有 `dsh.bundle` 或 `dsh.client` 的目录。检查来源包括工作区 / Git 根目录的顶层目录，以及当前 profile 的 `package.json` 里 `link:` / `file:` 引用的本地包。
- **识别依据**：Host 直接观察当前会话的文件写入 / 编辑 / 删除（适用于 `write`、`edit`、`apply_patch` 等文件工具），并读取当前会话的 `workspace/changes` 变更摘要。首次打开开关或「立即同步」时，还会解析本会话历史里文件工具调用（如 `apply_patch` 的 patch 头）与 `workspace/changes` 摘要，因此即使当前 turn 尚未结束、插件刚安装，也能找到本会话之前生成的资产。`workspace/changes` 在 Git 仓库内还会覆盖由 shell 产生的变更；在仓库外用文件工具修改的文件也会列出其绝对路径。命中文件后会同步该文件所属的**整个资产目录**（不是只传单个文件）。
- 识别严格绑定当前会话的变更信号，不按全盘 mtime 猜测，因此不会把同一工作区内其他并行会话修改的资产误传。代价是：**不在 Git 仓库中、且只通过 shell 新建 / 修改的 skill 或插件**无法自动归因，请改用文件工具创建，或先把工作区纳入 Git。
- 不做递归 `**/SKILL.md` 发现；DSH 不把运行时注册、内置 skill 或没有落盘的虚拟 skill 当作本插件的上传对象。仅以本地文件系统上的资产为准。
- 删除整个 skill / 插件目录目前不会自动删除 GitHub 上的副本；删除 / 重命名资产包内的文件会随下一次整目录同步反映到远端。

## 上传路径：GitHub API 增量上传，Git 回退

1. **凭据探测（不弹窗、不保存 token）**：如果环境里有 `GH_TOKEN` 或 `GITHUB_TOKEN`，优先使用它；否则调用已登录的 GitHub CLI：`gh auth token`。`gh` 不在 `PATH` 时，Windows 还会检查 `%ProgramFiles%\GitHub CLI\gh.exe`、`%ProgramFiles(x86)%\GitHub CLI\gh.exe`、`%LOCALAPPDATA%\GitHub CLI\gh.exe` 等常见安装位置，也支持 `GH_PATH` 环境变量；其他平台检查 `/opt/homebrew/bin/gh`、`/usr/local/bin/gh`、`/usr/bin/gh`、`/snap/bin/gh`。
2. **GitHub API 快速路径**：拿到凭据后调用 GitHub Git Data API。读取远端分支最新提交的 tree，按 Git blob SHA 比较本地资产中的文件：未变化的内容不重复上传；变化或新增的文本文件（≤1 MiB 的 UTF-8）在新建 tree 时内联，二进制文件按需创建 blob（同内容的多个路径复用同一个 blob）；资产目录里已删除的文件用 `sha: null` 从 `base_tree` 删除。随后创建一个 commit 并更新分支引用。**不创建本地暂存克隆、不做 fetch / checkout / reset。** 如更新分支引用时远端被推进（HTTP 409/422），会重新读取最新树并重试一次，重试会复用已上传的 blob。
3. **Git 回退路径**：没有可用凭据、目标分支尚不存在、API 报错 / 限流 / 仓库过大，或分支保护使 API 无法更新引用时，自动回退到原有 `git clone/checkout/reset → 复制 → commit → push` 流程。回退使用本机 Git 凭据管理器；非快进推送仍会尝试一次 `pull --rebase` 后重推。
4. **可观测**：状态接口 / `github_asset_sync` 的 `status` 会给出 `Last upload path`；界面「详情」会显示「上传通道：GitHub API · 仅变更文件」或「Git · 本地暂存克隆回退」。提交信息中带 `Transport: github-api` 或 `Transport: git`。

限制：API 路径需要凭据有 `repo` 范围（`gh` 登录示例中的默认范围包含它）。目标分支不存在时 API 路径会失败并回退 Git，由 Git 创建分支；若仓库开启了禁止直推的分支保护，两种路径都需要走 PR，不会绕过保护。遇到无效的 `GH_TOKEN` 时不会自动改用其他 token，而是尝试 Git 回退（其凭据可能同样受该环境变量影响）。

## 版本历史与更新说明

每次资产发生变化（或该资产第一次纳入版本管理）时，同步会在**同一个 commit** 中写入：

1. **资产目录里的中文更新说明**：
   - 目录资产：`plugins/<name>/UPDATE.md` 或 `skills/<name>/UPDATE.md`
   - 单文件 skill：`skills/<name>.UPDATE.md`
   - 如果资产本身已经有同名文件，会保留它，依次改用 `UPDATE.dsh.md`、`UPDATE.sync.md`、`UPDATE.auto.md`。
   - 文件由插件自动生成，包含当前版本、最近更新时间、同步会话、上传通道、本次新增 / 修改 / 删除的文件清单，以及全部历史版本链接。
2. **版本索引**：`history/<skills|plugins>/<asset>/index.json`，记录所有版本的 id、递增序号、UTC 时间、同步会话、上传通道、变更文件列表与文件数。
3. **不可变快照**：`history/<skills|plugins>/<asset>/<versionId>/files/...` 保存该版本的全部资产文件，`.../UPDATE.md` 保存该版本当时的更新说明。`versionId` 形如 `v0001-20261223T160000Z`（每个资产独立递增序号 + UTC 时间）。
4. 主目录 `plugins/...` / `skills/...` 始终是最新版本；`history/` 不会被后续同步删除或裁剪，所以所有版本都保留在线上仓库，Git 提交历史也会继续保留。每版本会完整复制一份资产文件，线上仓库体积会随版本数增长。
5. 已有资产第一次参与同步时，即使资产文件没变，也会自动补建 `v0001` 基线；1.2.0 之前的历史仍可在 Git 提交历史中查看。新资产第一次同步直接创建 `v0001`。
6. 更新说明、版本索引和快照文件也经过与资产文件相同的跳过与安全过滤规则；不会进入快照的文件也不会出现在更新说明的清单中。详情中的「变更文件」统计该提交新增 / 修改 / 删除的全部路径（包括更新说明和历史快照）。

## 跳过与安全边界

- 不读取或保存 GitHub token；GitHub API 路径使用已有的 `GH_TOKEN` / `GITHUB_TOKEN` 或已登录的 `gh`，Git 回退调用本机 `git` 和 Git 凭据管理器（Git Credential Manager / VS Code 登录 GitHub 后写入系统凭据库的账号）。如果 `git push` 报认证错误，请先在终端确认该账号可推送目标仓库。
- 跳过 `.git`、`node_modules`、`__pycache__`、`.venv`、`venv`、符号链接，以及超过 20 MiB 的单个文件；单个资产超过 5000 个文件时整个资产跳过并计入跳过数量，不会上传半截内容。
- 跳过常见凭据文件名：`.env` 及其变体、`*.pem`、`*.key`、`*.p12`、`*.pfx`、`*.keystore`、`id_rsa*`、`id_ed25519*`、`credentials*`、`secrets*`、`.npmrc`、`.netrc`、`.pypirc`。`.env.example` / `.env.sample` / `.env.template` 保留。
- 对 2 MiB 以内的文本内容检查高置信度凭据特征（私钥块、GitHub token 前缀、AWS access key）；命中时跳过该文件并计入跳过数量。2–20 MiB 的文件仍可能包含未被扫描的敏感内容，请只同步自己确认安全的资产。
- 不向 GitHub 发送会话对话内容、系统提示或工具输出；只上传资产目录里的文件。提交信息包含 session id、资产名与 `Transport`，用于审计来源。
- 只接受无内嵌凭据的 `github.com` HTTPS 克隆地址或 `git@github.com:<owner>/<repo>.git` 地址。

## 更改仓库或分支

对助手说「把资产同步改到 `https://github.com/<owner>/<repo>.git` 的 `main` 分支」即可让助手调用 `github_asset_sync`：

```json
{ "action": "configure", "repoUrl": "https://github.com/<owner>/<repo>.git", "branch": "main" }
```

`configure` 只接受 HTTPS/SSH GitHub 仓库克隆地址和普通分支名。新配置在下次同步时生效；目标分支在远端不存在时，Git 回退路径会从当前默认分支创建。请确保该仓库至少有一个初始提交（建议先在 GitHub 建立 README）。

`github_asset_sync` 的其他动作：

- `status`：查看本会话的开关、最近状态、仓库、提交和错误。
- `set_enabled`：`{ "action": "set_enabled", "enabled": true }`，与界面开关等价。
- `sync_now`：立即扫描并上传；仅在开关已打开时可用。
- `configure`：`repoUrl` / `branch` 至少提供一项。

## 实现与限制

- Host 半在 `index.js`：发现资产、跟踪会话、管理按会话开关、持久化状态、探测 GitHub CLI 登录、执行 GitHub API 增量上传或 Git 回退，并提供 Host RPC 与 `github_asset_sync` 工具。Client 半在 `client.js`：在 `conversation.composer.dock` 注册开关、状态行和用 `useDocumentPortal()` 挂载的「详情」对话框，样式只使用 DSH 主题 token。
- Git 回退使用插件私有目录 `~/.dsh/data/dsh-github-asset-sync/repo` 作为提交暂存克隆。每次推送前重置到 `origin/<branch>`，然后整目录覆盖资产、`git add -A`、提交并推送。并发同步按单一队列串行执行；非快进推送会尝试一次 `pull --rebase` 后重推。走 GitHub API 时不会创建或使用这个克隆。
- 只在会话顶层 turn 结束时触发；子 Agent 会话不拥有独立开关。手动关闭不会中止已经启动的 `git push`。首次开启会读取本会话已有的 `workspace/changes` 摘要与文件工具历史；内容相同的文件不会产生新提交。
- 状态文件和 GitHub API 上传依赖 Host 进程与网络；Git 回退另外依赖本机 `git` 可执行文件和凭据。如果 Git 凭据管理器需要交互同意而后台进程无法弹出窗口，请先在终端完成一次 `git ls-remote <repo-url>` 或登录。
- 不负责创建 GitHub 仓库，也不绕过审批 / 权限；DSH 工具调用仍受当前会话权限策略约束。

## 验证

在工作区目录运行：

```powershell
node --check index.js
node --check client.js
node tests/host.test.mjs
```

`tests/host.test.mjs` 覆盖资产路径识别、仅按显式会话命中发现资产、敏感 / 依赖文件跳过、本地 bare Git 仓库的「首次推送 → 已是最新 → 优化后再推送（v0002）」流程、模拟 GitHub API 的增量上传 / 二进制 blob / 文件删除 / 非快进重试 / 历史快照追加，以及单文件 skill 和 `UPDATE.md` 名称冲突。
