import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'

import { __internals } from '../index.js'

const {
  classifyTouchedPath,
  copyAssetToRepo,
  discoverAssets,
  fileToolPathsFromCall,
  gitBlobSha,
  isValidBranchName,
  isValidGitHubRepoUrl,
  planAssetUpdates,
  resolveGitHubApiAuth,
  repoWebInfo,
  syncAssetsViaApi,
  syncAssetsToGit,
} = __internals

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'Asset Sync Test',
      GIT_AUTHOR_EMAIL: 'asset-sync-test@example.invalid',
      GIT_COMMITTER_NAME: 'Asset Sync Test',
    },
  })
}

function setupWorkspace() {
  const base = mkdtempSync(join(tmpdir(), 'dsh-github-asset-sync-test-'))
  const home = join(base, 'home')
  const dshHome = join(home, '.dsh')
  const cwd = join(base, 'work')
  mkdirSync(cwd, { recursive: true })
  mkdirSync(join(dshHome, 'skills'), { recursive: true })
  const env = { home, dshHome, profileDir: '' }

  write(join(cwd, '.dsh', 'skills', 'demo', 'SKILL.md'), '---\nname: demo\n---\nDemo skill\n')
  write(join(cwd, '.dsh', 'skills', 'demo', 'scripts', 'run.txt'), 'run\n')
  write(join(cwd, '.agents', 'skills', 'flat-skill.md'), '# Flat skill\n')
  write(join(dshHome, 'skills', 'global-skill', 'SKILL.md'), '# Global skill\n')
  write(join(cwd, 'my-plugin', 'package.json'), JSON.stringify({
    name: '@local/demo-plugin',
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }))
  write(join(cwd, 'my-plugin', 'index.js'), 'export function apply() {}\n')
  write(join(cwd, 'my-plugin', 'cordis.patch.yml'), '- insert: []\n')
  write(join(cwd, 'docs', 'random', 'SKILL.md'), '# Not an installed skill\n')
  return { base, home, dshHome, cwd, env }
}

test('classifies skill and plugin files and ignores skill-looking folders outside DSH roots', () => {
  const workspace = setupWorkspace()
  try {
    const { cwd, dshHome, env } = workspace
    assert.equal(
      classifyTouchedPath(join(cwd, '.dsh', 'skills', 'demo', 'scripts', 'run.txt'), cwd, env)?.remotePath,
      'skills/demo',
    )
    assert.equal(
      classifyTouchedPath(join(cwd, '.agents', 'skills', 'flat-skill.md'), cwd, env)?.remotePath,
      'skills/flat-skill.md',
    )
    assert.equal(
      classifyTouchedPath(join(dshHome, 'skills', 'global-skill', 'SKILL.md'), cwd, env)?.remotePath,
      'skills/global-skill',
    )
    assert.equal(
      classifyTouchedPath(join(cwd, 'my-plugin', 'index.js'), cwd, env)?.remotePath,
      'plugins/local-demo-plugin',
    )
    assert.equal(classifyTouchedPath(join(cwd, 'docs', 'random', 'SKILL.md'), cwd, env), null)
    assert.equal(classifyTouchedPath(join(cwd, 'my-plugin'), cwd, env)?.kind, 'plugin')
  } finally {
    rmSync(workspace.base, { recursive: true, force: true })
  }
})

test('extracts file targets from apply_patch and write/edit tool history', () => {
  const cwd = 'F:\\workspace'
  const patch = [
    '*** Begin Patch',
    '*** Add File: .dsh/skills/new-skill/SKILL.md',
    '+# New skill',
    '*** Update File: my-plugin/index.js',
    '*** Move to: my-plugin/main.js',
    '*** Delete File: old.txt',
    '*** End Patch',
  ].join('\n')
  const paths = fileToolPathsFromCall('apply_patch', JSON.stringify({ input: patch }), cwd)
  assert.deepEqual(paths, [
    join(cwd, '.dsh', 'skills', 'new-skill', 'SKILL.md'),
    join(cwd, 'my-plugin', 'index.js'),
    join(cwd, 'my-plugin', 'main.js'),
    join(cwd, 'old.txt'),
  ])
  assert.deepEqual(
    fileToolPathsFromCall('write', JSON.stringify({ file_path: 'my-plugin/README.md', content: 'x' }), cwd),
    [join(cwd, 'my-plugin', 'README.md')],
  )
  assert.deepEqual(fileToolPathsFromCall('read', JSON.stringify({ path: 'my-plugin/index.js' }), cwd), [])
})

