/**
 * Host half of the merged skill hub.
 *
 * It owns the related pieces of the merged skill hub:
 *  - the durable, reversible enable gate for the global skill catalog;
 *  - a global catalog RPC used by the left-sidebar "Available skills" page,
 *    including persistent enable and pin settings;
 *  - a session-aware catalog RPC used by the in-conversation skill shelf.
 *
 * DSH 0.3.0-rc.4 has no per-skill enable API. The enable gate therefore wraps
 * the shared SkillRegistry's filtered reads (`snapshot`, and through it `list`,
 * plus `get`) and restores the original descriptors on unload. The global RPC
 * keeps a captured original snapshot so disabled rows stay visible.
 */

import { readFileSync } from 'node:fs'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const SESSION_CHANNEL = '/dsh-session-skill-shelf'
const GLOBAL_CHANNEL = '/dsh-skill-hub-global'
const LIST_ENDPOINT = 'list'
const READ_ENDPOINT = 'read'
const SET_ENDPOINT = 'set'
const PIN_ENDPOINT = 'pin'
const CATEGORY_ENDPOINT = 'category'
const WAIT_MS = 12000
const MAX_SESSION_ID_LENGTH = 512
const STATE_VERSION = 1
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const CATEGORY_IDS = new Set(['video', 'image', 'document', 'development', 'research', 'other'])
const RAW_SKILLS = Symbol.for('cordis.original')
// Keep the pre-merge identity for two reasons: the persisted switch file
// survives the merge, and an old and merged copy can share one ref-counted
// gate during the live migration before the old bundle is removed.
const GATE = Symbol.for('@dsh-local/view-686f02c5-827f-428a-b5cb-c3034800b053/skills-gate')

let temporarySerial = 0

export const inject = ['connection', 'sessionSkillCatalog', 'skills']

function failure(code, message) {
  return { ok: false, error: { code, message } }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function resolveStateHome() {
  const configured = process.env.DSH_HOME
  if (typeof configured === 'string' && configured.trim() !== '') {
    const value = configured.trim()
    if (value === '~') return homedir()
    if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2))
    return resolve(value)
  }
  return join(homedir(), '.dsh')
}

// Intentionally retain the original plugin's data path so switches already
// saved by "Available skills" remain effective after the merge.
const STATE_DIRECTORY = join(
  resolveStateHome(),
  'data',
  'dsh-local-view-686f02c5-827f-428a-b5cb-c3034800b053',
)
const STATE_FILE = join(STATE_DIRECTORY, 'disabled-skills.json')
const PIN_STATE_FILE = join(STATE_DIRECTORY, 'pinned-skills.json')
const CATEGORY_STATE_FILE = join(STATE_DIRECTORY, 'skill-categories.json')

function loadDisabledState(warn) {
  let text
  try {
    text = readFileSync(STATE_FILE, 'utf8')
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return new Set()
    warn?.(`skill-hub: saved state could not be read: ${errorMessage(error)}`)
    return new Set()
  }

  try {
    const parsed = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)
      || parsed.version !== STATE_VERSION || !Array.isArray(parsed.disabled)) {
      throw new Error('unexpected state shape')
    }
    const disabled = new Set()
    for (const name of parsed.disabled) {
      if (typeof name === 'string' && SKILL_NAME.test(name)) disabled.add(name)
    }
    return disabled
  } catch (error) {
    warn?.(`skill-hub: saved state was ignored: ${errorMessage(error)}`)
    return new Set()
  }
}

async function writeJsonState(file, value) {
  const directory = dirname(file)
  await mkdir(directory, { recursive: true })
  const temporary = `${file}.${process.pid}.${++temporarySerial}.tmp`
  const body = `${JSON.stringify(value, null, 2)}\n`
  try {
    await writeFile(temporary, body, 'utf8')
    await rename(temporary, file)
  } catch (error) {
    try {
      await unlink(temporary)
    } catch {
      // The temporary write is best-effort cleanup; the original error wins.
    }
    throw error
  }
}

