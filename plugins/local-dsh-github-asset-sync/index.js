/**
 * Host half of GitHub asset sync.
 *
 * A per-session switch records whether assets created or changed in that
 * session should be uploaded after each completed turn. The Host discovers
 * skill bundles under DSH's skill roots and local DSH plugin bundles under the
 * workspace or profile. It prefers a GitHub Git Data API upload (GitHub CLI
 * login or GH_TOKEN) that sends only changed files, and falls back to a
 * plugin-owned Git staging clone with the computer's normal Git credentials.
 */

import { isUtf8 } from 'node:buffer'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { execFile, spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, parse, posix as pathPosix, relative, resolve, sep } from 'node:path'

const CHANNEL = '/dsh-github-asset-sync'
const TOOL_NAME = 'github_asset_sync'
const STATE_VERSION = 1
const WAIT_MS = 12000
const MAX_FILE_BYTES = 20 * 1024 * 1024
const MAX_ASSET_FILES = 5000
const MAX_ERROR_LENGTH = 600
const MAX_INLINE_TEXT_BYTES = 1024 * 1024
const GITHUB_API_ROOT = 'https://api.github.com'
const UPDATE_DOC_NAMES = ['UPDATE.md', 'UPDATE.dsh.md', 'UPDATE.sync.md', 'UPDATE.auto.md']
const DEFAULT_REPO_URL = 'https://github.com/Hyyyyyy-0623/dsh-assets.git'
const DEFAULT_BRANCH = 'main'
const STATUSES = new Set(['idle', 'success', 'up_to_date', 'error', 'syncing'])
const SKIP_DIR_NAMES = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'venv'])
const SKIP_FILE_NAMES = new Set(['.DS_Store', 'Thumbs.db'])
const SECRET_CONTENT_PATTERNS = [
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
]

let temporarySerial = 0

export const inject = ['tools', 'sessions', 'connection']

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function failure(code, message) {
  return { ok: false, error: { code, message } }
}

function resolveDshHome() {
  const configured = process.env.DSH_HOME
  if (typeof configured === 'string' && configured.trim() !== '') {
    const value = configured.trim()
    if (value === '~') return homedir()
    if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2))
    return resolve(value)
  }
  return join(homedir(), '.dsh')
}

function dataDirectory() {
  return join(resolveDshHome(), 'data', 'dsh-github-asset-sync')
}

function stateFile() {
  return join(dataDirectory(), 'state.json')
}

function stagingRepoDirectory() {
  return join(dataDirectory(), 'repo')
}

function defaultEnv() {
  return {
    home: homedir(),
    dshHome: resolveDshHome(),
    profileDir: typeof process.env.DSH_PROFILE_DIR === 'string' ? process.env.DSH_PROFILE_DIR : '',
  }
}

function defaultState() {
  return {
    version: STATE_VERSION,
    config: { repoUrl: DEFAULT_REPO_URL, branch: DEFAULT_BRANCH },
    sessions: {},
  }
}

function defaultSessionEntry() {
  return {
    enabled: false,
    lastStatus: 'idle',
    lastCommit: '',
    lastSyncAt: 0,
    lastCheckedAt: 0,
    lastError: '',
    lastAssets: [],
    changedFiles: 0,
    skipped: 0,
    lastTransport: '',
  }
}

function normalizeSessionEntry(raw) {
  const entry = defaultSessionEntry()
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return entry
  entry.enabled = raw.enabled === true
  entry.lastStatus = raw.lastStatus === 'syncing'
    ? 'idle'
    : (STATUSES.has(raw.lastStatus) ? raw.lastStatus : 'idle')
  entry.lastCommit = typeof raw.lastCommit === 'string' ? raw.lastCommit.slice(0, 64) : ''
  entry.lastSyncAt = Number.isFinite(raw.lastSyncAt) && raw.lastSyncAt > 0 ? raw.lastSyncAt : 0
  entry.lastCheckedAt = Number.isFinite(raw.lastCheckedAt) && raw.lastCheckedAt > 0 ? raw.lastCheckedAt : 0
  entry.lastError = typeof raw.lastError === 'string' ? raw.lastError.slice(0, MAX_ERROR_LENGTH) : ''
  entry.lastAssets = Array.isArray(raw.lastAssets)
    ? raw.lastAssets.filter(item => typeof item === 'string').slice(0, 30)
    : []
  entry.changedFiles = Number.isFinite(raw.changedFiles) && raw.changedFiles >= 0
    ? Math.floor(raw.changedFiles)
    : 0
  entry.skipped = Number.isFinite(raw.skipped) && raw.skipped >= 0 ? Math.floor(raw.skipped) : 0
  entry.lastTransport = raw.lastTransport === 'github-api' || raw.lastTransport === 'git'
    ? raw.lastTransport
    : ''
  if (!entry.enabled && entry.lastStatus === 'syncing') entry.lastStatus = 'idle'
  return entry
}

function loadState(warn) {
  const fallback = defaultState()
  let text
  try {
    text = readFileSync(stateFile(), 'utf8')
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return fallback
    warn(`state could not be read: ${errorMessage(error)}`)
    return fallback
  }
  try {
    const parsed = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)
      || parsed.version !== STATE_VERSION) {
      throw new Error('unexpected state shape')
    }
    const result = defaultState()
    if (parsed.config && typeof parsed.config === 'object' && !Array.isArray(parsed.config)) {
      if (isValidGitHubRepoUrl(parsed.config.repoUrl)) result.config.repoUrl = parsed.config.repoUrl
      if (isValidBranchName(parsed.config.branch)) result.config.branch = parsed.config.branch
    }
    if (parsed.sessions && typeof parsed.sessions === 'object' && !Array.isArray(parsed.sessions)) {
      for (const [id, entry] of Object.entries(parsed.sessions)) {
        if (typeof id === 'string' && id.length > 0 && id.length <= 512) {
          result.sessions[id] = normalizeSessionEntry(entry)
        }
      }
    }
    return result
  } catch (error) {
    warn(`saved state was ignored: ${errorMessage(error)}`)
    return fallback
  }
}

function isValidGitHubRepoUrl(value) {
  if (typeof value !== 'string' || value.length < 20 || value.length > 300) return false
  try {
    const parsed = new URL(value)
    if (parsed.protocol === 'https:' && parsed.hostname === 'github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean)
      if (parts.length !== 2) return false
      return parts[0].length > 0 && parts[1].replace(/\.git$/, '').length > 0
        && parsed.username === '' && parsed.password === '' && parsed.search === '' && parsed.hash === ''
    }
  } catch {
    // Fall through to the scp-style SSH form.
  }
  const match = /^git@github\.com:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(value)
  return match !== null
}

function isValidBranchName(value) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 100
    && /^[A-Za-z0-9._/-]+$/.test(value)
    && !value.startsWith('-')
    && !value.startsWith('/')
    && !value.endsWith('/')
    && !value.includes('..')
    && !value.includes('//')
    && value !== '.'
    && !value.endsWith('.lock')
    && !value.includes('@{')
}

function repoWebInfo(repoUrl) {
  let owner
  let repo
  try {
    const parsed = new URL(repoUrl)
    if (parsed.protocol === 'https:' && parsed.hostname === 'github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean)
      if (parts.length === 2) [owner, repo] = parts
    }
  } catch {
    // Try the scp-style SSH form below.
  }
  if (!owner || !repo) {
    const match = /^git@github\.com:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(repoUrl)
    if (match) {
      owner = match[1]
      repo = match[2]
    }
  }
  if (!owner || !repo) return null
  repo = repo.replace(/\.git$/, '')
  return {
    owner,
    repo,
    label: `${owner}/${repo}`,
    url: `https://github.com/${owner}/${repo}`,
  }
}

function sanitizeGitOutput(value) {
  let text = String(value ?? '')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\r/g, '')
    .replace(/(https?:\/\/)[^@\s/]+@/g, '$1***@')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '***')
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean)
  text = lines.slice(-5).join(' | ')
  if (text.length > MAX_ERROR_LENGTH) text = `${text.slice(0, MAX_ERROR_LENGTH - 1)}…`
  return text
}

function safeSegment(value, fallback = 'asset') {
  const result = String(value ?? '')
    .trim()
    .replace(/^@/, '')
    .replace(/[\s\\/]+/g, '-')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-]+|[.\-]+$/g, '')
    .slice(0, 80)
  return result || fallback
}

function uniquePaths(paths) {
  return [...new Set(paths.filter(Boolean).map(item => resolve(item)))]
}

