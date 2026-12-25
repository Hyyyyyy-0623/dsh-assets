/**
 * DSH host tools for driving Blender from the local machine.
 *
 * The plugin keeps Blender behind small, explicit tools:
 *   - blender_status: locate Blender and read its version
 *   - blender_run: run bpy/Python in an isolated background process and save a .blend
 *   - blender_render: render a still from a .blend without modifying the source
 *   - blender_open: open a .blend in the interactive Blender UI
 */

import { spawn } from 'node:child_process'
import { constants as fsConstants } from 'node:fs'
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))
const BOOTSTRAP_SCRIPT = join(PLUGIN_DIR, 'python', 'bootstrap.py')
const RENDER_SCRIPT = join(PLUGIN_DIR, 'python', 'render.py')

export const inject = ['tools']

const DEFAULTS = {
  executable: '',
  defaultTimeoutSeconds: 180,
  defaultRenderTimeoutSeconds: 600,
  maxTimeoutSeconds: 1800,
  maxOutputBytes: 131072,
}

const COMMON_OUTPUT = {
  schema: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      message: { type: 'string' },
    },
    required: ['ok', 'message'],
    additionalProperties: true,
  },
  render(_args, value) {
    if (value !== null && typeof value === 'object' && typeof value.message === 'string') {
      return [{ type: 'text', text: value.message }]
    }
    return [{ type: 'text', text: JSON.stringify(value) }]
  },
}

const TOOL_TIMEOUT_BUFFER_MS = 120_000

function errorMessage(error) {
  if (error instanceof Error) return error.message
  return String(error)
}

function failure(message, details = {}) {
  return { ok: false, message, ...details }
}

function normalizeConfig(raw) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const numberOr = (value, fallback, minimum, maximum) => {
    const parsed = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(parsed)) return fallback
    return Math.min(maximum, Math.max(minimum, Math.floor(parsed)))
  }
  const maxTimeoutSeconds = numberOr(source.maxTimeoutSeconds, DEFAULTS.maxTimeoutSeconds, 5, 7200)
  return {
    executable: typeof source.executable === 'string' ? source.executable.trim().replace(/^"(.*)"$/, '$1') : DEFAULTS.executable,
    defaultTimeoutSeconds: numberOr(source.defaultTimeoutSeconds, DEFAULTS.defaultTimeoutSeconds, 1, maxTimeoutSeconds),
    defaultRenderTimeoutSeconds: numberOr(source.defaultRenderTimeoutSeconds, DEFAULTS.defaultRenderTimeoutSeconds, 1, maxTimeoutSeconds),
    maxTimeoutSeconds,
    maxOutputBytes: numberOr(source.maxOutputBytes, DEFAULTS.maxOutputBytes, 4096, 1048576),
  }
}

function createCollector(limit) {
  const chunks = []
  let stored = 0
  let total = 0
  return {
    push(chunk) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
      total += buffer.length
      if (stored < limit) {
        const part = buffer.subarray(0, Math.min(buffer.length, limit - stored))
        chunks.push(Buffer.from(part))
        stored += part.length
      }
    },
    text() {
      const text = Buffer.concat(chunks).toString('utf8')
      if (total <= stored) return text
      return `${text}\n... [output truncated: ${total - stored} bytes omitted]`
    },
    truncated() {
      return total > stored
    },
  }
}

/**
 * Spawn without a shell, drain both pipes, and enforce an overall deadline.
 * Resolves (rather than rejects) for process errors so callers can include
 * Blender's own diagnostics in the tool result.
 */
