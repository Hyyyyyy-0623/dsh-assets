# DSH 资产仓库

这里保存通过 `dsh-github-asset-sync` 从 DeepSeek Harness 会话同步到 GitHub 的 skill 和本地插件。

## 资产索引

### 插件

| 资产 | 中文说明 |
| --- | --- |
| [`local-dsh-github-asset-sync`](plugins/local-dsh-github-asset-sync/README.md) | 在输入框下方提供按会话保存的自动同步开关；把当前会话新建或优化过的 skill 与本地 DSH 插件通过 GitHub API 增量上传（仅发送变更文件），API 不可用时回退 Git。支持 GitHub CLI / `GH_TOKEN`、手动开关、立即同步和详情查看。 |
| [`local-dsh-session-skill-shelf`](plugins/local-dsh-session-skill-shelf/README.md) | 在左侧栏提供「可用 Skill」全局目录与启停开关，并在会话标题旁提供当前会话的技能架；可搜索、刷新并一键发送 `/skill-name` 调用。 |

### Skills

当前暂无同步的 skill。新 skill 会存放在 `skills/<名称>/`；请在其目录中提供中文说明（如 `README.md`）。

## 目录约定

- `skills/<name>/` — DSH skill 包（通常包含 `SKILL.md`；中文说明放在同目录的 `README.md`）
- `plugins/<package-name>/` — 本地 DSH 插件包（中文说明放在目录内的 `README.md`）

`@scope/name` 形式的包名会存为 `scope-name`，例如 `@local/dsh-github-asset-sync` 存放在 `plugins/local-dsh-github-asset-sync/`。

## 中文说明约定

每个资产目录应包含中文说明（`README.md` 或其他中文文档）。如果缺少，应补充资产用途、入口和限制，不要只依赖英文说明。

---

## English

This repository contains DSH skills and local DeepSeek Harness plugins synced from DeepSeek Harness sessions by `dsh-github-asset-sync`.

- `skills/<name>/` — DSH skill bundles
- `plugins/<package-name>/` — local DSH plugin bundles

Only files under the synced asset directories are uploaded. Node modules, VCS folders, symlinks, oversized files, and common credential filenames are skipped.