test('discovers assets only from explicit session-touched paths', async () => {
  const workspace = setupWorkspace()
  try {
    const { cwd, env } = workspace
    write(join(cwd, '.dsh', 'skills', 'brand-new', 'SKILL.md'), '# New skill\n')
    write(join(cwd, 'fresh-plugin', 'package.json'), JSON.stringify({
      name: 'fresh-plugin',
      dsh: { bundle: { patch: './cordis.patch.yml' } },
    }))
    write(join(cwd, 'fresh-plugin', 'index.js'), 'export function apply() {}\n')

    assert.deepEqual(await discoverAssets(cwd, { env }), [])
    const found = await discoverAssets(cwd, {
      env,
      extraPaths: [
        join(cwd, '.dsh', 'skills', 'brand-new', 'SKILL.md'),
        join(cwd, 'fresh-plugin', 'index.js'),
      ],
    })
    const paths = found.map(asset => asset.remotePath).sort()
    assert.deepEqual(paths, ['plugins/fresh-plugin', 'skills/brand-new'])

    const explicit = await discoverAssets(cwd, {
      env,
      extraPaths: [join(cwd, 'my-plugin', 'index.js'), join(cwd, '.dsh', 'skills', 'brand-new', 'SKILL.md')],
    })
    assert.ok(explicit.some(asset => asset.remotePath === 'plugins/local-demo-plugin'))
    assert.ok(explicit.some(asset => asset.remotePath === 'skills/brand-new'))
    assert.ok(!explicit.some(asset => asset.remotePath === 'skills/demo'))
  } finally {
    rmSync(workspace.base, { recursive: true, force: true })
  }
})

test('copy skips secrets and dependency folders while copying the rest of an asset', async () => {
  const workspace = setupWorkspace()
  try {
    const { cwd, env, base } = workspace
    const plugin = join(cwd, 'my-plugin')
    write(join(plugin, 'keep.txt'), 'keep me\n')
    write(join(plugin, '.env'), 'GH_TOKEN=should-not-upload\n')
    write(join(plugin, 'id_rsa'), 'not a real key\n')
    write(join(plugin, 'leak.txt'), `token = ghp_${'a'.repeat(36)}\n`)
    write(join(plugin, 'node_modules', 'dependency', 'index.js'), 'ignored\n')
    write(join(plugin, '.env.example'), 'EXAMPLE=allowed\n')

    const asset = classifyTouchedPath(join(plugin, 'index.js'), cwd, env)
    assert.ok(asset)
    const stage = join(base, 'stage')
    mkdirSync(stage, { recursive: true })
    const copied = await copyAssetToRepo(asset, stage)
    assert.ok(copied.files >= 4)
    assert.ok(copied.skipped >= 3)
    const destination = join(stage, 'plugins', 'local-demo-plugin')
    assert.equal(existsSync(join(destination, 'index.js')), true)
    assert.equal(existsSync(join(destination, 'keep.txt')), true)
    assert.equal(existsSync(join(destination, '.env.example')), true)
    assert.equal(existsSync(join(destination, '.env')), false)
    assert.equal(existsSync(join(destination, 'id_rsa')), false)
    assert.equal(existsSync(join(destination, 'leak.txt')), false)
    assert.equal(existsSync(join(destination, 'node_modules')), false)
  } finally {
    rmSync(workspace.base, { recursive: true, force: true })
  }
})

