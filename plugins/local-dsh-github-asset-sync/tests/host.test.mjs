import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
  isValidBranchName,
  isValidGitHubRepoUrl,
  repoWebInfo,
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
    }
    const first = await syncAssetsToGit([asset], options)
    assert.equal(first.kind, 'pushed')
    assert.ok(first.changedFiles >= 2)
    const tree = git(['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'], base)
    assert.match(tree, /skills\/demo\/SKILL\.md/)
    assert.match(tree, /skills\/demo\/scripts\/run\.txt/)
    assert.match(tree, /README\.md/)

    const second = await syncAssetsToGit([asset], options)
    assert.equal(second.kind, 'up_to_date')
    assert.equal(second.changedFiles, 0)

    await new Promise(resolvePromise => setTimeout(resolvePromise, 40))
    write(join(workspace.cwd, '.dsh', 'skills', 'demo', 'SKILL.md'), '---\nname: demo\n---\nOptimized skill\n')
    const third = await syncAssetsToGit([asset], options)
    assert.equal(third.kind, 'pushed')
    assert.equal(third.changedFiles, 1)
    assert.notEqual(third.commit, first.commit)
    const body = git(['--git-dir', bare, 'show', 'main:skills/demo/SKILL.md'], base)
    assert.match(body, /Optimized skill/)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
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