function loadPinnedState(warn) {
  let text
  try {
    text = readFileSync(PIN_STATE_FILE, 'utf8')
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return []
    warn?.(`skill-hub: saved pin state could not be read: ${errorMessage(error)}`)
    return []
  }

  try {
    const parsed = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)
      || parsed.version !== STATE_VERSION || !Array.isArray(parsed.pinned)) {
      throw new Error('unexpected pin state shape')
    }
    const pinned = []
    const seen = new Set()
    for (const name of parsed.pinned) {
      if (typeof name === 'string' && SKILL_NAME.test(name) && !seen.has(name)) {
        seen.add(name)
        pinned.push(name)
      }
    }
    return pinned
  } catch (error) {
    warn?.(`skill-hub: saved pin state was ignored: ${errorMessage(error)}`)
    return []
  }
}

async function writeDisabledState(disabled) {
  await writeJsonState(STATE_FILE, {
    version: STATE_VERSION,
    disabled: [...disabled].sort(),
  })
}

async function writePinnedState(pinned) {
  await writeJsonState(PIN_STATE_FILE, {
    version: STATE_VERSION,
    pinned: [...pinned],
  })
}

function loadCategoryState(warn) {
  let text
  try {
    text = readFileSync(CATEGORY_STATE_FILE, 'utf8')
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return {}
    warn?.(`skill-hub: saved category state could not be read: ${errorMessage(error)}`)
    return {}
  }

  try {
    const parsed = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)
      || parsed.version !== STATE_VERSION
      || parsed.assignments === null || typeof parsed.assignments !== 'object'
      || Array.isArray(parsed.assignments)) {
      throw new Error('unexpected category state shape')
    }
    const assignments = {}
    for (const [name, category] of Object.entries(parsed.assignments)) {
      if (SKILL_NAME.test(name) && CATEGORY_IDS.has(category)) assignments[name] = category
    }
    return assignments
  } catch (error) {
    warn?.(`skill-hub: saved category state was ignored: ${errorMessage(error)}`)
    return {}
  }
}

async function writeCategoryState(assignments) {
  const sorted = Object.fromEntries(
    Object.entries(assignments).sort(([a], [b]) => a.localeCompare(b)),
  )
  await writeJsonState(CATEGORY_STATE_FILE, {
    version: STATE_VERSION,
    assignments: sorted,
  })
}

function restoreOwnProperty(target, key, descriptor) {
  if (descriptor === undefined) {
    delete target[key]
  } else {
    Object.defineProperty(target, key, descriptor)
  }
}

/**
 * Install (or join) the one reversible filter over a SkillRegistry instance.
 * `list()` calls `snapshot()` on the same receiver, so filtering snapshot and
 * get covers every model and user lookup without touching provider state.
 */
function acquireGate(rawSkills, warn) {
  const existing = rawSkills[GATE]
  if (existing !== undefined) {
    existing.refs += 1
    return existing
  }

  const originalSnapshot = rawSkills.snapshot
  const originalGet = rawSkills.get
  if (typeof originalSnapshot !== 'function' || typeof originalGet !== 'function') {
    throw new Error('skill-hub: ctx.skills does not expose snapshot/get')
  }

  const snapshotDescriptor = Object.getOwnPropertyDescriptor(rawSkills, 'snapshot')
  const getDescriptor = Object.getOwnPropertyDescriptor(rawSkills, 'get')
  const state = {
    refs: 1,
    disabled: loadDisabledState(warn),
    writeChain: Promise.resolve(),
  }

  const gatedSnapshot = async function snapshot(options) {
    const snapshot = await originalSnapshot.call(this, options)
    const disabled = state.disabled
    if (disabled.size === 0) return snapshot
    const skills = snapshot.skills.filter(skill => !disabled.has(skill.name))
    if (skills.length === snapshot.skills.length) return snapshot
    return { ...snapshot, skills }
  }

  const gatedGet = async function get(name, options) {
    if (state.disabled.has(name)) return undefined
    return originalGet.call(this, name, options)
  }

  state.rawSnapshot = options => originalSnapshot.call(rawSkills, options)
  state.restore = () => {
    if (rawSkills[GATE] !== state) return
    if (rawSkills.snapshot === gatedSnapshot) {
      restoreOwnProperty(rawSkills, 'snapshot', snapshotDescriptor)
    }
    if (rawSkills.get === gatedGet) {
      restoreOwnProperty(rawSkills, 'get', getDescriptor)
    }
    delete rawSkills[GATE]
  }

  Object.defineProperty(rawSkills, 'snapshot', {
    value: gatedSnapshot,
    configurable: true,
    writable: true,
  })
  Object.defineProperty(rawSkills, 'get', {
    value: gatedGet,
    configurable: true,
    writable: true,
  })
  rawSkills[GATE] = state
  return state
}