function runProcess(file, args, options = {}) {
  const limit = options.maxOutputBytes ?? DEFAULTS.maxOutputBytes
  const started = Date.now()
  if (options.signal?.aborted) {
    return Promise.resolve({
      code: null,
      signal: null,
      error: null,
      timedOut: false,
      aborted: true,
      stdout: '',
      stderr: '',
      stdoutTruncated: false,
      stderrTruncated: false,
      elapsedMs: 0,
    })
  }
  return new Promise((resolvePromise) => {
    let child
    try {
      child = spawn(file, args, {
        cwd: options.cwd,
        env: { ...process.env, ...(options.env ?? {}) },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolvePromise({
        code: null,
        signal: null,
        error: errorMessage(error),
        timedOut: false,
        aborted: false,
        stdout: '',
        stderr: '',
        stdoutTruncated: false,
        stderrTruncated: false,
        elapsedMs: Date.now() - started,
      })
      return
    }

    const stdout = createCollector(limit)
    const stderr = createCollector(limit)
    let settled = false
    let timedOut = false
    let aborted = false
    let timer
    let killTimer

    const cleanup = () => {
      if (timer) clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      options.signal?.removeEventListener('abort', onAbort)
    }
    const settle = (value) => {
      if (settled) return
      settled = true
      cleanup()
      resolvePromise(value)
    }
    const terminate = () => {
      try {
        child.kill()
      } catch {
        // The process may already have exited.
      }
      if (!killTimer) {
        killTimer = setTimeout(() => {
          try {
            child.kill('SIGKILL')
          } catch {
            // Best-effort hard stop after the graceful kill.
          }
        }, 2000)
        killTimer.unref?.()
      }
    }
    const onAbort = () => {
      aborted = true
      terminate()
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })

    child.stdout?.on('data', (chunk) => stdout.push(chunk))
    child.stderr?.on('data', (chunk) => stderr.push(chunk))
    child.on('error', (error) => {
      settle({
        code: null,
        signal: null,
        error: errorMessage(error),
        timedOut,
        aborted,
        stdout: stdout.text(),
        stderr: stderr.text(),
        stdoutTruncated: stdout.truncated(),
        stderrTruncated: stderr.truncated(),
        elapsedMs: Date.now() - started,
      })
    })
    child.on('close', (code, signal) => {
      settle({
        code,
        signal,
        error: null,
        timedOut,
        aborted,
        stdout: stdout.text(),
        stderr: stderr.text(),
        stdoutTruncated: stdout.truncated(),
        stderrTruncated: stderr.truncated(),
        elapsedMs: Date.now() - started,
      })
    })

    if (options.timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true
        terminate()
      }, options.timeoutMs)
      timer.unref?.()
    }
  })
}

function executableCandidates(config) {
  const candidates = []
  if (config.executable) candidates.push(config.executable)
  for (const name of ['BLENDER_EXE', 'BLENDER_PATH']) {
    if (typeof process.env[name] === 'string' && process.env[name].trim()) {
      candidates.push(process.env[name].trim().replace(/^"(.*)"$/, '$1'))
    }
  }
  const local = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files'
  candidates.push(
    join(local, 'Programs', 'Blender Foundation', 'Blender 5.2', 'blender.exe'),
    join(programFiles, 'Blender Foundation', 'Blender 5.2', 'blender.exe'),
  )
  for (const directory of (process.env.PATH || '').split(';')) {
    if (!directory) continue
    candidates.push(join(directory, 'blender.exe'))
  }
  return [...new Set(candidates.filter((candidate) => typeof candidate === 'string' && candidate.length > 0))]
}

async function findExecutable(config) {
  for (const candidate of executableCandidates(config)) {
    try {
      const info = await stat(candidate)
      if (!info.isFile()) continue
      await access(candidate, fsConstants.X_OK)
      return resolve(candidate)
    } catch {
      // Try the next configured or conventional location.
    }
  }
  return null
}

async function requireExecutable(config) {
  const executable = await findExecutable(config)
  if (!executable) {
    throw new Error('找不到 Blender 可执行文件。请确认安装路径，或配置 executable。')
  }
  return executable
}

function sessionDirectory(ctx, exec) {
  const session = exec?.agent?.session
  if (session) {
    try {
      const workingDirectory = ctx.get('workingDirectory')
      const value = workingDirectory?.get?.(session)
      if (typeof value === 'string' && value.trim()) return resolve(value)
    } catch {
      // Fall back to the session header or process cwd below.
    }
    if (typeof session.cwd === 'string' && session.cwd.trim()) return resolve(session.cwd)
  }
  return process.cwd()
}

function resolveUserPath(value, base) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('路径不能为空。')
  const expanded = value.trim()
  return isAbsolute(expanded) ? resolve(expanded) : resolve(base, expanded)
}

async function ensureReadableFile(path, label) {
  let info
  try {
    info = await stat(path)
  } catch {
    throw new Error(`${label} 不存在：${path}`)
  }
  if (!info.isFile()) throw new Error(`${label} 不是文件：${path}`)
  await access(path, fsConstants.R_OK)
}

function requireBlendExtension(path, label) {
  if (extname(path).toLowerCase() !== '.blend') {
    throw new Error(`${label} 必须是 .blend 文件：${path}`)
  }
}

function normalizeTimeout(value, fallback, maximum) {
  if (value === undefined || value === null) return fallback
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1) {
    throw new Error('timeoutSeconds 必须是正整数。')
  }
  if (value > maximum) throw new Error(`timeoutSeconds 不能超过 ${maximum}。`)
  return value
}