test('pushes a commit, reports up-to-date, then pushes an optimized asset change', async () => {
  const workspace = setupWorkspace()
  const base = workspace.base
  try {
    const bare = join(base, 'remote.git')
    const seed = join(base, 'seed')
    mkdirSync(bare)
    git(['init', '--bare', '--initial-branch=main'], bare)
    mkdirSync(seed)
    git(['init', '--initial-branch=main'], seed)
    write(join(seed, 'README.md'), '# test target\n')
    git(['add', '.'], seed)
    git(['commit', '-m', 'Initial commit'], seed)
    git(['remote', 'add', 'origin', bare], seed)
    git(['push', 'origin', 'main'], seed)

    const asset = classifyTouchedPath(join(workspace.cwd, '.dsh', 'skills', 'demo', 'SKILL.md'), workspace.cwd, workspace.env)
    const options = {
      repoUrl: bare,
      branch: 'main',
      repoDir: join(base, 'staging'),
      sessionId: 'test-session',
      now: Date.UTC(2026, 11, 23, 15, 0, 0),
    }
    const first = await syncAssetsToGit([asset], options)
    assert.equal(first.kind, 'pushed')
    assert.ok(first.changedFiles >= 2)
    assert.equal(first.assetFilesChanged, 2)
    const tree = git(['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'], base)
    assert.match(tree, /skills\/demo\/SKILL\.md/)
    assert.match(tree, /skills\/demo\/scripts\/run\.txt/)
    assert.match(tree, /README\.md/)
    assert.match(tree, /skills\/demo\/UPDATE\.md/)
    assert.match(tree, /history\/skills\/demo\/v0001-20261223T150000Z\/index\.json|history\/skills\/demo\/index\.json/)
    assert.match(tree, /history\/skills\/demo\/v0001-20261223T150000Z\/files\/SKILL\.md/)

    const second = await syncAssetsToGit([asset], options)
    assert.equal(second.kind, 'up_to_date')
    assert.equal(second.changedFiles, 0)

    await new Promise(resolvePromise => setTimeout(resolvePromise, 40))
    write(join(workspace.cwd, '.dsh', 'skills', 'demo', 'SKILL.md'), '---\nname: demo\n---\nOptimized skill\n')
    const third = await syncAssetsToGit([asset], options)
    assert.equal(third.kind, 'pushed')
    assert.equal(third.assetFilesChanged, 1)
    assert.notEqual(third.commit, first.commit)
    const body = git(['--git-dir', bare, 'show', 'main:skills/demo/SKILL.md'], base)
    assert.match(body, /Optimized skill/)
    const treeAfterOptimize = git(['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'], base)
    assert.match(treeAfterOptimize, /history\/skills\/demo\/v0001-20261223T150000Z\/files\/SKILL\.md/)
    assert.match(treeAfterOptimize, /history\/skills\/demo\/v0002-20261223T150000Z\/files\/SKILL\.md/)
    assert.match(treeAfterOptimize, /history\/skills\/demo\/v0002-20261223T150000Z\/UPDATE\.md/)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

function makeFakeGitHub(initialTree, { failPatchOnce = false } = {}) {
  const trees = new Map([['t0', new Map(initialTree.map(entry => [entry.path, entry]))]])
  const commits = new Map([['c0', { tree: { sha: 't0' }, parents: [], message: 'Initial commit' }]])
  const blobContents = new Map()
  let ref = 'c0'
  let treeCounter = 0
  let commitCounter = 0
  let remainingPatchFailures = failPatchOnce ? 1 : 0
  const calls = []
  const respond = (status, data) => new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
  const fakeFetch = async (input, init = {}) => {
    const url = new URL(String(input))
    const method = init.method ?? 'GET'
    const path = url.pathname
    calls.push(`${method} ${path}`)
    let match
    if (method === 'GET' && (match = /^\/repos\/o\/r\/git\/ref\/heads\/(.+)$/.exec(path))) {
      return respond(200, { ref: `refs/heads/${match[1]}`, object: { sha: ref, type: 'commit' } })
    }
    if (method === 'GET' && (match = /^\/repos\/o\/r\/git\/commits\/([^/]+)$/.exec(path))) {
      const commit = commits.get(match[1])
      return commit ? respond(200, { sha: match[1], tree: commit.tree, parents: commit.parents.map(sha => ({ sha })) }) : respond(404, { message: 'No commit' })
    }
    if (method === 'GET' && (match = /^\/repos\/o\/r\/git\/trees\/([^/]+)$/.exec(path))) {
      const tree = trees.get(match[1])
      return tree ? respond(200, { sha: match[1], tree: [...tree.values()], truncated: false }) : respond(404, { message: 'No tree' })
    }
    if (method === 'GET' && (match = /^\/repos\/o\/r\/git\/blobs\/([^/]+)$/.exec(path))) {
      const content = blobContents.get(match[1])
      return content
        ? respond(200, { sha: match[1], size: content.length, encoding: 'base64', content: content.toString('base64') })
        : respond(404, { message: 'No blob' })
    }
    if (method === 'POST' && path === '/repos/o/r/git/blobs') {
      const body = JSON.parse(init.body)
      const content = Buffer.from(body.content, body.encoding === 'base64' ? 'base64' : 'utf8')
      const sha = gitBlobSha(content)
      blobContents.set(sha, content)
      return respond(201, { sha })
    }
    if (method === 'POST' && path === '/repos/o/r/git/trees') {
      const body = JSON.parse(init.body)
      const merged = new Map(trees.get(body.base_tree) ?? [])
      for (const entry of body.tree) {
        if (entry.sha === null) {
          merged.delete(entry.path)
          continue
        }
        const sha = entry.content !== undefined
          ? gitBlobSha(Buffer.from(entry.content, 'utf8'))
          : entry.sha
        if (entry.content !== undefined) {
          blobContents.set(sha, Buffer.from(entry.content, 'utf8'))
        }
        merged.set(entry.path, { path: entry.path, mode: entry.mode, type: entry.type, sha })
      }
      const id = `t${++treeCounter}`
      trees.set(id, merged)
      return respond(201, { sha: id, tree: [...merged.values()] })
    }
    if (method === 'POST' && path === '/repos/o/r/git/commits') {
      const body = JSON.parse(init.body)
      const id = `c${++commitCounter}`
      commits.set(id, { tree: { sha: body.tree }, parents: body.parents, message: body.message })
      return respond(201, { sha: id })
    }
    if (method === 'PATCH' && path.startsWith('/repos/o/r/git/refs/heads/')) {
      if (remainingPatchFailures > 0) {
        remainingPatchFailures--
        return respond(422, { message: 'Update is not a fast forward' })
      }
      const body = JSON.parse(init.body)
      const commit = commits.get(body.sha)
      if (!commit || !commit.parents.includes(ref)) {
        return respond(422, { message: 'Update is not a fast forward' })
      }
      ref = body.sha
      return respond(200, { ref: 'refs/heads/main', object: { sha: ref, type: 'commit' } })
    }
    return respond(404, { message: `Unhandled fake request: ${method} ${path}` })
  }
  return {
    calls,
    blobContents,
    commits,
    fakeFetch,
    blob: sha => blobContents.get(sha),
    getRef: () => ref,
    tree: () => trees.get(commits.get(ref).tree.sha),
  }
}

test('GitHub API upload sends only changed files, handles deletions, and retries a ref conflict', async () => {
  const workspace = setupWorkspace()
  const realFetch = globalThis.fetch
  try {
    const source = join(workspace.base, 'api-source')
    write(join(source, 'SKILL.md'), 'same content\n')
    write(join(source, 'changed.txt'), 'new content\n')
    write(join(source, 'new.txt'), 'brand new\n')
    write(join(source, '.env'), 'SECRET=not-uploaded\n')
    write(join(source, 'node_modules', 'ignored.js'), 'ignored\n')
    writeFileSync(join(source, 'logo.bin'), Buffer.from([0, 255, 1, 2, 3, 4]))
    const asset = {
      kind: 'skill',
      name: 'api-skill',
      source,
      flat: false,
      remotePath: 'skills/api-skill',
    }
    const initialTree = [
      { path: 'README.md', mode: '100644', type: 'blob', sha: gitBlobSha(Buffer.from('root\n')) },
      { path: 'skills/api-skill/SKILL.md', mode: '100644', type: 'blob', sha: gitBlobSha(Buffer.from('same content\n')) },
      { path: 'skills/api-skill/changed.txt', mode: '100644', type: 'blob', sha: gitBlobSha(Buffer.from('old content\n')) },
      { path: 'skills/api-skill/old.txt', mode: '100644', type: 'blob', sha: gitBlobSha(Buffer.from('obsolete\n')) },
      { path: 'skills/other/keep.txt', mode: '100644', type: 'blob', sha: gitBlobSha(Buffer.from('other asset\n')) },
    ]
    const github = makeFakeGitHub(initialTree, { failPatchOnce: true })
    globalThis.fetch = github.fakeFetch
    const options = {
      owner: 'o',
      repo: 'r',
      branch: 'main',
      token: 'test-token',
      sessionId: 'session-api',
      now: Date.UTC(2026, 11, 23, 15, 0, 0),
    }

    const result = await syncAssetsViaApi([asset], options)
    assert.equal(result.kind, 'pushed')
    assert.equal(result.transport, 'github-api')
    assert.equal(result.changedFiles, 11)
    assert.equal(result.assetFilesChanged, 4)
    assert.equal(result.skipped, 1)
    assert.deepEqual(result.assets, ['api-skill'])
    assert.deepEqual(result.versions.map(version => version.version), ['v0001-20261223T150000Z'])
    assert.equal(github.calls.filter(call => call.startsWith('PATCH')).length, 2)
    // Canonical and snapshot copies share one uploaded blob, reused again by the retry.
    assert.equal(github.calls.filter(call => call.endsWith('/git/blobs')).length, 1)
    const files = github.tree()
    assert.equal(files.get('skills/api-skill/SKILL.md').sha, gitBlobSha(Buffer.from('same content\n')))
    assert.equal(files.get('skills/api-skill/changed.txt').sha, gitBlobSha(Buffer.from('new content\n')))
    assert.equal(files.get('skills/api-skill/new.txt').sha, gitBlobSha(Buffer.from('brand new\n')))
    assert.equal(files.get('skills/api-skill/logo.bin').sha, gitBlobSha(Buffer.from([0, 255, 1, 2, 3, 4])))
    assert.ok(!files.has('skills/api-skill/old.txt'))
    assert.ok(!files.has('skills/api-skill/.env'))
    assert.ok(![...files.keys()].some(path => path.includes('node_modules')))
    assert.ok(files.has('skills/other/keep.txt'))
    assert.ok(files.has('skills/api-skill/UPDATE.md'))
    assert.ok(files.has('history/skills/api-skill/index.json'))
    const versionRoot = 'history/skills/api-skill/v0001-20261223T150000Z'
    assert.ok(files.has(`${versionRoot}/files/SKILL.md`))
    assert.ok(files.has(`${versionRoot}/files/changed.txt`))
    assert.ok(files.has(`${versionRoot}/files/logo.bin`))
    assert.ok(files.has(`${versionRoot}/UPDATE.md`))
    const updateDoc = github.blob(files.get('skills/api-skill/UPDATE.md').sha).toString('utf8')
    assert.match(updateDoc, /^# 更新说明：api-skill/m)
    assert.match(updateDoc, /v0001-20261223T150000Z/)
    assert.match(updateDoc, /新增（2）/)
    assert.match(updateDoc, /修改（1）/)
    assert.match(updateDoc, /删除（1）/)
    const historyIndex = JSON.parse(github.blob(files.get('history/skills/api-skill/index.json').sha).toString('utf8'))
    assert.equal(historyIndex.schemaVersion, 1)
    assert.equal(historyIndex.versions.length, 1)
    assert.equal(historyIndex.metadataPath, 'skills/api-skill/UPDATE.md')
    assert.deepEqual(historyIndex.versions[0].added.sort(), ['logo.bin', 'new.txt'])
    const commit = github.commits.get(github.getRef())
    assert.match(commit.message, /Session: session-api/)
    assert.match(commit.message, /Transport: github-api/)
    assert.match(commit.message, /Versions: api-skill=v0001-20261223T150000Z/)

    const beforeNoop = github.calls.length
    const again = await syncAssetsViaApi([asset], options)
    assert.equal(again.kind, 'up_to_date')
    assert.equal(again.commit, result.commit)
    assert.equal(again.changedFiles, 0)
    assert.deepEqual(again.assets, ['api-skill'])
    const noopCalls = github.calls.slice(beforeNoop)
    assert.equal(noopCalls.filter(call => call.startsWith('POST ') || call.startsWith('PATCH ')).length, 0)

    write(join(source, 'SKILL.md'), 'optimized content\n')
    const optimized = await syncAssetsViaApi([asset], {
      ...options,
      now: Date.UTC(2026, 11, 23, 15, 5, 0),
    })
    assert.equal(optimized.kind, 'pushed')
    assert.equal(optimized.assetFilesChanged, 1)
    assert.equal(optimized.changedFiles, 8)
    assert.deepEqual(optimized.versions.map(version => version.version), ['v0002-20261223T150500Z'])
    const filesAfterOptimize = github.tree()
    assert.ok(filesAfterOptimize.has('history/skills/api-skill/v0001-20261223T150000Z/files/SKILL.md'))
    assert.ok(filesAfterOptimize.has('history/skills/api-skill/v0002-20261223T150500Z/files/SKILL.md'))
    assert.equal(
      github.blob(filesAfterOptimize.get('history/skills/api-skill/v0001-20261223T150000Z/files/SKILL.md').sha).toString('utf8'),
      'same content\n',
    )
    assert.equal(
      github.blob(filesAfterOptimize.get('history/skills/api-skill/v0002-20261223T150500Z/files/SKILL.md').sha).toString('utf8'),
      'optimized content\n',
    )
    const secondIndex = JSON.parse(github.blob(filesAfterOptimize.get('history/skills/api-skill/index.json').sha).toString('utf8'))
    assert.equal(secondIndex.versions.length, 2)
    const secondUpdateDoc = github.blob(filesAfterOptimize.get('skills/api-skill/UPDATE.md').sha).toString('utf8')
    assert.match(secondUpdateDoc, /v0001-20261223T150000Z/)
    assert.match(secondUpdateDoc, /v0002-20261223T150500Z/)
  } finally {
    globalThis.fetch = realFetch
    rmSync(workspace.base, { recursive: true, force: true })
  }
})

test('GitHub API auth prefers an explicit environment token over running the CLI', async () => {
  const previousGh = process.env.GH_TOKEN
  const previousGithub = process.env.GITHUB_TOKEN
  process.env.GH_TOKEN = 'explicit-test-token'
  process.env.GITHUB_TOKEN = 'second-test-token'
  try {
    assert.deepEqual(await resolveGitHubApiAuth(), { token: 'explicit-test-token', source: 'env' })
  } finally {
    if (previousGh === undefined) delete process.env.GH_TOKEN
    else process.env.GH_TOKEN = previousGh
    if (previousGithub === undefined) delete process.env.GITHUB_TOKEN
    else process.env.GITHUB_TOKEN = previousGithub
  }
})

test('flat skills keep their own UPDATE doc and an existing UPDATE.md is never overwritten', async () => {
  const now = Date.UTC(2026, 11, 23, 16, 0, 0)
  const flat = {
    kind: 'skill',
    name: 'flat-skill',
    flat: true,
    present: true,
    ignored: false,
    remotePath: 'skills/flat-skill.md',
    files: new Map([['skills/flat-skill.md', Buffer.from('# Flat skill\n')]]),
  }
  const flatPlan = await planAssetUpdates([flat], new Map(), {
    sessionId: 'flat-session',
    transport: 'github-api',
    now,
    readHistory: async () => null,
  })
  const flatPaths = flatPlan.upserts.map(change => change.path)
  assert.ok(flatPaths.includes('skills/flat-skill.md'))
  assert.ok(flatPaths.includes('skills/flat-skill.UPDATE.md'))
  const flatVersionRoot = 'history/skills/flat-skill/v0001-20261223T160000Z'
  assert.ok(flatPaths.includes(`${flatVersionRoot}/files/flat-skill.md`))
  assert.ok(flatPaths.includes(`${flatVersionRoot}/UPDATE.md`))
  assert.ok(flatPaths.includes('history/skills/flat-skill/index.json'))
  const flatIndex = flatPlan.upserts.find(change => change.path === 'history/skills/flat-skill/index.json').content
  const flatDoc = flatPlan.upserts.find(change => change.path === 'skills/flat-skill.UPDATE.md').content.toString('utf8')
  assert.match(flatDoc, /\.\.\/history\/skills\/flat-skill\/v0001-20261223T160000Z\//)
  const flatRemote = new Map(flatPlan.upserts.map(change => [change.path, {
    path: change.path,
    type: 'blob',
    sha: gitBlobSha(change.content),
  }]))
  const flatAgain = await planAssetUpdates([flat], flatRemote, {
    sessionId: 'flat-session',
    transport: 'github-api',
    now,
    readHistory: async path => flatPlan.upserts.find(change => change.path === path)?.content ?? null,
  })
  assert.equal(flatAgain.upserts.length + flatAgain.deletions.length, 0)
  assert.ok(flatIndex.toString('utf8').includes('"versions"'))

  const collision = {
    kind: 'plugin',
    name: '@local/collision',
    flat: false,
    present: true,
    ignored: false,
    remotePath: 'plugins/local-collision',
    files: new Map([
      ['plugins/local-collision/UPDATE.md', Buffer.from('My own update notes\n')],
      ['plugins/local-collision/SKILL.md', Buffer.from('# Collision test\n')],
    ]),
  }
  const collisionPlan = await planAssetUpdates([collision], new Map(), {
    sessionId: 'collision-session',
    transport: 'github-api',
    now,
    readHistory: async () => null,
  })
  const collisionMap = new Map(collisionPlan.upserts.map(change => [change.path, change]))
  assert.equal(collisionMap.get('plugins/local-collision/UPDATE.md').content.toString('utf8'), 'My own update notes\n')
  assert.ok(collisionMap.has('plugins/local-collision/UPDATE.dsh.md'))
  assert.ok(collisionMap.has('history/plugins/local-collision/v0001-20261223T160000Z/files/UPDATE.md'))
})

test('validates GitHub repository links and formats commit links', () => {
  assert.equal(isValidGitHubRepoUrl('https://github.com/Hyyyyyy-0623/dsh-assets.git'), true)
  assert.equal(isValidGitHubRepoUrl('https://github.com/Hyyyyyy-0623/dsh-assets'), true)
  assert.equal(isValidGitHubRepoUrl('git@github.com:Hyyyyyy-0623/dsh-assets.git'), true)
  assert.equal(isValidGitHubRepoUrl('https://example.com/a/b.git'), false)
  assert.equal(isValidGitHubRepoUrl('https://github.com/a/b/tree/main'), false)
  assert.equal(isValidGitHubRepoUrl('https://token@github.com/a/b.git'), false)
  assert.equal(isValidBranchName('main'), true)
  assert.equal(isValidBranchName('../oops'), false)
  assert.equal(repoWebInfo('git@github.com:Hyyyyyy-0623/dsh-assets.git')?.url, 'https://github.com/Hyyyyyy-0623/dsh-assets')
  assert.equal(repoWebInfo('https://github.com/Hyyyyyy-0623/dsh-assets.git')?.label, 'Hyyyyyy-0623/dsh-assets')
})