function parseSessionListRequest(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, message: 'Expected a JSON object payload.' }
  }
  for (const key of Object.keys(payload)) {
    if (key !== 'sessionId' && key !== 'since') {
      return { ok: false, message: `Unexpected request field: ${key}` }
    }
  }
  if (typeof payload.sessionId !== 'string'
    || payload.sessionId.length === 0
    || payload.sessionId.length > MAX_SESSION_ID_LENGTH) {
    return { ok: false, message: 'Expected a non-empty sessionId.' }
  }
  if (payload.since !== undefined
    && (!Number.isSafeInteger(payload.since) || payload.since < 0)) {
    return { ok: false, message: 'The since field must be a non-negative integer.' }
  }
  return { ok: true, sessionId: payload.sessionId, since: payload.since }
}

function parseGlobalReadRequest(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, message: 'Expected a JSON object payload.' }
  }
  const keys = Object.keys(payload)
  if (keys.some(key => key !== 'since')) {
    return { ok: false, message: 'Unexpected read request field.' }
  }
  if (payload.since === undefined) return { ok: true, since: undefined }
  if (!Number.isSafeInteger(payload.since) || payload.since < 0) {
    return { ok: false, message: 'The since field must be a non-negative integer.' }
  }
  return { ok: true, since: payload.since }
}

function parseSetRequest(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, message: 'Expected a JSON object payload.' }
  }
  const keys = Object.keys(payload)
  if (keys.length !== 2 || !Object.hasOwn(payload, 'name') || !Object.hasOwn(payload, 'enabled')) {
    return { ok: false, message: 'Expected exactly name and enabled.' }
  }
  if (typeof payload.name !== 'string' || !SKILL_NAME.test(payload.name)) {
    return { ok: false, message: 'The name field must be a valid skill name.' }
  }
  if (typeof payload.enabled !== 'boolean') {
    return { ok: false, message: 'The enabled field must be a boolean.' }
  }
  return { ok: true, name: payload.name, enabled: payload.enabled }
}

function parsePinRequest(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, message: 'Expected a JSON object payload.' }
  }
  const keys = Object.keys(payload)
  if (keys.length !== 2 || !Object.hasOwn(payload, 'name') || !Object.hasOwn(payload, 'pinned')) {
    return { ok: false, message: 'Expected exactly name and pinned.' }
  }
  if (typeof payload.name !== 'string' || !SKILL_NAME.test(payload.name)) {
    return { ok: false, message: 'The name field must be a valid skill name.' }
  }
  if (typeof payload.pinned !== 'boolean') {
    return { ok: false, message: 'The pinned field must be a boolean.' }
  }
  return { ok: true, name: payload.name, pinned: payload.pinned }
}

function parseCategoryRequest(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, message: 'Expected a JSON object payload.' }
  }
  const keys = Object.keys(payload)
  if (keys.length !== 2 || !Object.hasOwn(payload, 'name') || !Object.hasOwn(payload, 'category')) {
    return { ok: false, message: 'Expected exactly name and category.' }
  }
  if (typeof payload.name !== 'string' || !SKILL_NAME.test(payload.name)) {
    return { ok: false, message: 'The name field must be a valid skill name.' }
  }
  if (payload.category !== null && !CATEGORY_IDS.has(payload.category)) {
    return { ok: false, message: 'The category field must be a known category id or null.' }
  }
  return { ok: true, name: payload.name, category: payload.category }
}