function normalizeOptionalInteger(value, label, minimum, maximum) {
  if (value === undefined || value === null) return null
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${label} 必须是 ${minimum} 到 ${maximum} 之间的整数。`)
  }
  return value
}

function clipText(text, limit = 8000) {
  if (typeof text !== 'string') return ''
  const trimmed = text.trim()
  if (trimmed.length <= limit) return trimmed
  return `${trimmed.slice(0, limit)}\n... [truncated ${trimmed.length - limit} characters]`
}

function compactTail(text, limit = 5000) {
  if (typeof text !== 'string') return ''
  const trimmed = text.trim()
  if (trimmed.length <= limit) return trimmed
  return `... [earlier output omitted]\n${trimmed.slice(-limit)}`
}

function processFailureDetails(proc) {
  const detail = {
    exitCode: proc.code ?? null,
    signal: proc.signal ?? null,
    timedOut: Boolean(proc.timedOut),
    elapsedSeconds: Math.round(proc.elapsedMs / 10) / 100,
  }
  if (proc.error) detail.processError = proc.error
  return detail
}

function processDiagnostics(proc) {
  const sections = []
  if (proc.error) sections.push(`进程错误：${proc.error}`)
  if (proc.stderr?.trim()) sections.push(`stderr:\n${compactTail(proc.stderr)}`)
  if (proc.stdout?.trim()) sections.push(`stdout:\n${compactTail(proc.stdout)}`)
  return sections.join('\n')
}

async function readJsonMaybe(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

function formatDuration(seconds) {
  if (seconds < 1) return `${Math.max(1, Math.round(seconds * 1000))} ms`
  return `${seconds.toFixed(2)} s`
}

function summaryLine(summary) {
  if (!summary || typeof summary !== 'object') return ''
  const parts = []
  if (Number.isInteger(summary.objectCount)) parts.push(`${summary.objectCount} 个对象`)
  if (typeof summary.renderEngine === 'string') parts.push(`引擎 ${summary.renderEngine}`)
  if (typeof summary.camera === 'string' && summary.camera) parts.push(`相机 ${summary.camera}`)
  if (Number.isFinite(summary.frame)) parts.push(`帧 ${summary.frame}`)
  if (Array.isArray(summary.resolution) && summary.resolution.length === 2) {
    parts.push(`分辨率 ${summary.resolution[0]}×${summary.resolution[1]}`)
  }
  return parts.join('，')
}

function buildScriptSuccess(wrapper, extra) {
  const summary = wrapper.summary && typeof wrapper.summary === 'object' ? wrapper.summary : null
  const lines = []
  lines.push(`Blender 脚本已完成，用时 ${formatDuration(extra.elapsedSeconds)}。`)
  if (extra.outputFile) {
    lines.push(`已保存场景：${extra.outputFile}`)
  } else {
    lines.push('未提供 outputFile：插件没有额外另存。若脚本没有自行保存文件，临时后台进程退出后本次改动不会保留。')
  }
  const summaryText = summaryLine(summary)
  if (summaryText) lines.push(`场景摘要：${summaryText}。`)
  if (summary && Array.isArray(summary.objects) && summary.objects.length > 0) {
    const names = summary.objects.map((item) => `${item.name} (${item.type})`).join(', ')
    lines.push(`对象：${clipText(names, 2500)}`)
    if (summary.objectCount > summary.objects.length) {
      lines.push(`（仅列出前 ${summary.objects.length} 个对象，共 ${summary.objectCount} 个。）`)
    }
  }
  if (wrapper.result !== undefined && wrapper.result !== null) {
    let json
    try {
      json = JSON.stringify(wrapper.result)
    } catch {
      json = String(wrapper.result)
    }
    if (typeof json === 'string' && json.length > 0) lines.push(`RESULT = ${clipText(json, 6000)}`)
  }
  if (typeof wrapper.stdout === 'string' && wrapper.stdout.trim()) {
    lines.push(`脚本 stdout:\n${clipText(wrapper.stdout)}`)
  }
  if (typeof wrapper.stderr === 'string' && wrapper.stderr.trim()) {
    lines.push(`脚本 stderr:\n${clipText(wrapper.stderr)}`)
  }
  return {
    ok: true,
    message: lines.join('\n'),
    inputFile: extra.inputFile ?? null,
    outputFile: extra.outputFile ?? null,
    saved: extra.outputFile ? true : null,
    savedByPlugin: Boolean(extra.outputFile),
    elapsedSeconds: extra.elapsedSeconds,
    result: wrapper.result ?? null,
    scriptStdout: typeof wrapper.stdout === 'string' ? wrapper.stdout : '',
    scriptStderr: typeof wrapper.stderr === 'string' ? wrapper.stderr : '',
    summary,
  }
}

function buildScriptFailure(wrapper, proc, extra) {
  const lines = [`Blender 脚本执行失败（用时 ${formatDuration(extra.elapsedSeconds)}）。`]
  if (wrapper?.error?.type || wrapper?.error?.message) {
    lines.push(`错误：${wrapper.error.type ?? 'Error'}: ${wrapper.error.message ?? ''}`.trim())
  }
  if (typeof wrapper?.traceback === 'string' && wrapper.traceback.trim()) {
    lines.push(clipText(wrapper.traceback, 7000))
  }
  if (typeof wrapper?.stdout === 'string' && wrapper.stdout.trim()) {
    lines.push(`脚本 stdout:\n${clipText(wrapper.stdout, 4000)}`)
  }
  if (typeof wrapper?.stderr === 'string' && wrapper.stderr.trim()) {
    lines.push(`脚本 stderr:\n${clipText(wrapper.stderr, 4000)}`)
  }
  const diagnostics = processDiagnostics(proc)
  if (diagnostics) lines.push(`Blender 进程输出：\n${diagnostics}`)
  return {
    ok: false,
    message: lines.join('\n'),
    inputFile: extra.inputFile ?? null,
    outputFile: extra.outputFile ?? null,
    savedByPlugin: false,
    elapsedSeconds: extra.elapsedSeconds,
    exitCode: proc.code ?? null,
    timedOut: Boolean(proc.timedOut),
    ...(wrapper?.summary ? { summary: wrapper.summary } : {}),
  }
}

function normalizeRenderFormat(path) {
  const extension = extname(path).toLowerCase()
  if (extension === '.png') return { format: 'PNG', extension: '.png' }
  if (extension === '.jpg' || extension === '.jpeg') return { format: 'JPEG', extension }
  if (extension === '.webp') return { format: 'WEBP', extension }
  throw new Error('outputFile 的扩展名必须是 .png、.jpg、.jpeg 或 .webp。')
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)

  ctx.tools.register({
    name: 'blender_status',
    description: 'Check whether Blender is installed and available to DSH. Returns the resolved executable path, Blender version, and the names of the Blender control tools.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    output: COMMON_OUTPUT,
    timeoutMs: 30_000,
    isConcurrencySafe: () => true,
    async execute(_rawArgs, exec) {
      try {
        const executable = await findExecutable(config)
        if (!executable) {
          return failure(
            '未找到 Blender。请将 Blender 安装到默认位置，或在插件配置中用 executable 指定 blender.exe 的完整路径。',
            { installed: false, searchedExecutable: config.executable || null },
          )
        }
        const proc = await runProcess(executable, ['--version'], {
          timeoutMs: 15_000,
          maxOutputBytes: config.maxOutputBytes,
          signal: exec.signal,
          env: { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
        })
        const versionLine = proc.stdout.split(/\r?\n/).map((line) => line.trim()).find((line) => line.startsWith('Blender ')) || ''
        if (proc.timedOut || proc.aborted || proc.code !== 0 || !versionLine) {
          const extra = processDiagnostics(proc)
          return failure(`找到 Blender，但读取版本失败。${extra ? `\n${extra}` : ''}`, {
            installed: true,
            executable,
            ...processFailureDetails(proc),
          })
        }
        return {
          ok: true,
          message: `Blender 已就绪：${versionLine}\n可执行文件：${executable}\nDSH 工具：blender_run、blender_render、blender_open`,
          installed: true,
          version: versionLine,
          executable,
          tools: ['blender_run', 'blender_render', 'blender_open'],
        }
      } catch (error) {
        return failure(`检查 Blender 状态失败：${errorMessage(error)}`)
      }
    },
  })

  ctx.tools.register({
    name: 'blender_run',
    description: 'Run Python (`bpy`) inside Blender in an isolated background process. It can open an existing .blend as inputFile, execute an inline script or a .py scriptPath, optionally save to outputFile, and returns stdout, traceback, a compact scene summary, and the JSON value the script assigns to RESULT. Changes are NOT persisted unless outputFile is provided (or the script explicitly saves its own file). Blender exits when the script finishes, so this does not edit a scene currently open in the interactive GUI. Use blender_render for still images and blender_open to inspect the saved file in the GUI.',
    parameters: {
      type: 'object',
      properties: {
        script: {
          type: 'string',
          description: 'Inline Python source to execute as __main__ inside Blender. Assign a JSON-serializable dict to RESULT to return structured data. Provide exactly one of script or scriptPath.',
        },
        scriptPath: {
          type: 'string',
          description: 'Path to a .py file to run inside Blender. Relative paths resolve against the session workspace. Provide exactly one of script or scriptPath.',
        },
        inputFile: {
          type: 'string',
          description: 'Optional existing .blend file to open before running the script. Relative paths resolve against the session workspace.',
        },
        outputFile: {
          type: 'string',
          description: 'Optional path where Blender saves the .blend after the script succeeds. Required to keep modifications. An existing file at this path is overwritten.',
        },
        timeoutSeconds: {
          type: 'integer',
          minimum: 1,
          maximum: config.maxTimeoutSeconds,
          description: `Maximum runtime in seconds for this plugin. Defaults to ${config.defaultTimeoutSeconds}; the configured maximum is ${config.maxTimeoutSeconds}.`,
        },
      },
      required: [],
      additionalProperties: false,
    },
    output: COMMON_OUTPUT,
    timeoutMs: config.maxTimeoutSeconds * 1000 + TOOL_TIMEOUT_BUFFER_MS,
    async execute(rawArgs, exec) {
      let temporaryDirectory
      let inputFile
      let outputFile
      try {
        const args = rawArgs !== null && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {}
        const hasInline = typeof args.script === 'string' && args.script.trim().length > 0
        const hasPath = typeof args.scriptPath === 'string' && args.scriptPath.trim().length > 0
        if (hasInline === hasPath) {
          return failure('必须且只能提供 script 或 scriptPath 之一。')
        }
        if (args.script !== undefined && typeof args.script !== 'string') return failure('script 必须是字符串。')
        if (args.scriptPath !== undefined && typeof args.scriptPath !== 'string') return failure('scriptPath 必须是字符串。')
        if (args.inputFile !== undefined && typeof args.inputFile !== 'string') return failure('inputFile 必须是字符串。')
        if (args.outputFile !== undefined && typeof args.outputFile !== 'string') return failure('outputFile 必须是字符串。')
        const timeoutSeconds = normalizeTimeout(args.timeoutSeconds, config.defaultTimeoutSeconds, config.maxTimeoutSeconds)
        const executable = await requireExecutable(config)
        const base = sessionDirectory(ctx, exec)
        if (args.inputFile) {
          inputFile = resolveUserPath(args.inputFile, base)
          requireBlendExtension(inputFile, 'inputFile')
          await ensureReadableFile(inputFile, 'inputFile')
        }
        if (args.outputFile) {
          outputFile = resolveUserPath(args.outputFile, base)
          requireBlendExtension(outputFile, 'outputFile')
          await mkdir(dirname(outputFile), { recursive: true })
        }

        temporaryDirectory = await mkdtemp(join(tmpdir(), 'dsh-blender-'))
        let scriptFile
        if (hasPath) {
          scriptFile = resolveUserPath(args.scriptPath, base)
          if (extname(scriptFile).toLowerCase() !== '.py') throw new Error('scriptPath 必须是 .py 文件。')
          await ensureReadableFile(scriptFile, 'scriptPath')
        } else {
          scriptFile = join(temporaryDirectory, 'inline_script.py')
          await writeFile(scriptFile, args.script, { encoding: 'utf8' })
        }
        const resultPath = join(temporaryDirectory, 'result.json')
        const blenderArgs = ['--background', '--factory-startup']
        if (inputFile) blenderArgs.push(inputFile)
        blenderArgs.push(
          '--python-exit-code', '1',
          '--python', BOOTSTRAP_SCRIPT,
          '--', '--script', scriptFile, '--result', resultPath,
        )
        if (outputFile) blenderArgs.push('--save', outputFile)

        const proc = await runProcess(executable, blenderArgs, {
          cwd: base,
          timeoutMs: timeoutSeconds * 1000,
          maxOutputBytes: config.maxOutputBytes,
          signal: exec.signal,
          env: { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
        })
        const elapsedSeconds = Math.round(proc.elapsedMs / 10) / 100
        const extra = { elapsedSeconds, inputFile: inputFile ?? null, outputFile: outputFile ?? null }
        if (proc.aborted) return buildScriptFailure(null, { ...proc, timedOut: false }, extra)
        const wrapper = await readJsonMaybe(resultPath)
        if (proc.timedOut) {
          return buildScriptFailure(wrapper, proc, { ...extra, elapsedSeconds: timeoutSeconds })
        }
        if (!wrapper) {
          const details = processDiagnostics(proc)
          return failure(
            `Blender 未返回脚本结果（退出码 ${proc.code ?? '未知'}，用时 ${formatDuration(elapsedSeconds)}）。${details ? `\n${details}` : ''}`,
            { ...extra, ...processFailureDetails(proc) },
          )
        }
        if (!wrapper.ok || proc.code !== 0) return buildScriptFailure(wrapper, proc, extra)
        if (outputFile) {
          const savedInfo = await stat(outputFile).catch(() => null)
          if (!savedInfo?.isFile() || savedInfo.size === 0) {
            return failure(`Blender 脚本报告成功，但未找到已保存的场景：${outputFile}`, { ...extra, saved: false })
          }
        }
        return buildScriptSuccess(wrapper, extra)
      } catch (error) {
        return failure(`无法运行 Blender 脚本：${errorMessage(error)}`, {
          ...(inputFile ? { inputFile } : {}),
          ...(outputFile ? { outputFile } : {}),
        })
      } finally {
        if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {})
      }
    },
  })

  ctx.tools.register({
    name: 'blender_render',
    description: 'Render a still image from a saved .blend file in background Blender. The source .blend is not modified. Output format follows outputFile extension: .png, .jpg/.jpeg, or .webp. Supports optional camera, engine, frame, width, height, samples, and transparent background overrides (transparent requires PNG or WebP). On Blender 5.2 the engine identifiers are BLENDER_EEVEE, BLENDER_WORKBENCH, and CYCLES. When engine is omitted, the engine stored in the file is used. The rendered image and status are saved at outputFile; the tool returns the path, engine, resolution, and timing.',
    parameters: {
      type: 'object',
      properties: {
        inputFile: {
          type: 'string',
          description: '.blend scene to render. Relative paths resolve against the session workspace.',
        },
        outputFile: {
          type: 'string',
          description: 'Destination image path. Extension selects PNG, JPEG, or WebP; parent directories are created.',
        },
        camera: {
          type: 'string',
          description: 'Optional camera object name to make the active scene camera for this render.',
        },
        engine: {
          type: 'string',
          enum: ['BLENDER_EEVEE', 'BLENDER_WORKBENCH', 'CYCLES'],
          description: 'Optional render engine override. Omit to use the engine saved in the .blend.',
        },
        frame: {
          type: 'integer',
          description: 'Optional frame number to render.',
        },
        width: {
          type: 'integer',
          minimum: 1,
          maximum: 16384,
          description: 'Optional output width in pixels.',
        },
        height: {
          type: 'integer',
          minimum: 1,
          maximum: 16384,
          description: 'Optional output height in pixels.',
        },
        samples: {
          type: 'integer',
          minimum: 1,
          maximum: 4096,
          description: 'Optional render sample count. Applies to the selected EEVEE or Cycles engine.',
        },
        transparent: {
          type: 'boolean',
          description: 'Optional background override. true renders transparent alpha and requires a PNG or WebP outputFile; false renders an opaque background.',
        },
        timeoutSeconds: {
          type: 'integer',
          minimum: 1,
          maximum: config.maxTimeoutSeconds,
          description: `Maximum runtime in seconds for this plugin. Defaults to ${config.defaultRenderTimeoutSeconds}; the configured maximum is ${config.maxTimeoutSeconds}.`,
        },
      },
      required: ['inputFile', 'outputFile'],
      additionalProperties: false,
    },
    output: COMMON_OUTPUT,
    timeoutMs: config.maxTimeoutSeconds * 1000 + TOOL_TIMEOUT_BUFFER_MS,
    async execute(rawArgs, exec) {
      let temporaryDirectory
      try {
        const args = rawArgs !== null && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {}
        if (typeof args.inputFile !== 'string' || !args.inputFile.trim()) return failure('inputFile 是必填的 .blend 路径。')
        if (typeof args.outputFile !== 'string' || !args.outputFile.trim()) return failure('outputFile 是必填的图像路径。')
        if (args.camera !== undefined && typeof args.camera !== 'string') return failure('camera 必须是相机对象名称字符串。')
        if (args.engine !== undefined && !['BLENDER_EEVEE', 'BLENDER_WORKBENCH', 'CYCLES'].includes(args.engine)) {
          return failure('engine 必须是 BLENDER_EEVEE、BLENDER_WORKBENCH 或 CYCLES。')
        }
        if (args.transparent !== undefined && typeof args.transparent !== 'boolean') return failure('transparent 必须是布尔值。')
        const frame = normalizeOptionalInteger(args.frame, 'frame', -1048576, 1048576)
        const width = normalizeOptionalInteger(args.width, 'width', 1, 16384)
        const height = normalizeOptionalInteger(args.height, 'height', 1, 16384)
        const samples = normalizeOptionalInteger(args.samples, 'samples', 1, 4096)
        const timeoutSeconds = normalizeTimeout(args.timeoutSeconds, config.defaultRenderTimeoutSeconds, config.maxTimeoutSeconds)
        const executable = await requireExecutable(config)
        const base = sessionDirectory(ctx, exec)
        const inputFile = resolveUserPath(args.inputFile, base)
        const outputFile = resolveUserPath(args.outputFile, base)
        requireBlendExtension(inputFile, 'inputFile')
        await ensureReadableFile(inputFile, 'inputFile')
        const { format } = normalizeRenderFormat(outputFile)
        if (format === 'JPEG' && args.transparent === true) {
          return failure('JPEG 不支持透明背景。请将 outputFile 改为 .png 或 .webp，或设置 transparent:false。')
        }
        await mkdir(dirname(outputFile), { recursive: true })

        temporaryDirectory = await mkdtemp(join(tmpdir(), 'dsh-blender-render-'))
        const resultPath = join(temporaryDirectory, 'render-result.json')
        const blenderArgs = [
          '--background', '--factory-startup', inputFile,
          '--python-exit-code', '1', '--python', RENDER_SCRIPT,
          '--', '--input', inputFile, '--output', outputFile, '--result', resultPath, '--format', format,
        ]
        if (args.camera && args.camera.trim()) blenderArgs.push('--camera', args.camera.trim())
        if (args.engine) blenderArgs.push('--engine', args.engine)
        if (frame !== null) blenderArgs.push('--frame', String(frame))
        if (width !== null) blenderArgs.push('--width', String(width))
        if (height !== null) blenderArgs.push('--height', String(height))
        if (samples !== null) blenderArgs.push('--samples', String(samples))
        if (args.transparent !== undefined) blenderArgs.push('--transparent', args.transparent ? 'true' : 'false')

        const proc = await runProcess(executable, blenderArgs, {
          cwd: base,
          timeoutMs: timeoutSeconds * 1000,
          maxOutputBytes: config.maxOutputBytes,
          signal: exec.signal,
          env: { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
        })
        const elapsedSeconds = Math.round(proc.elapsedMs / 10) / 100
        const wrapper = await readJsonMaybe(resultPath)
        if (proc.aborted) {
          return failure('Blender 渲染已取消。', { outputFile, elapsedSeconds: Math.round(proc.elapsedMs / 10) / 100 })
        }
        if (proc.timedOut) {
          return failure(`Blender 渲染超过 ${timeoutSeconds} 秒，已终止。`, { outputFile, elapsedSeconds: timeoutSeconds, ...processFailureDetails(proc) })
        }
        if (!wrapper) {
          const details = processDiagnostics(proc)
          return failure(
            `Blender 渲染未返回结果（退出码 ${proc.code ?? '未知'}，用时 ${formatDuration(elapsedSeconds)}）。${details ? `\n${details}` : ''}`,
            { outputFile, ...processFailureDetails(proc) },
          )
        }
        if (!wrapper.ok || proc.code !== 0) {
          const lines = [`Blender 渲染失败，用时 ${formatDuration(elapsedSeconds)}。`]
          if (wrapper.error) lines.push(`错误：${wrapper.error}`)
          if (wrapper.traceback) lines.push(clipText(wrapper.traceback, 6000))
          const diagnostics = processDiagnostics(proc)
          if (diagnostics) lines.push(`Blender 进程输出：\n${diagnostics}`)
          return failure(lines.join('\n'), { outputFile, ...processFailureDetails(proc) })
        }
        const renderedInfo = await stat(outputFile).catch(() => null)
        if (!renderedInfo?.isFile() || renderedInfo.size === 0) {
          const diagnostics = processDiagnostics(proc)
          return failure(`Blender 报告渲染成功，但没有生成图像：${outputFile}${diagnostics ? `\n${diagnostics}` : ''}`, { outputFile })
        }
        const usedEngine = wrapper.engine ?? args.engine ?? 'unknown'
        const usedWidth = wrapper.width ?? width
        const usedHeight = wrapper.height ?? height
        const usedFrame = wrapper.frame ?? frame
        const message = [
          `Blender 渲染完成，用时 ${formatDuration(elapsedSeconds)}。`,
          `图像：${outputFile}`,
          `引擎：${usedEngine}；分辨率：${usedWidth ?? '?'}×${usedHeight ?? '?'}；帧：${usedFrame ?? '当前帧'}；相机：${wrapper.camera ?? '未设置'}`,
          `文件大小：${renderedInfo.size} 字节。`,
        ].join('\n')
        return {
          ok: true,
          message,
          outputFile,
          inputFile,
          engine: usedEngine,
          width: usedWidth ?? null,
          height: usedHeight ?? null,
          frame: usedFrame ?? null,
          camera: wrapper.camera ?? null,
          samples: wrapper.samples ?? samples,
          elapsedSeconds,
          bytes: renderedInfo.size,
        }
      } catch (error) {
        return failure(`无法渲染 Blender 场景：${errorMessage(error)}`)
      } finally {
        if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {})
      }
    },
  })

  ctx.tools.register({
    name: 'blender_open',
    description: 'Launch the interactive Blender desktop application, optionally opening a saved .blend file. Returns the new process ID. This is a separate GUI window; unsaved changes made there are not synchronized back into DSH tools. Use blender_run with a script and blender_render for deterministic background automation.',
    parameters: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          description: 'Optional .blend file to open. Relative paths resolve against the session workspace. Omit to open Blender with its normal startup scene.',
        },
      },
      additionalProperties: false,
    },
    output: COMMON_OUTPUT,
    timeoutMs: 30_000,
    async execute(rawArgs, exec) {
      try {
        const args = rawArgs !== null && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {}
        if (args.file !== undefined && typeof args.file !== 'string') return failure('file 必须是 .blend 路径字符串。')
        const executable = await requireExecutable(config)
        const base = sessionDirectory(ctx, exec)
        let file = null
        if (args.file && args.file.trim()) {
          file = resolveUserPath(args.file, base)
          requireBlendExtension(file, 'file')
          await ensureReadableFile(file, 'file')
        }
        let pid
        if (process.platform === 'win32') {
          // A directly spawned detached GUI child exited shortly after launch
          // inside the desktop Host process. ShellExecute (Start-Process) gives
          // Blender its own top-level GUI process and survives after the tool
          // returns. Values cross the shell boundary through environment vars.
          const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows'
          const powershell = join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
          const launchScript = [
            "$ErrorActionPreference='Stop'",
            '$psi=New-Object System.Diagnostics.ProcessStartInfo',
            '$psi.FileName=$env:DSH_BLENDER_GUI_EXE',
            '$psi.WorkingDirectory=$env:DSH_BLENDER_GUI_CWD',
            '$psi.UseShellExecute=$true',
            "if ($env:DSH_BLENDER_GUI_FILE) { $psi.Arguments='\"'+$env:DSH_BLENDER_GUI_FILE+'\"' }",
            '$p=[System.Diagnostics.Process]::Start($psi)',
            '[Console]::Out.Write($p.Id)',
          ].join('; ')
          const launched = await runProcess(
            powershell,
            ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', launchScript],
            {
              cwd: base,
              timeoutMs: 30_000,
              maxOutputBytes: 32_768,
              signal: exec.signal,
              env: {
                DSH_BLENDER_GUI_EXE: executable,
                DSH_BLENDER_GUI_FILE: file ?? '',
                DSH_BLENDER_GUI_CWD: base,
              },
            },
          )
          if (launched.code !== 0 || launched.aborted || launched.timedOut) {
            const details = processDiagnostics(launched)
            return failure(`启动 Blender 图形界面失败。${details ? `\n${details}` : ''}`)
          }
          const parsedPid = Number.parseInt(launched.stdout.trim().split(/\r?\n/).pop() || '', 10)
          if (!Number.isInteger(parsedPid) || parsedPid <= 0) {
            return failure(`启动 Blender 图形界面后未获取到有效进程 ID。\n${clipText(launched.stdout)}\n${clipText(launched.stderr)}`)
          }
          pid = parsedPid
        } else {
          const child = spawn(executable, file ? [file] : [], {
            cwd: base,
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
          })
          let spawnError = null
          child.on('error', (error) => {
            spawnError = error
          })
          await new Promise((resolveWait) => setTimeout(resolveWait, 1200))
          if (spawnError) return failure(`启动 Blender 图形界面失败：${errorMessage(spawnError)}`)
          child.unref()
          pid = child.pid ?? null
        }
        await new Promise((resolveWait) => setTimeout(resolveWait, 1500))
        let alive = false
        if (pid) {
          try {
            process.kill(pid, 0)
            alive = true
          } catch {
            alive = false
          }
        }
        if (!alive) {
          return failure('Blender 图形界面在启动后退出，未能保持窗口运行。', { pid: pid ?? null, file: file ?? null })
        }
        return {
          ok: true,
          message: `已启动 Blender 图形界面${file ? `并打开 ${file}` : ''}。\n进程 PID：${pid}\n这是独立的 GUI 窗口；DSH 的 blender_run/blender_render 操作保存的 .blend 文件，不会自动读取窗口中未保存的更改。`,
          pid,
          file: file ?? null,
        }
      } catch (error) {
        return failure(`无法启动 Blender 图形界面：${errorMessage(error)}`)
      }
    },
  })
}