function findGitRoot(start) {
  if (!start) return undefined
  let current = resolve(start)
  while (true) {
    if (existsSync(join(current, '.git'))) return current
    const parent = dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

function readJsonSync(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function readPackageSync(directory) {
  const parsed = readJsonSync(join(directory, 'package.json'))
  return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
}

function isPluginManifest(pkg) {
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return false
  const dsh = pkg.dsh
  return dsh !== null && typeof dsh === 'object' && !Array.isArray(dsh)
    && (Boolean(dsh.bundle) || Boolean(dsh.client))
}

function skillRootsFor(cwd, env = defaultEnv()) {
  const roots = []
  if (cwd) {
    const projectRoot = findGitRoot(cwd) ?? resolve(cwd)
    roots.push(join(cwd, '.dsh', 'skills'), join(cwd, '.agents', 'skills'))
    roots.push(join(projectRoot, '.dsh', 'skills'), join(projectRoot, '.agents', 'skills'))
  }
  if (env.dshHome) roots.push(join(env.dshHome, 'skills'))
  if (env.home) roots.push(join(env.home, '.agents', 'skills'))
  return uniquePaths(roots)
}

function makeSkillAsset(directory) {
  const name = basename(directory)
  return {
    kind: 'skill',
    name,
    source: resolve(directory),
    flat: false,
    remotePath: `skills/${safeSegment(name, 'skill')}`,
  }
}

function makeFlatSkillAsset(file) {
  const stem = basename(file, extname(file))
  return {
    kind: 'skill',
    name: stem,
    source: resolve(file),
    flat: true,
    remotePath: `skills/${safeSegment(stem, 'skill')}.md`,
  }
}

function makePluginAsset(directory, pkg) {
  const pkgName = typeof pkg?.name === 'string' && pkg.name.trim() !== ''
    ? pkg.name.trim()
    : basename(directory)
  return {
    kind: 'plugin',
    name: pkgName,
    source: resolve(directory),
    flat: false,
    remotePath: `plugins/${safeSegment(pkgName, 'plugin')}`,
  }
}

/**
 * Map a changed file or directory back to the skill/plugin bundle that owns it.
 * Only skills directly under a DSH skill root are accepted, because the local
 * filesystem skill provider scans only those roots.
 */
function classifyTouchedPath(rawPath, cwd, env = defaultEnv()) {
  if (typeof rawPath !== 'string' || rawPath.trim() === '') return null
  let absolute
  try {
    absolute = resolve(rawPath)
  } catch {
    return null
  }
  const roots = skillRootsFor(cwd, env)
  const parent = dirname(absolute)
  if (roots.includes(parent) && extname(absolute).toLowerCase() === '.md') {
    return makeFlatSkillAsset(absolute)
  }

  let start = absolute
  try {
    if (!statSync(absolute).isDirectory()) start = dirname(absolute)
  } catch {
    if (extname(absolute) !== '' && basename(absolute).toLowerCase() !== 'skill.md') start = dirname(absolute)
  }

  let directory = start
  for (let depth = 0; depth < 18; depth++) {
    if (roots.includes(dirname(directory)) && directory !== dirname(directory)) {
      return makeSkillAsset(directory)
    }
    const pkg = readPackageSync(directory)
    if (isPluginManifest(pkg)) return makePluginAsset(directory, pkg)
    const next = dirname(directory)
    if (next === directory) break
    directory = next
  }
  return null
}

function localSpecPath(spec) {
  if (typeof spec !== 'string') return null
  const match = /^(?:link|file):(.+)$/.exec(spec)
  if (!match) return null
  return match[1]
}

const FILE_TOOL_NAMES = new Set([
  'apply_patch',
  'write',
  'edit',
  'write_file',
  'edit_file',
  'create_file',
  'str_replace_editor',
  'multi_edit',
  'delete_file',
  'move_file',
  'replace_file',
  'patch_file',
])

function parseJson(value) {
  if (Buffer.isBuffer(value)) value = value.toString('utf8')
  if (value !== null && typeof value === 'object') return value
  if (typeof value !== 'string') return null
  try {
    const parsed = JSON.parse(value)
    return parsed !== null && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function absoluteToolPath(raw, cwd) {
  if (typeof raw !== 'string' || raw.trim() === '') return null
  const cleaned = raw.trim().replace(/^`|`$/g, '')
  if (cleaned === '') return null
  try {
    return isAbsolute(cleaned) ? resolve(cleaned) : resolve(cwd ?? '.', cleaned)
  } catch {
    return null
  }
}

/**
 * Extract file paths from file-tool call arguments. This covers an open turn
 * before workspace/changes has produced its end-of-turn summary, including
 * file tools whose targets live outside the workspace.
 */
function fileToolPathsFromCall(name, rawArgs, cwd) {
  const normalized = String(name ?? '').toLowerCase()
  if (!FILE_TOOL_NAMES.has(normalized)) return []
  const args = parseJson(rawArgs)
  if (!args) return []
  const paths = []
  const add = raw => {
    const path = absoluteToolPath(raw, cwd)
    if (path) paths.push(path)
  }
  if (normalized === 'apply_patch' || normalized === 'patch_file') {
    const patch = typeof args.input === 'string'
      ? args.input
      : (typeof args.patch === 'string' ? args.patch : (typeof args.diff === 'string' ? args.diff : ''))
    const pattern = /^\*\*\* (?:Add File|Update File|Delete File|Move to):[ \t]*(.+?)[ \t]*$/gm
    let match
    while ((match = pattern.exec(patch)) !== null) add(match[1])
    return paths
  }
  for (const key of ['file_path', 'filePath', 'path', 'target_file', 'filename']) {
    if (typeof args[key] === 'string') add(args[key])
  }
  if (typeof args.source === 'string') add(args.source)
  if (typeof args.destination === 'string') add(args.destination)
  return paths
}

function fileToolPathsFromHistory(events, cwd) {
  const paths = new Set()
  for (const event of events) {
    if (event?.type !== 'tool/call' || typeof event.data?.name !== 'string') continue
    for (const path of fileToolPathsFromCall(event.data.name, event.data.arguments, cwd)) paths.add(path)
  }
  return [...paths]
}

/**
 * Candidates visible without reading changed-file paths: direct skill roots,
 * local profile-linked bundles, and top-level workspace plugin bundles.
 */
async function knownAssetsFor(cwd, env = defaultEnv()) {
  const assets = new Map()
  const add = asset => {
    if (asset) assets.set(asset.remotePath, asset)
  }

  for (const root of skillRootsFor(cwd, env)) {
    let entries
    try {
      entries = await readdir(root, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const full = join(root, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.')) continue
        try {
          if (statSync(join(full, 'SKILL.md')).isFile()) add(makeSkillAsset(full))
        } catch {
          // Not a directory skill bundle.
        }
      } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.md') {
        add(makeFlatSkillAsset(full))
      }
    }
  }

  if (cwd) {
    const bases = uniquePaths([resolve(cwd), findGitRoot(cwd)])
    for (const base of bases) {
      let entries
      try {
        entries = await readdir(base, { withFileTypes: true })
      } catch {
        continue
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || SKIP_DIR_NAMES.has(entry.name)) continue
        const directory = join(base, entry.name)
        const pkg = readPackageSync(directory)
        if (isPluginManifest(pkg)) add(makePluginAsset(directory, pkg))
      }
    }
  }

  if (env.profileDir) {
    const profilePkg = readJsonSync(join(env.profileDir, 'package.json'))
    if (profilePkg && profilePkg.dependencies && typeof profilePkg.dependencies === 'object') {
      for (const spec of Object.values(profilePkg.dependencies)) {
        const raw = localSpecPath(spec)
        if (!raw) continue
        const directory = isAbsolute(raw) ? raw : resolve(env.profileDir, raw)
        const pkg = readPackageSync(directory)
        if (isPluginManifest(pkg)) add(makePluginAsset(directory, pkg))
      }
    }
  }

  return [...assets.values()]
}

async function discoverAssets(cwd, { extraPaths = [], env = defaultEnv() }) {
  const found = new Map()
  const add = asset => {
    if (asset) found.set(asset.remotePath, asset)
  }
  for (const rawPath of extraPaths) add(classifyTouchedPath(rawPath, cwd, env))
  return [...found.values()]
}

function isPathInside(child, parent) {
  const rel = relative(parent, child)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

function isSecretLikeName(name) {
  if (/^\.env\.(?:example|sample|template)$/i.test(name)) return false
  return /^\.env(?:\..+)?$/i.test(name)
    || /\.(?:pem|key|p12|pfx|keystore)$/i.test(name)
    || /^(?:id_rsa|id_ed25519|id_dsa|id_ecdsa)(?:\.pub)?$/i.test(name)
    || /^(?:credentials|secrets?)(?:\.(?:json|ya?ml|toml|txt))?$/i.test(name)
    || /^\.(?:npmrc|netrc|pypirc)$/i.test(name)
}

function mayContainSecret(data) {
  const text = data.toString('utf8')
  return SECRET_CONTENT_PATTERNS.some(pattern => pattern.test(text))
}

function newCopyStats() {
  return { files: 0, bytes: 0, skipped: 0, skippedLarge: 0, skippedSensitive: 0, skippedSymlink: 0, skippedOther: 0 }
}

function skippedTotal(stats) {
  return stats.skippedLarge + stats.skippedSensitive + stats.skippedSymlink + stats.skippedOther
}

async function copyOneFile(source, destination, stats) {
  const name = basename(source)
  if (SKIP_FILE_NAMES.has(name) || isSecretLikeName(name)) {
    stats.skippedSensitive++
    return false
  }
  let info
  try {
    info = await lstat(source)
  } catch {
    return false
  }
  if (info.isSymbolicLink()) {
    stats.skippedSymlink++
    return false
  }
  if (!info.isFile()) {
    stats.skippedOther++
    return false
  }
  if (info.size > MAX_FILE_BYTES) {
    stats.skippedLarge++
    return false
  }
  if (info.size <= 2 * 1024 * 1024) {
    let data
    try {
      data = await readFile(source)
    } catch {
      data = undefined
    }
    if (data !== undefined && mayContainSecret(data)) {
      stats.skippedSensitive++
      return false
    }
  }
  await copyFile(source, destination)
  stats.files++
  stats.bytes += info.size
  return true
}

async function copyTree(sourceDir, destinationDir, stats, state) {
  let entries
  try {
    entries = await readdir(sourceDir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (state.seen >= MAX_ASSET_FILES) {
      state.tooMany = true
      return
    }
    const source = join(sourceDir, entry.name)
    const destination = join(destinationDir, entry.name)
    if (entry.isSymbolicLink()) {
      stats.skippedSymlink++
      continue
    }
    if (entry.isDirectory()) {
      if (SKIP_DIR_NAMES.has(entry.name)) continue
      await mkdir(destination, { recursive: true })
      await copyTree(source, destination, stats, state)
      continue
    }
    if (entry.isFile()) {
      state.seen++
      await copyOneFile(source, destination, stats)
    }
  }
}

async function copyAssetToRepo(asset, repoDir) {
  const stats = newCopyStats()
  const source = resolve(asset.source)
  const destination = resolve(repoDir, asset.remotePath)
  if (!isPathInside(destination, resolve(repoDir))) {
    throw new Error('Asset destination escaped the staging repository.')
  }
  let info
  try {
    info = await lstat(source)
  } catch {
    return { files: 0, bytes: 0, skipped: 0, missing: true }
  }
  if (info.isSymbolicLink()) {
    stats.skippedSymlink++
    return { files: 0, bytes: 0, skipped: skippedTotal(stats), missing: false }
  }
  if (asset.flat || info.isFile()) {
    await rm(destination, { recursive: true, force: true })
    await mkdir(dirname(destination), { recursive: true })
    await copyOneFile(source, destination, stats)
  } else if (info.isDirectory()) {
    await rm(destination, { recursive: true, force: true })
    await mkdir(destination, { recursive: true })
    const copyState = { seen: 0, tooMany: false }
    await copyTree(source, destination, stats, copyState)
    if (copyState.tooMany) {
      await rm(destination, { recursive: true, force: true })
      stats.skippedOther++
      return { files: 0, bytes: 0, skipped: skippedTotal(stats), missing: false, tooMany: true }
    }
  } else {
    stats.skippedOther++
  }
  return { files: stats.files, bytes: stats.bytes, skipped: skippedTotal(stats), missing: false }
}

function runGitProc(args, cwd, timeoutMs = 90000) {
  return new Promise(resolvePromise => {
    try {
      execFile('git', args, {
        cwd,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
        timeout: timeoutMs,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
        encoding: 'utf8',
      }, (error, stdout, stderr) => {
        resolvePromise({
          ok: error === null,
          error,
          stdout: typeof stdout === 'string' ? stdout : String(stdout ?? ''),
          stderr: typeof stderr === 'string' ? stderr : String(stderr ?? ''),
        })
      })
    } catch (error) {
      resolvePromise({ ok: false, error, stdout: '', stderr: '' })
    }
  })
}

function gitFailure(result, action) {
  const pieces = [result?.stderr, result?.stdout, result?.error?.message].filter(Boolean)
  const detail = sanitizeGitOutput(pieces.join('\n'))
  return new Error(detail ? `${action}: ${detail}` : `${action} failed.`)
}

async function gitOk(args, cwd, timeoutMs = 90000) {
  const result = await runGitProc(args, cwd, timeoutMs)
  if (!result.ok) throw gitFailure(result, `git ${args[0]}`)
  return result.stdout.trim()
}

async function prepareStagingRepo(repoUrl, branch, repoDir) {
  if (!existsSync(join(repoDir, '.git'))) {
    if (existsSync(repoDir)) await rm(repoDir, { recursive: true, force: true })
    await mkdir(dirname(repoDir), { recursive: true })
    await gitOk(['clone', repoUrl, repoDir], dirname(repoDir), 120000)
  } else {
    const current = await runGitProc(['remote', 'get-url', 'origin'], repoDir, 15000)
    if (!current.ok || current.stdout.trim() !== repoUrl) {
      await rm(repoDir, { recursive: true, force: true })
      await mkdir(dirname(repoDir), { recursive: true })
      await gitOk(['clone', repoUrl, repoDir], dirname(repoDir), 120000)
    }
  }

  await gitOk(['fetch', 'origin', '--prune'], repoDir, 120000)
  const remoteRef = `refs/remotes/origin/${branch}`
  const exists = await runGitProc(['rev-parse', '--verify', '--quiet', remoteRef], repoDir, 15000)
  if (exists.ok) {
    await gitOk(['checkout', '-B', branch, `origin/${branch}`], repoDir, 30000)
    await gitOk(['reset', '--hard', `origin/${branch}`], repoDir, 30000)
    await gitOk(['clean', '-fd'], repoDir, 30000)
  } else {
    const hasHead = await runGitProc(['rev-parse', '--verify', '--quiet', 'HEAD'], repoDir, 15000)
    if (hasHead.ok) {
      await gitOk(['checkout', '-B', branch], repoDir, 30000)
    } else {
      await gitOk(['checkout', '--orphan', branch], repoDir, 30000)
      await gitOk(['rm', '-rf', '--ignore-unmatch', '.'], repoDir, 30000)
    }
  }
}

async function syncAssetsToGit(assets, { repoUrl, branch, repoDir, sessionId, now = Date.now() }) {
  await prepareStagingRepo(repoUrl, branch, repoDir)
  const localAssets = []
  let skipped = 0
  for (const asset of assets) {
    const collected = await collectAssetFiles(asset)
    localAssets.push({ ...asset, ...collected })
    skipped += collected.skipped
  }
  const remoteMap = await readGitTreeMap(repoDir)
  const readHistory = async relativePath => {
    try {
      return await readFile(join(repoDir, relativePath))
    } catch {
      return null
    }
  }
  const plan = await planAssetUpdates(localAssets, remoteMap, {
    sessionId,
    transport: 'git',
    now,
    readHistory,
  })
  if (plan.upserts.length === 0 && plan.deletions.length === 0) {
    const head = await runGitProc(['rev-parse', 'HEAD'], repoDir, 15000)
    return {
      kind: 'up_to_date',
      commit: head.ok ? head.stdout.trim() : '',
      transport: 'git',
      changedFiles: 0,
      assetFilesChanged: 0,
      skipped,
      assets: plan.includedNames,
      versions: [],
    }
  }

  const repositoryRoot = resolve(repoDir)
  for (const path of plan.deletions) {
    const fullPath = resolve(repositoryRoot, path)
    if (!isPathInside(fullPath, repositoryRoot)) throw new Error('Deletion escaped the staging repository.')
    await rm(fullPath, { force: true })
  }
  for (const change of plan.upserts) {
    const fullPath = resolve(repositoryRoot, change.path)
    if (!isPathInside(fullPath, repositoryRoot)) throw new Error('Asset destination escaped the staging repository.')
    await mkdir(dirname(fullPath), { recursive: true })
    await writeFile(fullPath, change.content)
  }

  await gitOk(['add', '-A'], repoDir, 60000)
  const staged = await gitOk(['diff', '--cached', '--name-only'], repoDir, 30000)
  if (staged.trim() === '') {
    const head = await runGitProc(['rev-parse', 'HEAD'], repoDir, 15000)
    return {
      kind: 'up_to_date',
      commit: head.ok ? head.stdout.trim() : '',
      transport: 'git',
      changedFiles: 0,
      assetFilesChanged: 0,
      skipped,
      assets: plan.includedNames,
      versions: [],
    }
  }
  const changedFiles = staged.split(/\r?\n/).filter(Boolean).length
  const names = plan.changedNames
  const shownNames = names.slice(0, 8).join(', ')
  const more = names.length > 8 ? `, +${names.length - 8} more` : ''
  const versionNames = plan.versions.slice(0, 8)
    .map(version => `${version.name}=${version.version}`)
    .join(', ')
  const moreVersions = plan.versions.length > 8 ? `, +${plan.versions.length - 8} more` : ''
  const message = [
    'Sync assets from DSH session',
    '',
    `Session: ${sessionId}`,
    `Assets: ${shownNames || '(file changes only)'}${more}`,
    versionNames ? `Versions: ${versionNames}${moreVersions}` : '',
    'Transport: git',
  ].join('\n')
  let commit = await runGitProc(['-c', 'commit.gpgsign=false', 'commit', '-m', message], repoDir, 60000)
  if (!commit.ok && /identity|user\.email|user\.name|empty ident/i.test(`${commit.stderr}\n${commit.stdout}`)) {
    commit = await runGitProc([
      '-c', 'commit.gpgsign=false',
      '-c', 'user.name=DSH Asset Sync',
      '-c', 'user.email=dsh-asset-sync@users.noreply.github.com',
      'commit', '-m', message,
    ], repoDir, 60000)
  }
  if (!commit.ok) throw gitFailure(commit, 'git commit')

  let push = await runGitProc(['push', 'origin', `HEAD:refs/heads/${branch}`], repoDir, 120000)
  if (!push.ok && /non-fast-forward|fetch first|rejected/i.test(`${push.stderr}\n${push.stdout}`)) {
    const rebase = await runGitProc(['pull', '--rebase', 'origin', branch], repoDir, 120000)
    if (rebase.ok) {
      push = await runGitProc(['push', 'origin', `HEAD:refs/heads/${branch}`], repoDir, 120000)
    } else {
      await runGitProc(['rebase', '--abort'], repoDir, 15000)
      throw gitFailure(rebase, 'git pull --rebase')
    }
  }
  if (!push.ok) throw gitFailure(push, 'git push')

  const head = await gitOk(['rev-parse', 'HEAD'], repoDir, 15000)
  return {
    kind: 'pushed',
    commit: head,
    transport: 'git',
    changedFiles,
    assetFilesChanged: plan.assetFilesChanged,
    skipped,
    assets: names,
    versions: plan.versions,
  }
}

function gitBlobSha(buffer) {
  return createHash('sha1')
    .update(`blob ${buffer.length}\0`)
    .update(buffer)
    .digest('hex')
}

async function readGitTreeMap(repoDir) {
  const result = await runGitProc(['ls-tree', '-r', '-z', 'HEAD'], repoDir, 30000)
  if (!result.ok) throw gitFailure(result, 'git ls-tree')
  const map = new Map()
  for (const record of result.stdout.split('\0')) {
    if (record === '') continue
    const tab = record.indexOf('\t')
    if (tab < 0) continue
    const [mode, type, sha] = record.slice(0, tab).split(' ')
    const path = record.slice(tab + 1)
    if (type === 'blob' && path) map.set(path, { path, type: 'blob', sha, mode })
  }
  return map
}

function canInlineTreeText(buffer) {
  return buffer.length <= MAX_INLINE_TEXT_BYTES && isUtf8(buffer) && !buffer.includes(0)
}

/**
 * Read an asset through the same filters as the Git staging path, but keep
 * only the files that differ from the remote tree in memory for the API path.
 */
async function collectAssetFiles(asset) {
  const stats = newCopyStats()
  const files = new Map()
  let info
  try {
    info = await lstat(asset.source)
  } catch {
    return { present: false, files, skipped: 0, ignored: false }
  }
  if (info.isSymbolicLink()) {
    stats.skippedSymlink++
    return { present: true, files, skipped: skippedTotal(stats), ignored: false }
  }
  if (asset.flat || info.isFile()) {
    const name = basename(asset.source)
    if (SKIP_FILE_NAMES.has(name) || isSecretLikeName(name)) {
      stats.skippedSensitive++
    } else if (info.size > MAX_FILE_BYTES) {
      stats.skippedLarge++
    } else {
      let data = null
      try {
        data = await readFile(asset.source)
      } catch {
        stats.skippedOther++
      }
      if (data !== null) {
        if (data.length <= 2 * 1024 * 1024 && mayContainSecret(data)) {
          stats.skippedSensitive++
        } else {
          files.set(asset.remotePath, data)
          stats.files++
          stats.bytes += data.length
        }
      }
    }
    return { present: true, files, skipped: skippedTotal(stats), ignored: false }
  }
  if (!info.isDirectory()) {
    stats.skippedOther++
    return { present: true, files, skipped: skippedTotal(stats), ignored: false }
  }

  const state = { seen: 0, tooMany: false }
  const walk = async (directory, relativeDirectory) => {
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (state.seen >= MAX_ASSET_FILES) {
        state.tooMany = true
        return
      }
      if (entry.isSymbolicLink()) {
        stats.skippedSymlink++
        continue
      }
      const source = join(directory, entry.name)
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (SKIP_DIR_NAMES.has(entry.name)) continue
        await walk(source, relativePath)
        if (state.tooMany) return
        continue
      }
      if (!entry.isFile()) {
        stats.skippedOther++
        continue
      }
      state.seen++
      if (SKIP_FILE_NAMES.has(entry.name) || isSecretLikeName(entry.name)) {
        stats.skippedSensitive++
        continue
      }
      let fileInfo
      try {
        fileInfo = await lstat(source)
      } catch {
        stats.skippedOther++
        continue
      }
      if (fileInfo.size > MAX_FILE_BYTES) {
        stats.skippedLarge++
        continue
      }
      let data
      try {
        data = await readFile(source)
      } catch {
        stats.skippedOther++
        continue
      }
      if (data.length <= 2 * 1024 * 1024 && mayContainSecret(data)) {
        stats.skippedSensitive++
        continue
      }
      files.set(`${asset.remotePath}/${relativePath}`, data)
      stats.files++
      stats.bytes += data.length
    }
  }
  await walk(asset.source, '')
  if (state.tooMany) {
    return { present: true, files: new Map(), skipped: 1, ignored: true, tooMany: true }
  }
  return { present: true, files, skipped: skippedTotal(stats), ignored: false }
}

function assetRelativePath(asset, fullPath) {
  if (asset.flat) return pathPosix.basename(fullPath)
  const prefix = `${asset.remotePath}/`
  return fullPath.startsWith(prefix) ? fullPath.slice(prefix.length) : pathPosix.basename(fullPath)
}

function assetFullPath(asset, relativePath) {
  return asset.flat ? asset.remotePath : `${asset.remotePath}/${relativePath}`
}

function assetHistoryBase(asset) {
  const kindDirectory = asset.kind === 'skill' ? 'skills' : 'plugins'
  const leaf = asset.remotePath.split('/').pop() ?? asset.remotePath
  const slug = asset.flat ? leaf.replace(/\.md$/i, '') : leaf
  return `history/${kindDirectory}/${slug}`
}

function chooseUpdateDocPath(asset, localFiles) {
  if (asset.flat) {
    const path = asset.remotePath
    const slash = path.lastIndexOf('/')
    const dot = path.lastIndexOf('.')
    return dot > slash ? `${path.slice(0, dot)}.UPDATE.md` : `${path}.UPDATE.md`
  }
  for (const name of UPDATE_DOC_NAMES) {
    const candidate = `${asset.remotePath}/${name}`
    if (!localFiles.has(candidate)) return candidate
  }
  throw new Error(
    `Cannot add a generated update description for ${asset.name}: all reserved filenames (${UPDATE_DOC_NAMES.join(', ')}) already exist in the asset.`,
  )
}

function compactUtc(ms) {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function normalizeHistoryIndex(raw, historyRoot) {
  const parsed = parseJson(raw)
  if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.versions)) return null
  const versions = []
  for (const item of parsed.versions) {
    if (!item || typeof item.id !== 'string' || !Number.isInteger(item.sequence)
      || typeof item.createdAt !== 'string') continue
    const strings = value => Array.isArray(value)
      ? value.filter(entry => typeof entry === 'string')
      : []
    versions.push({
      id: item.id,
      sequence: item.sequence,
      createdAt: item.createdAt,
      sessionId: typeof item.sessionId === 'string' ? item.sessionId : '',
      transport: item.transport === 'github-api' || item.transport === 'git' ? item.transport : '',
      fileCount: Number.isFinite(item.fileCount) ? item.fileCount : 0,
      added: strings(item.added),
      modified: strings(item.modified),
      deleted: strings(item.deleted),
      snapshot: typeof item.snapshot === 'string' ? item.snapshot : `${historyRoot}/${item.id}`,
    })
  }
  if (versions.length === 0) return null
  return {
    schemaVersion: 1,
    metadataPath: typeof parsed.metadataPath === 'string' ? parsed.metadataPath : null,
    latestVersion: typeof parsed.latestVersion === 'string'
      ? parsed.latestVersion
      : versions[versions.length - 1].id,
    versions,
  }
}

function diffAssetFiles(asset, localFiles, remoteMap, previousMetadataPath) {
  const prefix = asset.remotePath
  const added = []
  const modified = []
  const deleted = []
  for (const [fullPath, content] of localFiles) {
    const relativePath = assetRelativePath(asset, fullPath)
    const remoteEntry = remoteMap.get(fullPath)
    if (!remoteEntry || remoteEntry.type !== 'blob') added.push(relativePath)
    else if (remoteEntry.sha !== gitBlobSha(content)) modified.push(relativePath)
  }
  for (const [fullPath, remoteEntry] of remoteMap) {
    if (!remoteEntry || remoteEntry.type !== 'blob') continue
    if (asset.flat) {
      if (fullPath !== prefix) continue
    } else if (!fullPath.startsWith(`${prefix}/`)) {
      continue
    }
    if (previousMetadataPath && fullPath === previousMetadataPath && !localFiles.has(fullPath)) continue
    if (!localFiles.has(fullPath)) deleted.push(assetRelativePath(asset, fullPath))
  }
  return {
    added: added.sort(),
    modified: modified.sort(),
    deleted: deleted.sort(),
  }
}

function renderUpdateDoc(index, asset, docPath) {
  const latest = index.versions[index.versions.length - 1]
  const lines = [
    `# 更新说明：${asset.name}`,
    '',
    '> 本文件由 `dsh-github-asset-sync` 自动生成，请勿手动编辑；每次同步都会记录更新并保留完整历史快照。',
    '',
    `- 资产类型：${asset.kind === 'skill' ? 'Skill' : '插件'}`,
    `- 资产路径：\`${asset.remotePath}\``,
    `- 当前版本：\`${latest.id}\``,
    `- 最近更新：${latest.createdAt}`,
    `- 同步会话：\`${latest.sessionId}\``,
    `- 上传通道：\`${latest.transport}\``,
    `- 历史版本数：${index.versions.length}`,
    `- 最新快照：\`${latest.snapshot}/\``,
    `- 版本索引：\`${index.historyRoot}/index.json\``,
    '',
    '## 本次更新',
    '',
  ]
  const addChangeLine = (label, items) => {
    if (items.length === 0) {
      lines.push(`- ${label}：无`)
      return
    }
    const limit = 30
    const shown = items.slice(0, limit)
      .map(item => `\`${String(item).replace(/`/g, '\\`')}\``)
      .join('、')
    lines.push(`- ${label}（${items.length}）：${shown}${items.length > limit ? ` 等 ${items.length} 个文件` : ''}`)
  }
  addChangeLine('新增', latest.added)
  addChangeLine('修改', latest.modified)
  addChangeLine('删除', latest.deleted)
  lines.push('', '## 历史版本', '')
  for (const version of [...index.versions].reverse()) {
    const link = pathPosix.relative(pathPosix.dirname(docPath), version.snapshot) || '.'
    lines.push(
      `- [\`${version.id}\`](${link}/) · ${version.createdAt} · 新增 ${version.added.length} / 修改 ${version.modified.length} / 删除 ${version.deleted.length} · ${version.fileCount} 个文件 · 会话 \`${version.sessionId}\` · \`${version.transport}\``,
    )
  }
  lines.push('')
  return lines.join('\n')
}

/**
 * Compare local asset files with the remote tree and build one immutable
 * version snapshot plus an update description for every asset that changed
 * (or has no history yet). Returns blob writes and deletions to apply through
 * either the GitHub API or the Git fallback working tree.
 */
async function planAssetUpdates(localAssets, remoteMap, {
  sessionId,
  transport,
  now = Date.now(),
  readHistory = async () => null,
}) {
  const upserts = new Map()
  const deletions = new Set()
  const changedNames = []
  const includedNames = []
  const versions = []
  let assetFilesChanged = 0

  const addUpsert = (path, content) => {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    const existing = remoteMap.get(path)
    if (existing && existing.type === 'blob' && existing.sha === gitBlobSha(data)) return
    upserts.set(path, data)
  }

  for (const asset of localAssets) {
    if (!asset.present || asset.ignored) continue
    includedNames.push(asset.name)
    const files = asset.files instanceof Map ? asset.files : new Map()
    const historyRoot = assetHistoryBase(asset)
    const indexPath = `${historyRoot}/index.json`
    const indexEntry = remoteMap.get(indexPath)
    let previousIndex = null
    if (indexEntry && indexEntry.type === 'blob') {
      try {
        const raw = await readHistory(indexPath, indexEntry.sha)
        previousIndex = normalizeHistoryIndex(raw, historyRoot)
      } catch {
        previousIndex = null
      }
    }
    const previousMetadataPath = previousIndex?.metadataPath ?? null
    const diff = diffAssetFiles(asset, files, remoteMap, previousMetadataPath)
    const diffCount = diff.added.length + diff.modified.length + diff.deleted.length
    const hasHistory = previousIndex !== null
    if (hasHistory && diffCount === 0) continue
    if (!hasHistory && files.size === 0 && diffCount === 0) continue

    const docPath = chooseUpdateDocPath(asset, files)
    for (const relativePath of [...diff.added, ...diff.modified]) {
      const fullPath = assetFullPath(asset, relativePath)
      const content = files.get(fullPath)
      if (content !== undefined) addUpsert(fullPath, content)
    }
    const previousVersions = previousIndex?.versions ?? []
    const sequence = previousVersions.reduce((maximum, version) => Math.max(maximum, version.sequence), 0) + 1
    const id = `v${String(sequence).padStart(4, '0')}-${compactUtc(now)}`
    const snapshotRoot = `${historyRoot}/${id}`
    const createdAt = new Date(now).toISOString()
    let added = diff.added
    let modified = diff.modified
    let deleted = diff.deleted
    if (!hasHistory && diffCount === 0) {
      added = [...files.keys()].map(path => assetRelativePath(asset, path)).sort()
      modified = []
      deleted = []
    }
    const versionEntry = {
      id,
      sequence,
      createdAt,
      sessionId,
      transport,
      fileCount: files.size,
      added,
      modified,
      deleted,
      snapshot: snapshotRoot,
    }
    const index = {
      schemaVersion: 1,
      asset: { kind: asset.kind, name: asset.name, path: asset.remotePath },
      historyRoot,
      metadataPath: docPath,
      latestVersion: id,
      versions: [...previousVersions, versionEntry],
    }
    const snapshotDocPath = `${snapshotRoot}/UPDATE.md`
    addUpsert(snapshotDocPath, renderUpdateDoc(index, asset, snapshotDocPath))
    for (const [fullPath, content] of files) {
      addUpsert(`${snapshotRoot}/files/${assetRelativePath(asset, fullPath)}`, content)
    }
    addUpsert(docPath, renderUpdateDoc(index, asset, docPath))
    addUpsert(indexPath, `${JSON.stringify(index, null, 2)}\n`)

    for (const relativePath of diff.deleted) deletions.add(assetFullPath(asset, relativePath))
    if (previousMetadataPath && previousMetadataPath !== docPath && remoteMap.has(previousMetadataPath)) {
      deletions.add(previousMetadataPath)
    }
    assetFilesChanged += diffCount
    if (!changedNames.includes(asset.name)) changedNames.push(asset.name)
    versions.push({ name: asset.name, version: id, snapshot: snapshotRoot })
  }

  for (const path of [...deletions]) {
    if (upserts.has(path)) deletions.delete(path)
  }
  return {
    upserts: [...upserts].map(([path, content]) => ({ path, content })),
    deletions: [...deletions],
    changedNames,
    includedNames: [...new Set(includedNames)],
    versions,
    changedFiles: upserts.size + deletions.size,
    assetFilesChanged,
  }
}

class GitHubApiError extends Error {
  constructor(status, message, method, path) {
    super(message)
    this.name = 'GitHubApiError'
    this.status = status
    this.method = method
    this.path = path
  }
}

async function githubApi(token, method, path, body) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'dsh-github-asset-sync',
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let response
  try {
    response = await fetch(`${GITHUB_API_ROOT}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    })
  } catch (error) {
    throw new GitHubApiError(0, `GitHub request failed: ${errorMessage(error)}`, method, path)
  }
  const text = await response.text()
  let data = null
  if (text !== '') {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }
  if (!response.ok) {
    const detail = data && typeof data.message === 'string' ? data.message : `HTTP ${response.status}`
    const extra = data && Array.isArray(data.errors)
      ? ` (${data.errors.map(item => item?.message ?? JSON.stringify(item)).join('; ').slice(0, 180)})`
      : ''
    throw new GitHubApiError(response.status, `${detail}${extra}`, method, path)
  }
  return data
}

function ghCandidateCommands() {
  const commands = []
  if (typeof process.env.GH_PATH === 'string' && process.env.GH_PATH.trim() !== '') {
    commands.push(process.env.GH_PATH.trim())
  }
  commands.push('gh', 'gh.exe')
  if (process.platform === 'win32') {
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files'
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
    const localAppData = process.env.LOCALAPPDATA
    const programData = process.env.ProgramData
    commands.push(
      join(programFiles, 'GitHub CLI', 'gh.exe'),
      join(programFilesX86, 'GitHub CLI', 'gh.exe'),
    )
    if (localAppData) {
      commands.push(
        join(localAppData, 'GitHub CLI', 'gh.exe'),
        join(localAppData, 'Programs', 'GitHub CLI', 'gh.exe'),
      )
    }
    if (programData) commands.push(join(programData, 'chocolatey', 'bin', 'gh.exe'))
    commands.push(join(homedir(), 'scoop', 'shims', 'gh.exe'))
  } else {
    commands.push('/opt/homebrew/bin/gh', '/usr/local/bin/gh', '/usr/bin/gh', '/snap/bin/gh')
  }
  return [...new Set(commands)]
}

function runGhCommand(command, args, timeoutMs = 10000) {
  return new Promise(resolvePromise => {
    try {
      execFile(command, args, {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 256 * 1024,
        encoding: 'utf8',
        env: { ...process.env, GH_PROMPT_DISABLED: '1' },
      }, (error, stdout, stderr) => {
        resolvePromise({
          ok: error === null,
          error,
          stdout: typeof stdout === 'string' ? stdout : String(stdout ?? ''),
          stderr: typeof stderr === 'string' ? stderr : String(stderr ?? ''),
        })
      })
    } catch (error) {
      resolvePromise({ ok: false, error, stdout: '', stderr: '' })
    }
  })
}

/**
 * Resolve an existing GitHub login without prompting or storing a new token.
 * An explicit environment token wins; otherwise ask the installed GitHub CLI.
 * The CLI may be installed outside PATH (notably under Program Files on Windows).
 */
async function resolveGitHubApiAuth() {
  const envToken = (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '').trim()
  if (envToken !== '') return { token: envToken, source: 'env' }
  for (const command of ghCandidateCommands()) {
    if (command.includes(sep) && !existsSync(command)) continue
    const result = await runGhCommand(command, ['auth', 'token'], 10000)
    if (result.ok) {
      const token = result.stdout.trim()
      if (token !== '') return { token, source: 'gh', command }
    }
    if (result.error && result.error.code !== 'ENOENT') break
  }
  return null
}

/**
 * Upload a set of assets through GitHub's Git Data API. The remote tree is
 * compared by Git blob SHA, so unchanged files are never uploaded; text files
 * can be inlined in the new tree, while binary files use regular blobs.
 */
async function syncAssetsViaApi(assets, { owner, repo, branch, token, sessionId, now = Date.now() }) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  const encodedBranch = branch.split('/').map(encodeURIComponent).join('/')
  const refPath = `heads/${encodedBranch}`
  const localAssets = []
  let skipped = 0
  for (const asset of assets) {
    const collected = await collectAssetFiles(asset)
    localAssets.push({ ...asset, ...collected })
    skipped += collected.skipped
  }
  const blobCache = new Map()
  const uploadedBlobs = new Map()
  const readHistory = async (_path, sha) => {
    if (blobCache.has(sha)) return blobCache.get(sha)
    const blob = await githubApi(token, 'GET', `${base}/git/blobs/${sha}`)
    const raw = Buffer.from(blob.content ?? '', blob.encoding === 'base64' ? 'base64' : 'utf8')
    blobCache.set(sha, raw)
    return raw
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const ref = await githubApi(token, 'GET', `${base}/git/ref/${refPath}`)
    const headSha = ref.object.sha
    const commit = await githubApi(token, 'GET', `${base}/git/commits/${headSha}`)
    const treeSha = commit.tree.sha
    const tree = await githubApi(token, 'GET', `${base}/git/trees/${treeSha}?recursive=1`)
    if (tree.truncated) {
      throw new GitHubApiError(0, 'Repository tree is too large for incremental API sync.', 'GET', `${base}/git/trees/${treeSha}`)
    }
    const remoteMap = new Map()
    for (const entry of tree.tree ?? []) {
      if (entry && typeof entry.path === 'string' && typeof entry.sha === 'string') {
        remoteMap.set(entry.path, entry)
      }
    }
    const plan = await planAssetUpdates(localAssets, remoteMap, {
      sessionId,
      transport: 'github-api',
      now,
      readHistory,
    })
    if (plan.upserts.length === 0 && plan.deletions.length === 0) {
      return {
        kind: 'up_to_date',
        commit: headSha,
        transport: 'github-api',
        changedFiles: 0,
        assetFilesChanged: 0,
        skipped,
        assets: plan.includedNames,
        versions: [],
      }
    }

    const entries = []
    for (const change of plan.upserts) {
      if (canInlineTreeText(change.content)) {
        entries.push({
          path: change.path,
          mode: '100644',
          type: 'blob',
          content: change.content.toString('utf8'),
        })
      } else {
        const sha = gitBlobSha(change.content)
        let blobSha = uploadedBlobs.get(sha)
        if (!blobSha) {
          const blob = await githubApi(token, 'POST', `${base}/git/blobs`, {
            content: change.content.toString('base64'),
            encoding: 'base64',
          })
          blobSha = blob.sha
          uploadedBlobs.set(sha, blobSha)
        }
        entries.push({ path: change.path, mode: '100644', type: 'blob', sha: blobSha })
      }
    }
    for (const path of plan.deletions) {
      entries.push({ path, mode: '100644', type: 'blob', sha: null })
    }

    const newTree = await githubApi(token, 'POST', `${base}/git/trees`, {
      base_tree: treeSha,
      tree: entries,
    })
    const names = plan.changedNames
    const shownNames = names.slice(0, 8).join(', ')
    const more = names.length > 8 ? `, +${names.length - 8} more` : ''
    const versionNames = plan.versions.slice(0, 8)
      .map(version => `${version.name}=${version.version}`)
      .join(', ')
    const moreVersions = plan.versions.length > 8 ? `, +${plan.versions.length - 8} more` : ''
    const message = [
      'Sync assets from DSH session',
      '',
      `Session: ${sessionId}`,
      `Assets: ${shownNames || '(file changes only)'}${more}`,
      versionNames ? `Versions: ${versionNames}${moreVersions}` : '',
      'Transport: github-api',
    ].join('\n')
    const newCommit = await githubApi(token, 'POST', `${base}/git/commits`, {
      message,
      tree: newTree.sha,
      parents: [headSha],
    })
    try {
      await githubApi(token, 'PATCH', `${base}/git/refs/${refPath}`, {
        sha: newCommit.sha,
        force: false,
      })
    } catch (error) {
      if (error instanceof GitHubApiError && (error.status === 409 || error.status === 422) && attempt === 0) {
        continue
      }
      throw error
    }
    return {
      kind: 'pushed',
      commit: newCommit.sha,
      transport: 'github-api',
      changedFiles: plan.changedFiles,
      assetFilesChanged: plan.assetFilesChanged,
      skipped,
      assets: names,
      versions: plan.versions,
    }
  }
  throw new Error('GitHub API upload could not update the branch after a concurrent change.')
}

async function uploadAssetsWithFallback(assets, { repoUrl, branch, repoDir, sessionId, warn = () => {}, now = Date.now() }) {
  const repoInfo = repoWebInfo(repoUrl)
  let apiError
  if (repoInfo) {
    let auth = null
    try {
      auth = await resolveGitHubApiAuth()
    } catch (error) {
      warn(`GitHub API auth lookup failed; using Git: ${errorMessage(error)}`)
    }
    if (auth) {
      try {
        return await syncAssetsViaApi(assets, {
          owner: repoInfo.owner,
          repo: repoInfo.repo,
          branch,
          token: auth.token,
          sessionId,
          now,
        })
      } catch (error) {
        apiError = error
        warn(`GitHub API upload failed; falling back to Git: ${errorMessage(error)}`)
      }
    }
  }
  try {
    return await syncAssetsToGit(assets, { repoUrl, branch, repoDir, sessionId, now })
  } catch (error) {
    if (apiError) {
      throw new Error(sanitizeGitOutput(
        `${errorMessage(error)} | GitHub API: ${errorMessage(apiError)}`,
      ))
    }
    throw error
  }
}

/**
 * Register the session toggle, its Host RPC channel, and the agent tool.
 */
export function apply(ctx) {
  const warn = message => {
    try {
      ctx.logger?.warn?.(`github-asset-sync: ${message}`)
    } catch {
      // Logging must never break a sync.
    }
  }

  let state = loadState(warn)
  const repoDir = stagingRepoDirectory()
  let disposed = false
  let revision = 0
  const waiters = new Set()
  let writeChain = Promise.resolve()
  let writeSerial = 0
  let gitChain = Promise.resolve()
  const scheduled = new Map()
  const pendingAssets = new Map()
  const turnStates = new Map()
  const allTouched = new Map()
  const callSessions = new WeakMap()

  const wakeAll = () => {
    const pending = [...waiters]
    waiters.clear()
    for (const wake of pending) wake()
  }
  const notify = () => {
    revision += 1
    wakeAll()
  }

  const persist = () => {
    const body = `${JSON.stringify(state, null, 2)}\n`
    const next = writeChain.catch(() => {}).then(async () => {
      await mkdir(dataDirectory(), { recursive: true })
      const temporary = join(dataDirectory(), `.state.${process.pid}.${++writeSerial}.tmp`)
      try {
        await writeFile(temporary, body, 'utf8')
        await rename(temporary, stateFile())
      } catch (error) {
        try {
          await unlink(temporary)
        } catch {
          // Best-effort cleanup; the original write error wins.
        }
        throw error
      }
    })
    writeChain = next.catch(error => {
      warn(`state could not be saved: ${errorMessage(error)}`)
    })
    return next
  }
  const getEntry = sessionId => state.sessions[sessionId] ?? defaultSessionEntry()
  const ensureEntry = sessionId => {
    let entry = state.sessions[sessionId]
    if (entry === undefined) {
      entry = defaultSessionEntry()
      state.sessions[sessionId] = entry
    }
    return entry
  }
  const effectiveStatus = (sessionId, entry) => {
    if ((scheduled.get(sessionId) ?? 0) > 0) return 'syncing'
    if (entry.enabled !== true) return 'idle'
    return entry.lastStatus
  }
  const publicSession = sessionId => {
    const entry = getEntry(sessionId)
    const web = repoWebInfo(state.config.repoUrl)
    const status = effectiveStatus(sessionId, entry)
    const finishing = entry.enabled !== true && status === 'syncing'
    return {
      enabled: entry.enabled === true,
      status,
      finishing,
      repo: {
        label: web?.label ?? state.config.repoUrl,
        url: web?.url ?? '',
        branch: state.config.branch,
      },
      lastCommit: entry.lastCommit,
      lastCommitUrl: entry.lastCommit && web ? `${web.url}/commit/${entry.lastCommit}` : '',
      lastSyncAt: entry.lastSyncAt,
      lastCheckedAt: entry.lastCheckedAt,
      lastError: entry.lastError,
      lastAssets: entry.lastAssets,
      changedFiles: entry.changedFiles,
      skipped: entry.skipped,
      lastTransport: entry.lastTransport,
    }
  }

  const waitForChange = (since, signal) => {
    if (since === undefined || since !== revision || signal.aborted) return Promise.resolve()
    return new Promise(resolvePromise => {
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        waiters.delete(finish)
        signal.removeEventListener('abort', finish)
        resolvePromise()
      }
      const timer = setTimeout(finish, WAIT_MS)
      waiters.add(finish)
      signal.addEventListener('abort', finish, { once: true })
    })
  }

  const currentCwd = session => {
    try {
      return ctx.get('workingDirectory')?.get(session) ?? session.header.cwd
    } catch {
      return session.header.cwd
    }
  }

  const summaryPaths = (session, wantedTurn) => {
    const paths = []
    const changes = ctx.get('workspaceChanges')
    if (!changes) return paths
    for (const event of session.snapshotEvents()) {
      if (event.type !== 'workspace/changes') continue
      if (wantedTurn !== undefined && event.data?.turn !== wantedTurn) continue
      const summary = changes.summary(session.id, event.seq)
      if (!summary || !Array.isArray(summary.files)) continue
      for (const file of summary.files) {
        if (typeof file?.path !== 'string' || file.path === '') continue
        paths.push(isAbsolute(file.path) ? file.path : resolve(summary.cwd ?? session.header.cwd ?? '.', file.path))
      }
    }
    return paths
  }

  const allTouchedPaths = session => {
    const paths = new Set(allTouched.get(session.id) ?? [])
    try {
      for (const path of summaryPaths(session)) paths.add(path)
      for (const path of fileToolPathsFromHistory(session.snapshotEvents(), currentCwd(session))) paths.add(path)
    } catch (error) {
      warn(`workspace change summaries could not be read: ${errorMessage(error)}`)
    }
    return [...paths]
  }

  const recordTouched = (sessionId, rawPath) => {
    if (typeof rawPath !== 'string' || rawPath === '') return
    const path = resolve(rawPath)
    let all = allTouched.get(sessionId)
    if (all === undefined) {
      all = new Set()
      allTouched.set(sessionId, all)
    }
    all.add(path)
    let turn = turnStates.get(sessionId)
    if (turn === undefined) {
      turn = { turn: undefined, paths: new Set() }
      turnStates.set(sessionId, turn)
    }
    turn.paths.add(path)
  }

  const runSync = async (session, { extraPaths = [] } = {}) => {
    const sessionId = session.id
    let entry = state.sessions[sessionId]
    if (!entry || entry.enabled !== true) return publicSession(sessionId)

    let pending = pendingAssets.get(sessionId)
    if (pending === undefined) {
      pending = new Map()
      pendingAssets.set(sessionId, pending)
    }
    try {
      const found = await discoverAssets(currentCwd(session), {
        extraPaths: Array.isArray(extraPaths) ? extraPaths : [],
        env: defaultEnv(),
      })
      for (const asset of found) pending.set(asset.remotePath, asset)
    } catch (error) {
      entry = ensureEntry(sessionId)
      entry.lastCheckedAt = Date.now()
      entry.lastStatus = 'error'
      entry.lastError = `Could not inspect assets: ${errorMessage(error)}`.slice(0, MAX_ERROR_LENGTH)
      await persist().catch(() => {})
      notify()
      return publicSession(sessionId)
    }

    entry = ensureEntry(sessionId)
    entry.lastCheckedAt = Date.now()
    if (entry.enabled !== true) {
      await persist().catch(() => {})
      notify()
      return publicSession(sessionId)
    }
    if (pending.size === 0) {
      if (entry.lastStatus === 'error') entry.lastStatus = 'idle'
      entry.lastError = ''
      await persist().catch(() => {})
      notify()
      return publicSession(sessionId)
    }

    try {
      const result = await uploadAssetsWithFallback([...pending.values()], {
        repoUrl: state.config.repoUrl,
        branch: state.config.branch,
        repoDir,
        sessionId,
        warn,
      })
      const web = repoWebInfo(state.config.repoUrl)
      entry.lastTransport = result.transport === 'github-api' || result.transport === 'git'
        ? result.transport
        : ''
      if (result.kind === 'pushed') {
        entry.lastStatus = 'success'
        entry.lastCommit = result.commit
        entry.lastSyncAt = Date.now()
        entry.lastError = ''
        entry.lastAssets = result.assets.slice(0, 30)
        entry.changedFiles = result.changedFiles
        entry.skipped = result.skipped ?? 0
      } else {
        entry.lastStatus = 'up_to_date'
        if (result.commit) entry.lastCommit = result.commit
        entry.lastSyncAt = Date.now()
        entry.lastError = ''
        entry.lastAssets = result.assets.slice(0, 30)
        entry.changedFiles = 0
        entry.skipped = result.skipped ?? 0
      }
      pendingAssets.delete(sessionId)
      await persist().catch(() => {})
      notify()
      return publicSession(sessionId)
    } catch (error) {
      entry.lastStatus = 'error'
      entry.lastError = sanitizeGitOutput(errorMessage(error))
      await persist().catch(() => {})
      notify()
      warn(`sync failed: ${entry.lastError}`)
      return publicSession(sessionId)
    }
  }

  const enqueueSync = (sessionId, options = {}) => {
    if (disposed) return Promise.resolve(publicSession(sessionId))
    const session = ctx.sessions.get(sessionId)
    if (!session) return Promise.resolve(publicSession(sessionId))
    scheduled.set(sessionId, (scheduled.get(sessionId) ?? 0) + 1)
    notify()
    const run = gitChain.then(async () => {
      try {
        await runSync(session, options)
      } catch (error) {
        const entry = ensureEntry(sessionId)
        entry.lastStatus = 'error'
        entry.lastError = sanitizeGitOutput(errorMessage(error))
        entry.lastCheckedAt = Date.now()
        await persist().catch(() => {})
      } finally {
        const remaining = (scheduled.get(sessionId) ?? 1) - 1
        if (remaining > 0) scheduled.set(sessionId, remaining)
        else scheduled.delete(sessionId)
        notify()
      }
      return publicSession(sessionId)
    })
    gitChain = run.then(() => {}, () => {})
    return run
  }

  const setEnabled = async (sessionId, enabled) => {
    const session = ctx.sessions.get(sessionId)
    if (!session) throw new Error('The session is not active on this Host.')
    const entry = ensureEntry(sessionId)
    if (entry.enabled === enabled) return publicSession(sessionId)
    entry.enabled = enabled
    entry.lastError = ''
    if (!enabled) {
      if (entry.lastStatus === 'error') entry.lastStatus = 'idle'
      await persist()
      notify()
      return publicSession(sessionId)
    }
    await persist()
    notify()
    enqueueSync(sessionId, {
      extraPaths: allTouchedPaths(session),
    })
    return publicSession(sessionId)
  }

  const syncNow = async sessionId => {
    const session = ctx.sessions.get(sessionId)
    if (!session) throw new Error('The session is not active on this Host.')
    const entry = getEntry(sessionId)
    if (entry.enabled !== true) throw new Error('Asset sync is off for this session. Turn it on first.')
    return enqueueSync(sessionId, {
      extraPaths: allTouchedPaths(session),
    })
  }

  const configure = async (patch) => {
    let changed = false
    if (patch.repoUrl !== undefined) {
      if (!isValidGitHubRepoUrl(patch.repoUrl)) {
        throw new Error('repoUrl must be an HTTPS URL such as https://github.com/<owner>/<repo>.git (SSH git@github.com:<owner>/<repo>.git is also accepted).')
      }
      if (state.config.repoUrl !== patch.repoUrl) {
        state.config.repoUrl = patch.repoUrl
        changed = true
      }
    }
    if (patch.branch !== undefined) {
      if (!isValidBranchName(patch.branch)) throw new Error('branch must be a plain branch name without spaces or traversal segments.')
      if (state.config.branch !== patch.branch) {
        state.config.branch = patch.branch
        changed = true
      }
    }
    if (!changed && patch.repoUrl === undefined && patch.branch === undefined) {
      throw new Error('Provide repoUrl, branch, or both.')
    }
    if (changed) {
      await persist()
      notify()
    }
  }

  const describeSnapshot = snapshot => [
    `Asset sync is ${snapshot.enabled ? 'ON' : 'OFF'} for this session.`,
    `Status: ${snapshot.status}.`,
    `Repository: ${snapshot.repo.label} (branch ${snapshot.repo.branch}).`,
    snapshot.lastTransport === 'github-api'
      ? 'Last upload path: GitHub API (incremental).'
      : snapshot.lastTransport === 'git'
        ? 'Last upload path: Git staging-clone fallback.'
        : '',
    snapshot.lastCommit ? `Last commit: ${snapshot.lastCommit}.` : '',
    snapshot.lastError ? `Last error: ${snapshot.lastError}` : '',
  ].filter(Boolean).join(' ')

  ctx.tools.register({
    name: TOOL_NAME,
    description: 'Inspect or control automatic GitHub asset sync for this session. Skills directly under DSH skill roots and local DSH plugin bundles created or changed in the session are uploaded after each completed turn when the same per-session switch shown below the composer is on. Use set_enabled to flip that switch; sync_now runs a scan and upload now; configure changes the target GitHub repository URL or branch. Uploads use the GitHub API incrementally through an existing GH_TOKEN / GITHUB_TOKEN or GitHub CLI login; if that is unavailable, they fall back to Git and the machine\'s credential helper. No credentials are accepted by this tool.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'set_enabled', 'sync_now', 'configure'],
          description: 'status reads this session\'s state; set_enabled flips the session switch; sync_now uploads pending or session-touched assets; configure updates repoUrl and/or branch.',
        },
        enabled: { type: 'boolean', description: 'Required for set_enabled.' },
        repoUrl: { type: 'string', description: 'For configure: GitHub HTTPS or SSH clone URL.' },
        branch: { type: 'string', description: 'For configure: remote branch name.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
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
        return [{ type: 'text', text: value && typeof value.message === 'string' ? value.message : JSON.stringify(value) }]
      },
    },
    async execute(rawArgs, exec) {
      const args = rawArgs !== null && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {}
      const sessionId = exec?.agent?.session?.id ?? exec?.agent?.id
      if (typeof sessionId !== 'string' || sessionId === '') {
        return { ok: false, message: 'No active session is associated with this tool call.' }
      }
      try {
        if (args.action === 'status') {
          const snapshot = publicSession(sessionId)
          return { ok: true, message: describeSnapshot(snapshot), session: snapshot }
        }
        if (args.action === 'set_enabled') {
          if (typeof args.enabled !== 'boolean') return { ok: false, message: 'set_enabled requires a boolean enabled value.' }
          const snapshot = await setEnabled(sessionId, args.enabled)
          return { ok: true, message: describeSnapshot(snapshot), session: snapshot }
        }
        if (args.action === 'sync_now') {
          const snapshot = await syncNow(sessionId)
          const via = snapshot.lastTransport === 'github-api'
            ? ' via GitHub API (incremental)'
            : snapshot.lastTransport === 'git'
              ? ' via Git fallback'
              : ''
          const outcome = snapshot.status === 'success'
            ? `Uploaded ${snapshot.lastAssets.length} asset(s), ${snapshot.changedFiles} changed file(s)${via}. Commit ${snapshot.lastCommit}.`
            : snapshot.status === 'up_to_date'
              ? `The repository already matches the session assets${via}.`
              : `Sync finished with status ${snapshot.status}. ${snapshot.lastError || ''}`.trim()
          return { ok: snapshot.status !== 'error', message: outcome, session: snapshot }
        }
        if (args.action === 'configure') {
          await configure({
            repoUrl: typeof args.repoUrl === 'string' ? args.repoUrl.trim() : undefined,
            branch: typeof args.branch === 'string' ? args.branch.trim() : undefined,
          })
          const snapshot = publicSession(sessionId)
          return { ok: true, message: `${describeSnapshot(snapshot)} The new repository or branch takes effect on the next sync.`, session: snapshot }
        }
        return { ok: false, message: `Unknown action: ${String(args.action ?? '')}` }
      } catch (error) {
        return { ok: false, message: errorMessage(error), session: publicSession(sessionId) }
      }
    },
  })

  const handler = async (endpoint, payload, signal, peer) => {
    if (peer?.principal?.kind !== 'owner') {
      return failure('github-asset-sync/forbidden', 'Only the DSH owner can control asset sync.')
    }
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      return failure('github-asset-sync/bad-request', 'Expected a JSON object payload.')
    }
    const sessionId = payload.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 512) {
      return failure('github-asset-sync/bad-request', 'Expected a non-empty sessionId.')
    }

    if (endpoint === 'watch') {
      if (payload.since !== undefined && (!Number.isSafeInteger(payload.since) || payload.since < 0)) {
        return failure('github-asset-sync/bad-request', 'since must be a non-negative integer.')
      }
      await waitForChange(payload.since, signal)
      if (signal.aborted || disposed) {
        return failure('github-asset-sync/aborted', 'The asset sync read was cancelled.')
      }
      if (!ctx.sessions.get(sessionId)) {
        return failure('github-asset-sync/session-not-found', 'The session is not active on this Host.')
      }
      const startedAt = revision
      return { ok: true, value: { revision: startedAt, ...publicSession(sessionId) } }
    }

    if (endpoint === 'setEnabled') {
      if (typeof payload.enabled !== 'boolean') {
        return failure('github-asset-sync/bad-request', 'enabled must be a boolean.')
      }
      try {
        const snapshot = await setEnabled(sessionId, payload.enabled)
        return { ok: true, value: { revision, ...snapshot } }
      } catch (error) {
        return failure('github-asset-sync/set-failed', errorMessage(error))
      }
    }

    if (endpoint === 'syncNow') {
      try {
        const session = ctx.sessions.get(sessionId)
        if (!session) return failure('github-asset-sync/session-not-found', 'The session is not active on this Host.')
        if (getEntry(sessionId).enabled !== true) {
          return failure('github-asset-sync/disabled', 'Turn the switch on first.')
        }
        enqueueSync(sessionId, {
          extraPaths: allTouchedPaths(session),
        })
        return { ok: true, value: { revision, ...publicSession(sessionId) } }
      } catch (error) {
        return failure('github-asset-sync/sync-failed', errorMessage(error))
      }
    }

    return failure('github-asset-sync/not-found', 'Unknown endpoint.')
  }

  ctx.effect(
    () => ctx.connection.rpc.handle(CHANNEL, handler),
    'github-asset-sync: RPC channel',
  )

  ctx.effect(() => () => {
    disposed = true
    wakeAll()
  }, 'github-asset-sync: release pending status reads')

  ctx.on('tools/pre-execute', async (exec, next) => {
    const sessionId = exec?.agent?.session?.id ?? exec?.agent?.id
    if (typeof sessionId === 'string' && sessionId !== '') callSessions.set(exec, sessionId)
    return next()
  })

  const captureIntent = async (target, actor, next) => {
    const intent = await next()
    const sessionId = actor !== null && typeof actor === 'object' ? callSessions.get(actor) : undefined
    if (typeof sessionId === 'string') {
      try {
        const fs = ctx.get('fs')
        const path = fs?.processPath?.(target)
        if (typeof path === 'string' && path !== '') recordTouched(sessionId, path)
      } catch (error) {
        warn(`changed file could not be recorded: ${errorMessage(error)}`)
      }
    }
    return intent
  }
  ctx.on('fs/write-intent', captureIntent, { prepend: true })
  ctx.on('fs/edit-intent', captureIntent, { prepend: true })
  ctx.on('fs/delete-intent', captureIntent, { prepend: true })

  ctx.on('session/event', (session, event) => {
    const sessionId = session.id
    if (event.type === 'turn/start') {
      turnStates.set(sessionId, {
        turn: event.data?.turn,
        paths: new Set(),
      })
      return
    }
    if (event.type !== 'turn/end') return

    const active = turnStates.get(sessionId)
    const extra = new Set()
    if (active && (active.turn === undefined || active.turn === event.data?.turn)) {
      turnStates.delete(sessionId)
      for (const path of active.paths) extra.add(path)
    }
    const entry = state.sessions[sessionId]
    if (!entry || entry.enabled !== true) return

    try {
      for (const path of summaryPaths(session, event.data?.turn)) extra.add(path)
    } catch (error) {
      warn(`turn change summary could not be added: ${errorMessage(error)}`)
    }
    enqueueSync(sessionId, {
      extraPaths: [...extra],
    })
  })

  ctx.on('session/disposed', session => {
    const sessionId = session.id
    turnStates.delete(sessionId)
    allTouched.delete(sessionId)
    pendingAssets.delete(sessionId)
  })
}

export const __internals = {
  GitHubApiError,
  assetHistoryBase,
  assetRelativePath,
  canInlineTreeText,
  chooseUpdateDocPath,
  classifyTouchedPath,
  collectAssetFiles,
  copyAssetToRepo,
  defaultEnv,
  diffAssetFiles,
  discoverAssets,
  fileToolPathsFromCall,
  fileToolPathsFromHistory,
  gitBlobSha,
  githubApi,
  normalizeHistoryIndex,
  planAssetUpdates,
  readGitTreeMap,
  renderUpdateDoc,
  isPluginManifest,
  isValidBranchName,
  isValidGitHubRepoUrl,
  knownAssetsFor,
  prepareStagingRepo,
  repoWebInfo,
  resolveGitHubApiAuth,
  sanitizeGitOutput,
  skillRootsFor,
  syncAssetsToGit,
  syncAssetsViaApi,
  uploadAssetsWithFallback,
}