/** Keep only summary fields for the session launcher; never expose paths or bodies. */
function publicSessionSkills(skills, categories) {
  const list = Array.isArray(skills) ? skills : []
  const result = []
  for (const skill of list) {
    if (skill === null || typeof skill !== 'object') continue
    if (typeof skill.name !== 'string' || skill.name.length === 0) continue
    result.push({
      name: skill.name,
      description: typeof skill.description === 'string' ? skill.description : '',
      whenToUse: typeof skill.whenToUse === 'string' ? skill.whenToUse : '',
      modelInvocable: skill.modelInvocable === true,
      category: categories[skill.name] ?? null,
    })
  }
  return result
}

/** Keep the display fields the global page and its enable switches need. */
function publicGlobalSkills(skills, disabled, categories) {
  const list = Array.isArray(skills) ? skills : []
  return list.map(skill => {
    const name = String(skill.name ?? '')
    return {
      name,
      description: typeof skill.description === 'string' ? skill.description : '',
      source: String(skill.source ?? ''),
      provider: String(skill.provider ?? ''),
      modelInvocable: skill.invocation?.modelInvocable === true,
      userInvocable: skill.invocation?.userInvocable === true,
      enabled: !disabled.has(name),
      category: categories[name] ?? null,
    }
  })
}

export function apply(ctx) {
  const rawSkills = ctx.skills[RAW_SKILLS] ?? ctx.skills
  const warn = message => ctx.logger?.warn?.(message)
  const gate = acquireGate(rawSkills, warn)
  if (gate.pinState === undefined) {
    // Share pins alongside the gate so mounted/reloaded copies serialize their
    // writes and see the same order without another singleton store.
    gate.pinState = { names: loadPinnedState(warn), writeChain: Promise.resolve() }
  }
  const pinState = gate.pinState
  if (gate.categoryState === undefined) {
    gate.categoryState = {
      assignments: loadCategoryState(warn),
      writeChain: Promise.resolve(),
    }
  }
  const categoryState = gate.categoryState

  let gateReleased = false
  ctx.effect(() => () => {
    if (gateReleased) return
    gateReleased = true
    gate.refs -= 1
    if (gate.refs <= 0) gate.restore()
  }, 'skill-hub: reversible skill gate')

  let revision = 0
  let disposed = false
  const waiters = new Set()

  const wakeAll = () => {
    const pending = [...waiters]
    waiters.clear()
    for (const wake of pending) wake()
  }

  const invalidateCatalog = () => {
    revision += 1
    wakeAll()
  }
  if (!(gate.catalogInvalidators instanceof Set)) gate.catalogInvalidators = new Set()
  const catalogInvalidators = gate.catalogInvalidators
  ctx.effect(() => {
    catalogInvalidators.add(invalidateCatalog)
    return () => { catalogInvalidators.delete(invalidateCatalog) }
  }, 'skill-hub: shared catalog invalidators')
  const invalidateAllCatalogs = () => {
    for (const invalidate of [...catalogInvalidators]) invalidate()
  }

  // The global registry, a Session's preset, and its workspace root all feed
  // what can be loaded. Reuse DSH's own invalidation signals for the RPCs.
  ctx.on('skills/change', invalidateCatalog)
  ctx.on('agent-preset/selected', invalidateCatalog)
  ctx.on('session/event', (_session, event) => {
    if (event?.type === 'workspace-root/change') invalidateCatalog()
  })

  ctx.effect(() => () => {
    disposed = true
    wakeAll()
  }, 'skill-hub: release pending catalog reads')

  const waitForChange = (since, signal) => {
    if (disposed || since === undefined || since !== revision || signal.aborted) return Promise.resolve()
    return new Promise((resolve) => {
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        waiters.delete(done)
        signal.removeEventListener('abort', done)
        resolve()
      }
      const timer = setTimeout(done, WAIT_MS)
      waiters.add(done)
      signal.addEventListener('abort', done, { once: true })
    })
  }

  const readGlobalSnapshot = async signal => {
    const snapshot = await gate.rawSnapshot({ signal })
    return {
      complete: snapshot.complete === true,
      skills: publicGlobalSkills(snapshot.skills, gate.disabled, categoryState.assignments),
      pins: [...pinState.names],
    }
  }

  const setEnabled = (name, enabled, signal) => {
    const operation = async () => {
      if (signal.aborted || disposed) {
        return failure('available-skills/aborted', 'The skill change was cancelled.')
      }

      let snapshot
      try {
        snapshot = await gate.rawSnapshot({ signal })
      } catch (error) {
        if (signal.aborted || disposed) {
          return failure('available-skills/aborted', 'The skill change was cancelled.')
        }
        warn(`skill-hub: catalog read before a change failed: ${errorMessage(error)}`)
        return failure('available-skills/read-failed', 'The skill catalog could not be read.')
      }
      if (signal.aborted || disposed) {
        return failure('available-skills/aborted', 'The skill change was cancelled.')
      }

      if (!snapshot.skills.some(skill => skill.name === name)) {
        return failure('available-skills/not-found', `Skill "${name}" is no longer available.`)
      }

      const currentlyEnabled = !gate.disabled.has(name)
      if (currentlyEnabled === enabled) {
        return { ok: true, value: { name, enabled } }
      }

      const next = new Set(gate.disabled)
      if (enabled) next.delete(name)
      else next.add(name)

      try {
        await writeDisabledState(next)
      } catch (error) {
        warn(`skill-hub: saved state could not be written: ${errorMessage(error)}`)
        return failure('available-skills/persist-failed', 'The skill setting could not be saved.')
      }

      gate.disabled = next
      try {
        ctx.emit('skills/change')
      } catch (error) {
        warn(`skill-hub: skills/change notification failed: ${errorMessage(error)}`)
      }
      try {
        // The composer's slash-suggestion cache is cleared by this existing
        // manager invalidation notice. Reusing it avoids leaving a just
        // disabled name suggested by the client after the host has blocked it.
        ctx.emit('plugin-manager/changed', { reason: 'plugin' })
      } catch (error) {
        warn(`skill-hub: plugin-manager/changed notification failed: ${errorMessage(error)}`)
      }
      return { ok: true, value: { name, enabled } }
    }

    const queued = gate.writeChain.then(operation, operation)
    gate.writeChain = queued.then(() => undefined, () => undefined)
    return queued
  }

  const setPinned = (name, pinned, signal) => {
    const operation = async () => {
      if (signal.aborted || disposed) {
        return failure('available-skills/aborted', 'The skill change was cancelled.')
      }
      const currentlyPinned = pinState.names.includes(name)
      if (currentlyPinned === pinned) {
        return { ok: true, value: { name, pinned, pins: [...pinState.names] } }
      }
      const next = pinned
        ? [name, ...pinState.names.filter(item => item !== name)]
        : pinState.names.filter(item => item !== name)
      try {
      await writePinnedState(next)
      } catch (error) {
        warn(`skill-hub: saved pin state could not be written: ${errorMessage(error)}`)
        return failure('available-skills/persist-failed', 'The pin setting could not be saved.')
      }
      pinState.names = next
      invalidateAllCatalogs()
      return { ok: true, value: { name, pinned, pins: [...pinState.names] } }
    }

    const queued = pinState.writeChain.then(operation, operation)
    pinState.writeChain = queued.then(() => undefined, () => undefined)
    return queued
  }

  const setCategory = (name, category, signal) => {
    const operation = async () => {
      if (signal.aborted || disposed) {
        return failure('available-skills/aborted', 'The skill change was cancelled.')
      }
      const current = categoryState.assignments[name] ?? null
      if (current === category) {
        return { ok: true, value: { name, category } }
      }
      const next = { ...categoryState.assignments }
      if (category === null) delete next[name]
      else next[name] = category
      try {
      await writeCategoryState(next)
      } catch (error) {
        warn(`skill-hub: saved category state could not be written: ${errorMessage(error)}`)
        return failure('available-skills/persist-failed', 'The skill category could not be saved.')
      }
      categoryState.assignments = next
      invalidateAllCatalogs()
      return { ok: true, value: { name, category } }
    }

    const queued = categoryState.writeChain.then(operation, operation)
    categoryState.writeChain = queued.then(() => undefined, () => undefined)
    return queued
  }

  const sessionHandler = async (endpoint, payload, signal, peer) => {
    if (peer?.principal?.kind !== 'owner') {
      return failure('session-skill-shelf/forbidden', 'Only the DSH owner can read this catalog.')
    }
    if (endpoint !== LIST_ENDPOINT) {
      return failure('session-skill-shelf/not-found', 'Unknown endpoint.')
    }

    const request = parseSessionListRequest(payload)
    if (!request.ok) return failure('session-skill-shelf/bad-request', request.message)

    await waitForChange(request.since, signal)
    if (signal.aborted || disposed) {
      return failure('session-skill-shelf/aborted', 'The catalog read was cancelled.')
    }

    // If discovery itself triggers an invalidation, the returned revision is
    // older than the live one; the next long-poll then re-reads immediately.
    const startedAt = revision
    try {
      const value = await ctx.sessionSkillCatalog.list({ sessionId: request.sessionId }, signal)
      if (signal.aborted || disposed) {
        return failure('session-skill-shelf/aborted', 'The catalog read was cancelled.')
      }
      return {
        ok: true,
        value: {
          revision: startedAt,
          skills: publicSessionSkills(value?.skills, categoryState.assignments),
          pins: [...pinState.names],
        },
      }
    } catch (error) {
      if (signal.aborted || disposed) {
        return failure('session-skill-shelf/aborted', 'The catalog read was cancelled.')
      }
      warn(`skill-hub: session catalog read failed: ${errorMessage(error)}`)
      return failure('session-skill-shelf/read-failed', 'The session skill catalog could not be read.')
    }
  }

  const globalHandler = async (endpoint, payload, signal, peer) => {
    if (peer?.principal?.kind !== 'owner') {
      return failure('available-skills/forbidden', 'Only the DSH owner can read or change the skill catalog.')
    }

    if (endpoint === SET_ENDPOINT) {
      const request = parseSetRequest(payload)
      if (!request.ok) return failure('available-skills/bad-request', request.message)
      try {
        return await setEnabled(request.name, request.enabled, signal)
      } catch (error) {
        warn(`skill-hub: set failed: ${errorMessage(error)}`)
        return failure('available-skills/set-failed', 'The skill setting could not be changed.')
      }
    }

    if (endpoint === PIN_ENDPOINT) {
      const request = parsePinRequest(payload)
      if (!request.ok) return failure('available-skills/bad-request', request.message)
      try {
        return await setPinned(request.name, request.pinned, signal)
      } catch (error) {
        warn(`skill-hub: pin failed: ${errorMessage(error)}`)
        return failure('available-skills/pin-failed', 'The pin setting could not be changed.')
      }
    }

    if (endpoint === CATEGORY_ENDPOINT) {
      const request = parseCategoryRequest(payload)
      if (!request.ok) return failure('available-skills/bad-request', request.message)
      try {
        return await setCategory(request.name, request.category, signal)
      } catch (error) {
        warn(`skill-hub: category failed: ${errorMessage(error)}`)
        return failure('available-skills/category-failed', 'The skill category could not be changed.')
      }
    }

    if (endpoint !== READ_ENDPOINT) {
      return failure('available-skills/not-found', 'Unknown endpoint.')
    }

    const request = parseGlobalReadRequest(payload)
    if (!request.ok) return failure('available-skills/bad-request', request.message)

    await waitForChange(request.since, signal)
    if (signal.aborted || disposed) {
      return failure('available-skills/aborted', 'The catalog read was cancelled.')
    }

    const startedAt = revision
    try {
      const value = await readGlobalSnapshot(signal)
      if (signal.aborted || disposed) {
        return failure('available-skills/aborted', 'The catalog read was cancelled.')
      }
      value.revision = startedAt
      return { ok: true, value }
    } catch (error) {
      if (signal.aborted || disposed) {
        return failure('available-skills/aborted', 'The catalog read was cancelled.')
      }
      warn(`skill-hub: global catalog read failed: ${errorMessage(error)}`)
      return failure('available-skills/read-failed', 'The skill catalog could not be read.')
    }
  }

  ctx.effect(
    () => ctx.connection.rpc.handle(SESSION_CHANNEL, sessionHandler),
    'skill-hub: session catalog RPC channel',
  )
  ctx.effect(
    () => ctx.connection.rpc.handle(GLOBAL_CHANNEL, globalHandler),
    'skill-hub: global catalog RPC channel',
  )
}
