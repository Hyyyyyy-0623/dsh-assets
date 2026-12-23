import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const PACKAGE = '@local/dsh-session-skill-shelf'
const clientSource = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

let definition
vm.runInNewContext(clientSource, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
}, { filename: 'client.js' })
assert.equal(definition?.id, PACKAGE)
assert.equal(typeof definition.factory, 'function')

const ReactStub = {
  createElement() { throw new Error('unexpected render during shape check') },
  Fragment: Symbol('Fragment'),
  useCallback: fn => fn,
  useEffect() {},
  useId: () => ':test:',
  useMemo: fn => fn(),
  useRef: value => ({ current: value }),
  useState: value => [typeof value === 'function' ? value() : value, () => {}],
}
const exported = definition.factory(id => {
  if (id !== 'react') throw new Error(`unexpected module require: ${id}`)
  return ReactStub
})
assert.deepEqual([...exported.inject], ['slots', 'locale', 'connection', 'sidebarRight', 'sidebarRightTabs'])

const dictionaries = new Map()
const registrations = []
const rpcCalls = []
const openedTabs = []
let tabDefinition

const ctx = {
  effect(callback) {
    const cleanup = callback()
    assert.equal(typeof cleanup, 'function')
    return cleanup
  },
  locale: {
    bind() {
      return (key, params) => params === undefined ? key : `${key}:${JSON.stringify(params)}`
    },
    register(namespace, value) {
      dictionaries.set(namespace, value)
      return () => {}
    },
  },
  slots: {
    inject(name, callback) {
      assert.ok([
        'sidebar.right.pane.tab',
        'sidebar.right.pane.tab.title',
        'conversation.session.header.actions',
        'main',
        'sidebar.panellist',
      ].includes(name), name)
      return callback()
    },
    register(options, component) {
      assert.equal(typeof component, 'function')
      registrations.push({ options, component })
      return () => {}
    },
  },
  connection: {
    rpc: {
      async call(...args) {
        rpcCalls.push(args)
        return { ok: true, value: { skills: [], complete: true, revision: 0 } }
      },
    },
  },
  sidebarRightTabs: {
    register(value) {
      tabDefinition = value
      return () => {}
    },
  },
  sidebarRight: {
    openTab(kind) { openedTabs.push(kind) },
  },
}

exported.apply(ctx)

assert.deepEqual([...dictionaries.keys()].sort(), ['sessionSkillShelf', 'skillsHubGlobal'])
for (const value of dictionaries.values()) {
  assert.deepEqual(Object.keys(value.en).sort(), Object.keys(value.zh).sort())
  assert.ok(Object.keys(value.zh).length > 20)
}
assert.ok('toggle.on' in dictionaries.get('skillsHubGlobal').zh)
assert.ok('feedback.accepted' in dictionaries.get('sessionSkillShelf').zh)
for (const value of dictionaries.values()) {
  for (const id of ['video', 'image', 'document', 'development', 'research', 'other']) {
    assert.ok(`category.${id}` in value.zh)
    assert.ok(`category.${id}` in value.en)
  }
}

assert.equal(tabDefinition.kind, 'session-skill-shelf')
assert.equal(tabDefinition.id, PACKAGE)
assert.equal(tabDefinition.title(), 'tab.title')
assert.equal(tabDefinition.guide.length, 1)
assert.equal(typeof tabDefinition.guide[0].icon, 'function')

const byName = name => registrations.find(entry => entry.options.name === name)
assert.equal(registrations.length, 5)
assert.ok(byName('sidebar.right.pane.tab'))
assert.ok(byName('sidebar.right.pane.tab.title'))
assert.ok(byName('conversation.session.header.actions'))

const globalMain = byName('main').options
const globalSidebar = byName('sidebar.panellist').options
assert.equal(globalMain.key, 'skills-hub-global')
assert.equal(globalSidebar.id, 'skills-hub-global')
assert.equal(globalMain.locale, 'skillsHubGlobal')
assert.equal(globalSidebar.locale, 'skillsHubGlobal')
assert.equal(globalSidebar.order, 30)
assert.equal(globalSidebar.label(), 'panel.label')
const globalInjected = globalMain.inject()
assert.equal(typeof globalInjected.readCatalog, 'function')
assert.equal(typeof globalInjected.setEnabled, 'function')
assert.equal(typeof globalInjected.setPin, 'function')
assert.equal(typeof globalInjected.setCategory, 'function')
await globalInjected.readCatalog({ since: 2 }, 'read-signal')
await globalInjected.setEnabled({ name: 'alpha', enabled: false }, 'set-signal')
await globalInjected.setPin({ name: 'alpha', pinned: true }, 'pin-signal')
await globalInjected.setCategory({ name: 'alpha', category: 'video' }, 'category-signal')
assert.deepEqual(rpcCalls.slice(0, 4).map(call => [call[0], call[1], call[3]]), [
  ['/dsh-skill-hub-global', 'read', 'read-signal'],
  ['/dsh-skill-hub-global', 'set', 'set-signal'],
  ['/dsh-skill-hub-global', 'pin', 'pin-signal'],
  ['/dsh-skill-hub-global', 'category', 'category-signal'],
])
assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls[0][2])), { since: 2 })
assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls[1][2])), { name: 'alpha', enabled: false })
assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls[2][2])), { name: 'alpha', pinned: true })
assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls[3][2])), { name: 'alpha', category: 'video' })

const sessionBody = byName('sidebar.right.pane.tab').options
assert.equal(sessionBody.key, PACKAGE)
const sessionInjected = sessionBody.inject('session-123')
assert.equal(typeof sessionInjected.setPin, 'function')
assert.equal(typeof sessionInjected.setCategory, 'function')
await sessionInjected.readCatalog({ since: 4 }, 'session-signal')
assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls.at(-1).slice(0, 3))), [
  '/dsh-session-skill-shelf', 'list', { sessionId: 'session-123', since: 4 },
])
assert.equal(rpcCalls.at(-1)[3], 'session-signal')
await sessionInjected.setPin({ name: 'alpha', pinned: false }, 'session-pin-signal')
assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls.at(-1).slice(0, 3))), [
  '/dsh-skill-hub-global', 'pin', { name: 'alpha', pinned: false },
])
assert.equal(rpcCalls.at(-1)[3], 'session-pin-signal')
await sessionInjected.setCategory({ name: 'alpha', category: null }, 'session-category-signal')
assert.deepEqual(JSON.parse(JSON.stringify(rpcCalls.at(-1).slice(0, 3))), [
  '/dsh-skill-hub-global', 'category', { name: 'alpha', category: null },
])
assert.equal(rpcCalls.at(-1)[3], 'session-category-signal')

const header = byName('conversation.session.header.actions').options
assert.equal(header.id, 'session-skill-shelf')
assert.equal(header.locale, 'sessionSkillShelf')
header.inject().openShelf()
assert.deepEqual(openedTabs, ['session-skill-shelf'])

// The global page must use its own stylesheet, not the session shelf sheet.
assert.match(
  clientSource,
  /'data-available-skills-styles': 'true' \}, GLOBAL_CSS\)/,
)

console.log('client shape tests: two locales, five slots, catalog RPCs, category filter, session picker and header entry OK')
