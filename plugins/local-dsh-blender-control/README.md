# Blender 场景控制

这个 DSH 原生插件把本机 Blender 接入为 4 个工具，让对话中的 Agent 可以直接驱动 Blender 建模、修改场景和出图，不需要手工配置 MCP 或额外启动服务器。

## 工具

| 工具 | 用途 |
|---|---|
| `blender_status` | 检查 Blender 是否可用，返回已解析的可执行文件和版本。 |
| `blender_run` | 在隔离的后台 Blender 进程里运行 `bpy` Python 脚本；可打开已有 `.blend` 作为输入，执行内联 `script` 或 `.py` 文件 `scriptPath`，并用 `outputFile` 保存结果。 |
| `blender_render` | 从保存好的 `.blend` 渲染一张静帧到 PNG / JPEG / WebP，可覆盖相机、引擎、帧、分辨率、采样数和透明背景。不会修改源工程。 |
| `blender_open` | 启动 Blender 图形界面并打开指定的 `.blend` 工程，返回新窗口的进程 PID。 |

所有路径均支持相对路径，相对于当前 DSH 会话的工作目录解析。绝对路径原样使用。

## 在 DSH 中怎么用

直接用自然语言描述任务即可，例如：

- “调用 Blender 工具建一个包含球体、平面和相机的场景，保存为 `demo.blend`，再渲染一张 800×600 的预览图。”
- “打开 `demo.blend`，把球体改成金属材质，另存为 `demo-metal.blend` 并重新渲染。”
- “在 Blender 里打开 `demo.blend` 让我看看。”

`blender_run` 的脚本在 Blender 内以 `__main__` 执行。脚本给 `RESULT` 赋值一个可 JSON 序列化的字典，可以把结构化结果返回给 DSH；脚本的 `print` 输出也会出现在工具结果里。示例：

```python
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, location=(0, 0, 1))
sphere = bpy.context.active_object
sphere.name = "DSH_Sphere"
RESULT = {"name": sphere.name, "vertices": len(sphere.data.vertices)}
```

调用 `blender_run` 时传入 `outputFile: "demo.blend"`，脚本成功结束后 Blender 会保存场景。**不传 `outputFile` 时插件不会额外保存；除非脚本自己调用 `bpy.ops.wm.save_as_mainfile(...)` 等 API 保存，否则后台进程退出后本次改动会丢弃。**

## 行为与限制

- 后台脚本用 `--factory-startup` 启动，保证行为可复现；不要依赖用户界面中的临时状态、未保存场景或第三方插件。启动场景默认包含 Camera、Cube、Light，若要空白场景可在脚本中调用 `bpy.ops.wm.read_factory_settings(use_empty=True)`。
- `blender_run` 每次都是独立的后台进程，并非常驻连接；请通过 `.blend` 文件传递场景。`blender_open` 打开的是另一个独立 GUI 窗口，在窗口里手工改动后需保存，DSH 的后续调用才能从磁盘读到这些改动。
- 脚本以当前 Windows 用户的权限运行，能力相当于在 Blender 的 Python 控制台里执行代码，请只运行可信脚本。工具会执行超时终止。当前随附配置为：默认脚本超时 180 秒、渲染超时 600 秒、上限 1800 秒；这些值可在插件配置的 `defaultTimeoutSeconds`、`defaultRenderTimeoutSeconds`、`maxTimeoutSeconds` 中调整。
- 当前安装的 Blender 5.2.6 LTS 中可用的引擎标识为 `BLENDER_EEVEE`、`BLENDER_WORKBENCH`、`CYCLES`。`blender_render` 会在需要时启用内置 Cycles 并自动选择对应采样设置；未传 `engine` 时沿用工程文件里保存的引擎。
- `blender_render` 的输出格式由扩展名决定：`.png`、`.jpg`/`.jpeg`、`.webp`。透明背景仅支持 PNG 和 WebP：使用 `transparent: true`；对 JPEG 使用 `transparent: true` 会返回明确错误，提示改用 PNG/WebP 或关闭透明背景。
- 渲染使用 `CYCLES` 时，默认设备沿用工程里的设置；已验证 `BLENDER_EEVEE` 与 `CYCLES`（CPU）。

## 本机安装位置

- Blender 5.2.6 LTS：`C:\Users\minor\AppData\Local\Programs\Blender Foundation\Blender 5.2\blender.exe`
- 开始菜单快捷方式：`Blender 5.2`
- 命令行入口：`blender`（`C:\Users\minor\bin\blender.cmd`）
- 插件源码目录：`F:\deepseek\work\dsh-blender`
- 插件配置项：`executable`、`defaultTimeoutSeconds`、`defaultRenderTimeoutSeconds`、`maxTimeoutSeconds`、`maxOutputBytes`。

若以后移动了 Blender，可在插件配置中更新 `executable`；未配置时插件会按 `BLENDER_EXE` / `BLENDER_PATH`、本机默认安装位置和 `PATH` 中的 `blender.exe` 依次查找。

## 验证情况

2026-12-23 在本机完成以下验证：

- 从官方发布目录下载的 Blender 5.2.6 LTS Windows x64 ZIP 与官方 SHA-256 一致；安装后 `blender --version` 与 DSH 的 `blender_status` 均返回 `Blender 5.2.6 LTS`。
- 通过 DSH 安装并启用了 `@local/dsh-blender-control`，随后在真实 DSH 会话中调用 `blender_status`、`blender_run`、`blender_render`、`blender_open` 均成功。
- 真实调用创建了 `F:\deepseek\work\blender-dsh-demo\dsh-blender-demo.blend`（10 个对象）并渲染为 960×600 PNG；`tests/out/smoke-run.log` 记录了保存、重新打开修改、EEVEE、CYCLES、预期异常和 GUI 进程检查。
- `blender_render` 的透明 PNG 已实测包含 Alpha（0–255）；对 JPEG 传 `transparent: true` 会明确拒绝且不生成文件。

边界：插件管理页中的图标渲染和本地化标签显示仅做了静态资源检查（图标为有效 SVG，JSON 可解析），未做浏览器截图级目视验证；工具能力本身已通过运行时实际调用验证。
