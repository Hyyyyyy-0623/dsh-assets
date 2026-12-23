import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const home = await mkdtemp(join(tmpdir(), 'skill-hub-check-'))
process.env.DSH_HOME = home

const { apply } = await import('../index.js')
const GLOBAL_CHANNEL = '/dsh-skill-hub-global'
const SESSION_CHANNEL = '/dsh-session-skill-shelf'
const OWNER = { principal: { kind: 'owner' } }
const GUEST = { principal: { kind: 'guest' } }
const signal = new AbortController().signal

function beforeDeadline(promise, label) {
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out waiting for ${label}`)), 1000)
    timer.unref?.()
  })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}

function summary(name, description) {
  return {
    name,
    description,
    source: 'bundled',
    provider: 'fake',
    invocation: { modelInvocable: true, userInvocable: true },
  }
}

class FakeSkills {
  constructor() {
    this.entries = [summary('alpha', 'Alpha description'), summary('beta', 'Beta description')]
    this.flags = []
  }

  async snapshot(options = {}) {
    this.flags.push(options)
    return {
      skills: this.entries.map(entry => ({ ...entry, invocation: { ...entry.invocation } })),
      complete: true,
    }
  }

  async list(options = {}) {
    return (await this.snapshot(options)).skills
  }

  async get(name) {
    const found = this.entries.find(entry => entry.name === name)
    return found === undefined
      ? undefined
      : { ...found, invocation: { ...found.invocation }, content: 'body' }
  }
}

function createEventBus() {
  const listeners = new Map()
  return {
    on(event, listener) {
      const group = listeners.get(event) ?? new Set()
      group.add(listener)
      listeners.set(event, group)
      return () => { group.delete(listener) }
    },
    emit(event, ...args) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(...args)
    },
  }
}

const bus = createEventBus()

function createContext(skills) {
  const handlers = new Map()
  const offs = []
  const cleanups = []
  const logs = []
  const sessionCalls = []

  const ctx = {
    skills,
    logger: { warn: message => logs.push(String(message)) },
    on(event, listener) {
      const off = bus.on(event, listener)
      offs.push(off)
      return off
    },
    emit: bus.emit,
    effect(callback) {
      const result = callback()
      if (typeof result === 'function') cleanups.push(result)
      return () => {}
    },
    connection: {
      rpc: {
        handle(channel, handler) {
          handlers.set(channel, handler)
          return () => { handlers.delete(channel) }
        },
      },
    },
    sessionSkillCatalog: {
      async list(request, requestSignal) {
        sessionCalls.push({ request, hasSignal: requestSignal !== undefined })
        const snapshot = await skills.snapshot({ signal: requestSignal })
        return {
          skills: snapshot.skills.map(skill => ({
            name: skill.name,
            description: skill.description,
            modelInvocable: skill.invocation.modelInvocable,
          })),
        }
      },
    },
  }

  apply(ctx)
  assert.equal(typeof handlers.get(GLOBAL_CHANNEL), 'function')
  assert.equal(typeof handlers.get(SESSION_CHANNEL), 'function')

  return {
    callGlobal(endpoint, payload, caller = OWNER, requestSignal = signal) {
      return handlers.get(GLOBAL_CHANNEL)(endpoint, payload, requestSignal, caller)
    },
    callSession(payload, caller = OWNER, requestSignal = signal) {
      return handlers.get(SESSION_CHANNEL)('list', payload, requestSignal, caller)
    },
    logs,
    sessionCalls,
    async dispose() {
      for (let index = cleanups.length - 1; index >= 0; index -= 1) await cleanups[index]()
      for (const off of offs.splice(0)) off()
    },
  }
}

const skills = new FakeSkills()
const first = createContext(skills)

let result = await first.callGlobal('read', {})
assert.equal(result.ok, true)
assert.equal(result.value.complete, true)
assert.deepEqual(result.value.skills.map(skill => skill.name), ['alpha', 'beta'])
assert.deepEqual(result.value.skills.map(skill => skill.enabled), [true, true])
assert.deepEqual(result.value.pins, [])
const originalRevision = result.value.revision

let sessionResult = await first.callSession({ sessionId: 'session-a' })
assert.equal(sessionResult.ok, true)
assert.deepEqual(sessionResult.value.skills.map(skill => skill.name), ['alpha', 'beta'])
assert.equal(sessionResult.value.skills[0].description, 'Alpha description')
assert.deepEqual(sessionResult.value.pins, [])

// Both views share one revision and one change wake-up from the enable gate.
const waitingGlobal = first.callGlobal('read', { since: originalRevision })
const waitingSession = first.callSession({ sessionId: 'session-a', since: originalRevision })
const setting = await first.callGlobal('set', { name: 'alpha', enabled: false })
assert.equal(setting.ok, true)
assert.deepEqual(setting.value, { name: 'alpha', enabled: false })
assert.equal(await skills.get('alpha'), undefined)
assert.equal((await skills.get('beta')).name, 'beta')
assert.deepEqual((await skills.list()).map(skill => skill.name), ['beta'])
assert.deepEqual((await skills.snapshot()).skills.map(skill => skill.name), ['beta'])

result = await waitingGlobal
assert.equal(result.ok, true)
assert.ok(result.value.revision > originalRevision)
assert.equal(result.value.skills.find(skill => skill.name === 'alpha').enabled, false)
assert.equal(result.value.skills.find(skill => skill.name === 'beta').category, null)
assert.equal(result.value.skills.find(skill => skill.name === 'beta').enabled, true)

sessionResult = await waitingSession
assert.equal(sessionResult.ok, true)
assert.deepEqual(sessionResult.value.skills.map(skill => skill.name), ['beta'])

result = await first.callGlobal('read', {})
assert.equal(result.ok, true)
assert.deepEqual(result.value.skills.map(skill => skill.name), ['alpha', 'beta'])
assert.equal(result.value.skills.find(skill => skill.name === 'alpha').enabled, false)

const stateFile = join(
  home,
  'data',
  'dsh-local-view-686f02c5-827f-428a-b5cb-c3034800b053',
  'disabled-skills.json',
)
assert.deepEqual(JSON.parse(await readFile(stateFile, 'utf8')), { version: 1, disabled: ['alpha'] })
const pinStateFile = join(dirname(stateFile), 'pinned-skills.json')
const categoryStateFile = join(dirname(stateFile), 'skill-categories.json')

// Pin order is shared by both views and wakes both of their long-polls.
const pinRevision = result.value.revision
const waitingPinGlobal = first.callGlobal('read', { since: pinRevision })
const waitingPinSession = first.callSession({ sessionId: 'session-a', since: pinRevision })
let pinResult = await first.callGlobal('pin', { name: 'beta', pinned: true })
assert.equal(pinResult.ok, true)
assert.deepEqual(pinResult.value, { name: 'beta', pinned: true, pins: ['beta'] })
result = await waitingPinGlobal
assert.equal(result.ok, true)
assert.ok(result.value.revision > pinRevision)
assert.deepEqual(result.value.pins, ['beta'])
sessionResult = await waitingPinSession
assert.deepEqual(sessionResult.value.skills.map(skill => skill.name), ['beta'])
assert.deepEqual(sessionResult.value.pins, ['beta'])
assert.deepEqual(JSON.parse(await readFile(pinStateFile, 'utf8')), { version: 1, pinned: ['beta'] })

pinResult = await first.callGlobal('pin', { name: 'alpha', pinned: true })
assert.deepEqual(pinResult.value.pins, ['alpha', 'beta'])
pinResult = await first.callGlobal('pin', { name: 'alpha', pinned: false })
assert.deepEqual(pinResult.value.pins, ['beta'])
assert.deepEqual(JSON.parse(await readFile(pinStateFile, 'utf8')), { version: 1, pinned: ['beta'] })
assert.equal((await first.callGlobal('pin', { name: 'Bad Name', pinned: true })).error.code, 'available-skills/bad-request')
assert.equal((await first.callGlobal('pin', { name: 'alpha', pinned: 'yes' })).error.code, 'available-skills/bad-request')
assert.equal((await first.callGlobal('pin', { name: 'alpha', pinned: true }, GUEST)).error.code, 'available-skills/forbidden')

// Categories are shared by both views and wake both of their long-polls.
result = await first.callGlobal('read', {})
const categoryRevision = result.value.revision
const waitingCategoryGlobal = first.callGlobal('read', { since: categoryRevision })
const waitingCategorySession = first.callSession({ sessionId: 'session-a', since: categoryRevision })
let categoryResult = await first.callGlobal('category', { name: 'beta', category: 'video' })
assert.equal(categoryResult.ok, true)
assert.deepEqual(categoryResult.value, { name: 'beta', category: 'video' })
result = await waitingCategoryGlobal
assert.equal(result.ok, true)
assert.ok(result.value.revision > categoryRevision)
assert.equal(result.value.skills.find(skill => skill.name === 'beta').category, 'video')
assert.equal(result.value.skills.find(skill => skill.name === 'alpha').category, null)
sessionResult = await waitingCategorySession
assert.deepEqual(sessionResult.value.skills.map(skill => skill.name), ['beta'])
assert.equal(sessionResult.value.skills[0].category, 'video')
assert.deepEqual(JSON.parse(await readFile(categoryStateFile, 'utf8')), {
  version: 1,
  assignments: { beta: 'video' },
})
categoryResult = await first.callGlobal('category', { name: 'alpha', category: 'research' })
assert.deepEqual(categoryResult.value, { name: 'alpha', category: 'research' })
assert.deepEqual(JSON.parse(await readFile(categoryStateFile, 'utf8')).assignments, {
  alpha: 'research',
  beta: 'video',
})
categoryResult = await first.callGlobal('category', { name: 'alpha', category: null })
assert.deepEqual(categoryResult.value, { name: 'alpha', category: null })
result = await first.callGlobal('read', {})
assert.equal(result.value.skills.find(skill => skill.name === 'alpha').category, null)
assert.deepEqual(JSON.parse(await readFile(categoryStateFile, 'utf8')).assignments, { beta: 'video' })
assert.equal((await first.callGlobal('category', { name: 'Bad Name', category: 'video' })).error.code, 'available-skills/bad-request')
assert.equal((await first.callGlobal('category', { name: 'alpha', category: 'unknown' })).error.code, 'available-skills/bad-request')
assert.equal((await first.callGlobal('category', { name: 'alpha', category: '' })).error.code, 'available-skills/bad-request')
assert.equal((await first.callGlobal('category', { name: 'alpha', category: 'video' }, GUEST)).error.code, 'available-skills/forbidden')

assert.equal((await first.callGlobal('read', {}, GUEST)).error.code, 'available-skills/forbidden')
assert.equal((await first.callGlobal('set', { name: 'alpha', enabled: true }, GUEST)).error.code, 'available-skills/forbidden')
assert.equal((await first.callGlobal('set', { name: 'missing', enabled: false })).error.code, 'available-skills/not-found')
assert.equal((await first.callGlobal('set', { name: 'Bad Name', enabled: false })).error.code, 'available-skills/bad-request')
assert.equal((await first.callGlobal('unknown', {})).error.code, 'available-skills/not-found')
assert.equal((await first.callSession({ sessionId: '' })).error.code, 'session-skill-shelf/bad-request')
assert.equal((await first.callSession({ sessionId: 'session-a' }, GUEST)).error.code, 'session-skill-shelf/forbidden')

await first.dispose()
assert.equal(Object.hasOwn(skills, 'snapshot'), false)
assert.equal(Object.hasOwn(skills, 'get'), false)
assert.deepEqual((await skills.snapshot()).skills.map(skill => skill.name), ['alpha', 'beta'])
assert.equal((await skills.get('alpha')).name, 'alpha')

const second = createContext(skills)
result = await second.callGlobal('read', {})
assert.equal(result.value.skills.find(skill => skill.name === 'alpha').enabled, false)
assert.equal(result.value.skills.find(skill => skill.name === 'beta').category, 'video')
assert.deepEqual(result.value.pins, ['beta'])
assert.deepEqual((await skills.snapshot()).skills.map(skill => skill.name), ['beta'])

// A second copy joining the gate must not remove the filter when the first unloads.
const third = createContext(skills)
await second.dispose()
assert.deepEqual((await skills.snapshot()).skills.map(skill => skill.name), ['beta'])
result = await third.callGlobal('set', { name: 'alpha', enabled: true })
assert.equal(result.ok, true)
assert.deepEqual((await skills.snapshot()).skills.map(skill => skill.name), ['alpha', 'beta'])
sessionResult = await third.callSession({ sessionId: 'session-a' })
assert.deepEqual(sessionResult.value.skills.map(skill => skill.name), ['alpha', 'beta'])
assert.deepEqual(sessionResult.value.pins, ['beta'])
assert.equal(sessionResult.value.skills.find(skill => skill.name === 'beta').category, 'video')
assert.deepEqual(JSON.parse(await readFile(stateFile, 'utf8')), { version: 1, disabled: [] })
await third.dispose()
assert.equal(Object.hasOwn(skills, 'snapshot'), false)
assert(third.logs.every(line => !line.includes('failed')))

// A mutation through another mounted instance wakes this instance's readers.
const sharedSkills = new FakeSkills()
const alphaInstance = createContext(sharedSkills)
const betaInstance = createContext(sharedSkills)
let alphaResult = await alphaInstance.callGlobal('read', {})
const alphaRevision = alphaResult.value.revision
const waitingAlpha = alphaInstance.callGlobal('read', { since: alphaRevision })
const waitingAlphaSession = alphaInstance.callSession({ sessionId: 'session-a', since: alphaRevision })
let betaResult = await betaInstance.callGlobal('set', { name: 'alpha', enabled: false })
assert.equal(betaResult.ok, true)
alphaResult = await beforeDeadline(waitingAlpha, 'cross-instance switch invalidation')
assert.equal(alphaResult.ok, true)
assert.ok(alphaResult.value.revision > alphaRevision)
assert.equal(alphaResult.value.skills.find(skill => skill.name === 'alpha').enabled, false)
sessionResult = await beforeDeadline(waitingAlphaSession, 'cross-instance session invalidation')
assert.deepEqual(sessionResult.value.skills.map(skill => skill.name), ['beta'])

// A throwing observer must not turn an already-committed toggle into a failure.
let observerCalls = 0
const offThrowingObserver = bus.on('plugin-manager/changed', () => {
  observerCalls += 1
  throw new Error('observer failure')
})
betaResult = await betaInstance.callGlobal('set', { name: 'beta', enabled: false })
assert.equal(betaResult.ok, true)
assert.equal(observerCalls, 1)
offThrowingObserver()
assert.ok(betaInstance.logs.some(line => line.includes('plugin-manager/changed notification failed')))

// Aborting a pending long-poll returns the explicit aborted result.
alphaResult = await alphaInstance.callGlobal('read', {})
const abortController = new AbortController()
const abortedRead = alphaInstance.callGlobal(
  'read',
  { since: alphaResult.value.revision },
  OWNER,
  abortController.signal,
)
await Promise.resolve()
abortController.abort()
const abortResult = await abortedRead
assert.equal(abortResult.ok, false)
assert.equal(abortResult.error.code, 'available-skills/aborted')

// Concurrent toggles are serialized without losing either change.
const [enableAlpha, enableBeta] = await Promise.all([
  alphaInstance.callGlobal('set', { name: 'alpha', enabled: true }),
  betaInstance.callGlobal('set', { name: 'beta', enabled: true }),
])
assert.equal(enableAlpha.ok, true)
assert.equal(enableBeta.ok, true)
assert.deepEqual(JSON.parse(await readFile(stateFile, 'utf8')), { version: 1, disabled: [] })
alphaResult = await alphaInstance.callGlobal('read', {})
assert.deepEqual(alphaResult.value.skills.map(skill => skill.enabled), [true, true])
assert.deepEqual(alphaResult.value.pins, ['beta'])
assert.equal(alphaResult.value.skills.find(skill => skill.name === 'beta').category, 'video')

// Pin writes are serialized too, and invalidate readers of the shared catalog.
const pinWait = alphaInstance.callGlobal('read', { since: alphaResult.value.revision })
const [pinAlphaResult, unpinBetaResult] = await Promise.all([
  alphaInstance.callGlobal('pin', { name: 'alpha', pinned: true }),
  betaInstance.callGlobal('pin', { name: 'beta', pinned: false }),
])
assert.equal(pinAlphaResult.ok, true)
assert.equal(unpinBetaResult.ok, true)
assert.deepEqual(pinAlphaResult.value.pins, ['alpha', 'beta'])
assert.deepEqual(unpinBetaResult.value.pins, ['alpha'])
const pinAfter = await pinWait
assert.equal(pinAfter.ok, true)
assert.ok(pinAfter.value.revision > alphaResult.value.revision)
alphaResult = await alphaInstance.callGlobal('read', {})
assert.deepEqual(alphaResult.value.pins, ['alpha'])
assert.deepEqual(JSON.parse(await readFile(pinStateFile, 'utf8')), { version: 1, pinned: ['alpha'] })

// Category writes are serialized and shared by both mounted instances too.
const [categoryAlphaResult, categoryBetaResult] = await Promise.all([
  alphaInstance.callGlobal('category', { name: 'alpha', category: 'image' }),
  betaInstance.callGlobal('category', { name: 'beta', category: 'document' }),
])
assert.equal(categoryAlphaResult.ok, true)
assert.equal(categoryBetaResult.ok, true)
alphaResult = await alphaInstance.callGlobal('read', {})
assert.equal(alphaResult.value.skills.find(skill => skill.name === 'alpha').category, 'image')
assert.equal(alphaResult.value.skills.find(skill => skill.name === 'beta').category, 'document')
assert.deepEqual(JSON.parse(await readFile(categoryStateFile, 'utf8')), {
  version: 1,
  assignments: { alpha: 'image', beta: 'document' },
})

// Pin and category changes broadcast to readers owned by another mounted copy.
const crossPinWait = alphaInstance.callGlobal('read', { since: alphaResult.value.revision })
await betaInstance.callGlobal('pin', { name: 'beta', pinned: true })
const crossPin = await beforeDeadline(crossPinWait, 'cross-instance pin invalidation')
assert.equal(crossPin.ok, true)
assert.deepEqual(crossPin.value.pins, ['beta', 'alpha'])

alphaResult = await alphaInstance.callGlobal('read', {})
const crossCategoryWait = alphaInstance.callGlobal('read', { since: alphaResult.value.revision })
await betaInstance.callGlobal('category', { name: 'alpha', category: 'other' })
const crossCategory = await beforeDeadline(crossCategoryWait, 'cross-instance category invalidation')
assert.equal(crossCategory.ok, true)
assert.equal(crossCategory.value.skills.find(skill => skill.name === 'alpha').category, 'other')

await alphaInstance.dispose()
await betaInstance.dispose()
assert.equal(Object.hasOwn(sharedSkills, 'snapshot'), false)

await rm(home, { recursive: true, force: true })
console.log('host tests: gate, switches, pins, categories, invalidation, abort, concurrency and cleanup OK')
