window.__ModuleLoader__.load({
  id: '@local/dsh-github-asset-sync',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useId, useRef, useState } = React

    const NS = 'githubAssetSync'
    const CHANNEL = '/dsh-github-asset-sync'
    const RETRY_MS = 1500

    const ZH = {
      'sync.label': 'GitHub 资产同步',
      'sync.aria': 'GitHub 资产自动同步',
      'status.loading': '正在连接…',
      'status.offline': '连接中断，正在重试…',
      'status.off': '已关闭',
      'status.finishing': '已关闭 · 正在完成当前上传…',
      'status.idle': '已开启 · 等待新资产',
      'status.syncing': '正在同步…',
      'status.success': '已上传 {count} {unit}',
      'status.upToDate': '已是最新',
      'status.error': '同步失败',
      'switch.enable': '开启本会话的自动同步',
      'switch.disable': '关闭本会话的自动同步',
      'switch.title.on': '已开启：本会话每轮结束后自动上传新增或修改的 skill 与本地插件',
      'switch.title.off': '已关闭：打开后才会自动上传本会话的 skill 与本地插件',
      'action.sync': '立即同步',
      'action.syncing': '同步中…',
      'link.commit': '提交 {sha}',
      'link.commitAria': '在 GitHub 查看提交 {sha}',
      'hint.repo': '目标仓库：{repo} · 分支 {branch}',
      'hint.error': '错误详情：{message}',
      'hint.assets': '本次资产：{assets}',
      'hint.skipped': '已跳过 {count} 个敏感、符号链接或超限文件',
      'hint.skippedShort': '跳过 {count} 个文件',
      'hint.files': '本次变更 {count} {unit}',
      'hint.off': '关闭后不再自动上传；已推送的内容不会移除。',
      'hint.on': '开启后会立即检查本会话的资产，并在每轮结束时自动上传新增或修改的 skill 与本地插件。',
      'error.action': '操作失败，请重试。',
      'unit.assetOne': '个资产',
      'unit.assetMany': '个资产',
      'unit.fileOne': '个文件',
      'unit.fileMany': '个文件',
      'details.open': '详情',
      'details.openAria': '打开 GitHub 资产同步详情',
      'details.title': 'GitHub 资产同步详情',
      'details.close': '关闭详情',
      'details.repo': '目标仓库',
      'details.scope': '生效范围',
      'details.scopeValue': '仅当前会话 · 新会话默认关闭',
      'details.state': '当前状态',
      'details.transport': '上传通道',
      'details.commit': '最近上传',
      'details.assets': '本次资产',
      'details.files': '变更文件',
      'details.skipped': '已跳过文件',
      'details.error': '错误详情',
      'details.none': '暂无',
      'details.filesValue': '{count} {unit}',
      'transport.api': 'GitHub API · 仅变更文件',
      'transport.git': 'Git · 本地暂存克隆回退',
      'transport.none': '暂无',
    }

    const EN = {
      'sync.label': 'GitHub asset sync',
      'sync.aria': 'GitHub asset auto-sync',
      'status.loading': 'Connecting…',
      'status.offline': 'Connection interrupted — retrying…',
      'status.off': 'Off',
      'status.finishing': 'Off · finishing the current upload…',
      'status.idle': 'On · waiting for assets',
      'status.syncing': 'Syncing…',
      'status.success': 'Uploaded {count} {unit}',
      'status.upToDate': 'Already up to date',
      'status.error': 'Sync failed',
      'switch.enable': 'Turn on auto-sync for this session',
      'switch.disable': 'Turn off auto-sync for this session',
      'switch.title.on': 'On: after each completed turn, new or changed skills and local plugins from this session are uploaded',
      'switch.title.off': 'Off: turn on to upload skills and local plugins from this session',
      'action.sync': 'Sync now',
      'action.syncing': 'Syncing…',
      'link.commit': 'Commit {sha}',
      'link.commitAria': 'Open commit {sha} on GitHub',
      'hint.repo': 'Destination: {repo} · branch {branch}',
      'hint.error': 'Error details: {message}',
      'hint.assets': 'Assets: {assets}',
      'hint.skipped': '{count} {unit} skipped as sensitive, symlinked, or oversized',
      'hint.skippedShort': '{count} {unit} skipped',
      'hint.files': '{count} {unit} changed',
      'hint.off': 'Off: later uploads stop. Content already pushed is not removed.',
      'hint.on': 'On: this session is checked now, then new or changed skills and local plugins are uploaded after each completed turn.',
      'error.action': 'Could not complete that action. Try again.',
      'unit.assetOne': 'asset',
      'unit.assetMany': 'assets',
      'unit.fileOne': 'file',
      'unit.fileMany': 'files',
      'details.open': 'Details',
      'details.openAria': 'Open GitHub asset sync details',
      'details.title': 'GitHub asset sync details',
      'details.close': 'Close details',
      'details.repo': 'Destination',
      'details.scope': 'Scope',
      'details.scopeValue': 'This session only · new sessions start off',
      'details.state': 'Current status',
      'details.transport': 'Upload path',
      'details.commit': 'Last upload',
      'details.assets': 'Assets',
      'details.files': 'Changed files',
      'details.skipped': 'Skipped files',
      'details.error': 'Error details',
      'details.none': 'None',
      'details.filesValue': '{count} {unit}',
      'transport.api': 'GitHub API · changed files only',
      'transport.git': 'Git · staging-clone fallback',
      'transport.none': 'None',
    }

    const CSS = `
.gas-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px 14px;
  flex-wrap: wrap;
  width: 100%;
  min-width: 0;
  padding: 3px 12px 2px;
  color: var(--dsw-alias-label-secondary);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.45;
}
.gas-bar *, .gas-bar *::before, .gas-bar *::after { box-sizing: border-box; }
.gas-cluster {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.gas-cluster-start { flex: 1 1 290px; }
.gas-cluster-end { flex: 0 1 auto; justify-content: flex-end; }
.gas-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: none;
  color: var(--dsw-alias-label-secondary);
}
.gas-title {
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  white-space: nowrap;
}
.gas-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  width: 28px;
  height: 16px;
  margin: 0 1px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: inherit;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.gas-switch::before { content: ''; position: absolute; inset: -5px -6px; }
.gas-switch[aria-checked='true'] {
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
}
.gas-switch[aria-disabled='true'] { cursor: default; opacity: 0.55; }
.gas-switch:focus-visible, .gas-action:focus-visible, .gas-commit:focus-visible,
.gas-info:focus-visible, .gas-close:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.gas-thumb {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--dsw-alias-label-secondary);
  pointer-events: none;
  transition: transform 140ms ease, background-color 140ms ease;
}
.gas-switch[aria-checked='true'] .gas-thumb {
  transform: translateX(12px);
  background: var(--dsw-alias-bg-base);
}
.gas-status-wrap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.gas-status {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gas-status.gas-danger { color: var(--dsw-alias-state-error-primary); }
.gas-spinner {
  display: inline-block;
  flex: none;
  width: 11px;
  height: 11px;
  border: 1.5px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: gas-spin 800ms linear infinite;
}
@keyframes gas-spin { to { transform: rotate(360deg); } }
.gas-skipped { white-space: nowrap; }
.gas-action, .gas-commit, .gas-info {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  margin: 0;
  min-height: 24px;
  padding: 1px 8px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  line-height: 1.45;
  text-decoration: none;
  cursor: pointer;
}
.gas-action, .gas-info { border-color: var(--dsw-alias-border-l1); }
.gas-action { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2); }
.gas-action:hover:not([aria-disabled='true']), .gas-info:hover:not([aria-disabled='true']),
.gas-commit:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-2);
}
.gas-action[aria-disabled='true'], .gas-info[aria-disabled='true'] { cursor: default; opacity: 0.55; }
.gas-commit {
  min-height: 24px;
  font-variant-numeric: tabular-nums;
  text-decoration: underline;
  text-decoration-color: var(--dsw-alias-border-l2);
  text-underline-offset: 2px;
}
.gas-commit:hover { text-decoration-color: currentColor; }
.gas-popover-layer {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.gas-backdrop {
  position: absolute;
  inset: 0;
  background: var(--dsw-alias-bg-base);
  opacity: 0.56;
}
.gas-popover, .gas-popover * { box-sizing: border-box; }
.gas-popover {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(380px, 100%);
  max-height: min(76vh, 460px);
  overflow: auto;
  padding: 14px 16px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.55;
}
.gas-popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.gas-popover-head strong { font-size: 14px; font-weight: 600; }
.gas-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 19px;
  line-height: 1;
  cursor: pointer;
}
.gas-close:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.gas-facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 4px 12px;
  margin: 0;
}
.gas-facts dt { color: var(--dsw-alias-label-secondary); }
.gas-facts dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.gas-facts a { color: var(--dsw-alias-brand-primary); text-decoration: underline; text-underline-offset: 2px; }
.gas-popover-error {
  padding: 7px 9px;
  border-radius: 7px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-state-error-primary);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.gas-popover-hint { margin: 0; color: var(--dsw-alias-label-secondary); }
.gas-popover-actions { display: flex; justify-content: flex-end; gap: 8px; }
.gas-popover-actions .gas-action { min-height: 28px; padding: 3px 12px; }
.gas-action-error { color: var(--dsw-alias-state-error-primary); }
@media (pointer: coarse) {
  .gas-action, .gas-commit, .gas-info { min-height: 32px; padding-left: 10px; padding-right: 10px; }
  .gas-switch::before { inset: -9px -8px; }
}
@media (prefers-reduced-motion: reduce) {
  .gas-spinner { animation: none; }
  .gas-switch, .gas-thumb { transition: none; }
}
@media (max-width: 560px) {
  .gas-bar { padding-left: 8px; padding-right: 8px; gap: 4px 8px; }
  .gas-cluster-start { flex: 1 1 100%; flex-wrap: wrap; gap: 3px 6px; }
  .gas-cluster-end { display: none; }
  .gas-status-wrap { flex: 1 1 100%; }
  .gas-mark { display: none; }
  .gas-info { min-height: 22px; padding: 0 7px; }
}
`

    function UploadMark() {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 16,
        height: 16,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M4.4 12.3h7.2a2.55 2.55 0 0 0 .42-5.06A3.72 3.72 0 0 0 4.96 6.2a3.08 3.08 0 0 0-.56 6.1Z',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M8 11.5V7.2M6.1 8.85 8 6.95l1.9 1.9',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    function pause(ms, signal) {
      return new Promise(resolvePromise => {
        if (signal.aborted) {
          resolvePromise()
          return
        }
        const finish = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          resolvePromise()
        }
        const timer = setTimeout(finish, ms)
        signal.addEventListener('abort', finish, { once: true })
      })
    }

    function cleanText(value) {
      return typeof value === 'string' ? value : ''
    }

    function AssetSyncBar({ sessionId, t, callRpc, useDocumentPortal }) {
      const [data, setData] = useState(null)
      const [offline, setOffline] = useState(false)
      const [pending, setPending] = useState(false)
      const [syncingNow, setSyncingNow] = useState(false)
      const [actionError, setActionError] = useState('')
      const [detailsOpen, setDetailsOpen] = useState(false)
      const revisionRef = useRef(undefined)
      const dataRef = useRef(null)
      const callRpcRef = useRef(callRpc)
      const tRef = useRef(t)
      const titleId = useId()
      const statusId = useId()
      const detailsId = useId()
      const detailsTitleId = useId()
      const detailsButtonRef = useRef(null)
      const closeButtonRef = useRef(null)
      const popoverRef = useRef(null)
      const wasDetailsOpen = useRef(false)
      const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null
      dataRef.current = data
      callRpcRef.current = callRpc
      tRef.current = t

      useEffect(() => {
        const controller = new AbortController()
        const signal = controller.signal
        let cancelled = false
        revisionRef.current = undefined
        setData(null)
        setOffline(false)
        setActionError('')
        setDetailsOpen(false)

        const load = async () => {
          while (!cancelled && !signal.aborted) {
            try {
              const request = revisionRef.current === undefined ? {} : { since: revisionRef.current }
              const result = await callRpcRef.current('watch', { sessionId, ...request }, signal)
              if (cancelled || signal.aborted) return
              if (result !== null && result !== undefined && result.ok === true
                && result.value !== null && typeof result.value === 'object'
                && Number.isSafeInteger(result.value.revision) && result.value.revision >= 0) {
                revisionRef.current = result.value.revision
                setData(result.value)
                setOffline(false)
                continue
              }
              const detail = result && result.ok === false && result.error
                && typeof result.error.message === 'string'
                ? result.error.message
                : 'asset sync state unavailable'
              throw new Error(detail)
            } catch (error) {
              if (cancelled || signal.aborted) return
              setOffline(true)
              await pause(RETRY_MS, signal)
            }
          }
        }
        void load()
        return () => {
          cancelled = true
          controller.abort()
        }
      }, [sessionId])

      useEffect(() => {
        if (detailsOpen) {
          wasDetailsOpen.current = true
          closeButtonRef.current?.focus()
        } else if (wasDetailsOpen.current) {
          wasDetailsOpen.current = false
          detailsButtonRef.current?.focus()
        }
      }, [detailsOpen])

      useEffect(() => {
        if (!detailsOpen) return undefined
        const handleKey = event => {
          if (event.key === 'Escape') setDetailsOpen(false)
        }
        document.addEventListener('keydown', handleKey)
        return () => document.removeEventListener('keydown', handleKey)
      }, [detailsOpen])

      const acceptResponse = result => {
        if (result !== null && result !== undefined && result.ok === true
          && result.value !== null && typeof result.value === 'object'
          && Number.isSafeInteger(result.value.revision) && result.value.revision >= 0) {
          revisionRef.current = result.value.revision
          setData(result.value)
          setOffline(false)
          return true
        }
        const detail = result && result.ok === false && result.error
          && typeof result.error.message === 'string'
          ? result.error.message
          : tRef.current('error.action')
        setActionError(detail || tRef.current('error.action'))
        return false
      }

      const runAction = async (endpoint, payload, setBusy) => {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 20000)
        setBusy(true)
        setActionError('')
        try {
          const result = await callRpcRef.current(endpoint, { sessionId, ...payload }, controller.signal)
          acceptResponse(result)
        } catch (error) {
          setActionError(tRef.current('error.action'))
        } finally {
          clearTimeout(timer)
          setBusy(false)
        }
      }

      const onToggle = () => {
        const current = dataRef.current
        if (pending || current === null) return
        void runAction('setEnabled', { enabled: current.enabled !== true }, setPending)
      }

      const onSyncNow = () => {
        const current = dataRef.current
        if (syncingNow || current === null || current.enabled !== true
          || current.status === 'syncing' || offline) return
        void runAction('syncNow', {}, setSyncingNow)
      }

      const enabled = data?.enabled === true
      const status = data?.status ?? 'idle'
      const loading = data === null
      const finishing = data !== null && !enabled && status === 'syncing'
      const isError = data !== null && status === 'error'
      const working = enabled && (status === 'syncing' || syncingNow)
      const showSpinner = offline || loading || working || finishing
      const fileUnitFor = count => count === 1 ? t('unit.fileOne') : t('unit.fileMany')
      const assetUnitFor = count => count === 1 ? t('unit.assetOne') : t('unit.assetMany')
      const assets = Array.isArray(data?.lastAssets) ? data.lastAssets.filter(name => typeof name === 'string') : []
      const changedFiles = Number.isFinite(data?.changedFiles) && data.changedFiles > 0 ? data.changedFiles : 0
      const skipped = Number.isFinite(data?.skipped) && data.skipped > 0 ? data.skipped : 0
      const assetCount = assets.length > 0 ? assets.length : changedFiles
      let statusLine
      if (offline) statusLine = t('status.offline')
      else if (loading) statusLine = t('status.loading')
      else if (finishing) statusLine = t('status.finishing')
      else if (!enabled) statusLine = t('status.off')
      else if (status === 'syncing') statusLine = t('status.syncing')
      else if (status === 'success') statusLine = t('status.success', { count: assetCount, unit: assetUnitFor(assetCount) })
      else if (status === 'up_to_date') statusLine = t('status.upToDate')
      else if (status === 'error') statusLine = t('status.error')
      else statusLine = t('status.idle')
      const displayedStatus = actionError || statusLine
      const shortCommit = data?.lastCommit ? String(data.lastCommit).slice(0, 7) : ''
      const commitUrl = cleanText(data?.lastCommitUrl)
      const repoLabel = cleanText(data?.repo?.label)
      const repoUrl = cleanText(data?.repo?.url)
      const repoBranch = cleanText(data?.repo?.branch)
      const inlineActionDisabled = working || offline || status === 'syncing' || syncingNow
      const inlineActionLabel = (enabled && status === 'syncing') || syncingNow ? t('action.syncing') : t('action.sync')
      const transportLabel = data?.lastTransport === 'github-api'
        ? t('transport.api')
        : data?.lastTransport === 'git'
          ? t('transport.git')
          : t('transport.none')

      const tip = []
      if (repoLabel) tip.push(t('hint.repo', { repo: repoLabel, branch: repoBranch }))
      if (data !== null) tip.push(enabled ? t('hint.on') : t('hint.off'))
      if (assets.length > 0) tip.push(t('hint.assets', { assets: assets.join(', ') }))
      if (changedFiles > 0) tip.push(t('hint.files', { count: changedFiles, unit: fileUnitFor(changedFiles) }))
      if (skipped > 0) tip.push(t('hint.skipped', { count: skipped, unit: fileUnitFor(skipped) }))
      if (data?.lastError) tip.push(t('hint.error', { message: cleanText(data.lastError) }))
      const tooltip = tip.length > 0 ? tip.join('\n') : t('sync.aria')

      const renderSyncButton = () => h('button', {
        type: 'button',
        className: 'gas-action gas-inline-action',
        'aria-disabled': inlineActionDisabled ? 'true' : 'false',
        'aria-busy': syncingNow || (enabled && status === 'syncing') ? 'true' : 'false',
        onClick: onSyncNow,
      }, inlineActionLabel)

      const fact = (key, label, value) => h(React.Fragment, { key },
        h('dt', null, label),
        h('dd', null, value))

      let repoValue = t('details.none')
      if (repoLabel) {
        const text = repoBranch ? `${repoLabel} · ${repoBranch}` : repoLabel
        repoValue = repoUrl
          ? h('a', { href: repoUrl, target: '_blank', rel: 'noreferrer' }, text)
          : text
      }
      const commitFact = shortCommit && commitUrl
        ? h('a', {
          href: commitUrl,
          target: '_blank',
          rel: 'noreferrer',
          title: t('link.commitAria', { sha: shortCommit }),
        }, t('link.commit', { sha: shortCommit }))
        : (shortCommit || t('details.none'))

      const facts = [
        fact('repo', t('details.repo'), repoValue),
        fact('scope', t('details.scope'), t('details.scopeValue')),
        fact('state', t('details.state'), statusLine),
        fact('transport', t('details.transport'), transportLabel),
        fact('commit', t('details.commit'), commitFact),
        fact('assets', t('details.assets'), assets.length > 0 ? assets.join(', ') : t('details.none')),
        fact('files', t('details.files'), changedFiles > 0
          ? t('details.filesValue', { count: changedFiles, unit: fileUnitFor(changedFiles) })
          : t('details.none')),
        fact('skipped', t('details.skipped'), skipped > 0
          ? t('details.filesValue', { count: skipped, unit: fileUnitFor(skipped) })
          : t('details.none')),
      ]

      const handlePopoverKeyDown = event => {
        if (event.key !== 'Tab') return
        const root = popoverRef.current
        if (!root) return
        const focusable = Array.from(root.querySelectorAll('button, a[href]')).filter(element =>
          element.getAttribute('aria-disabled') !== 'true' && !element.hasAttribute('disabled'))
        if (focusable.length === 0) {
          event.preventDefault()
          return
        }
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }

      const details = detailsOpen ? h('div', { className: 'gas-popover-layer' },
        h('div', { className: 'gas-backdrop', onClick: () => setDetailsOpen(false) }),
        h('div', {
          ref: popoverRef,
          id: detailsId,
          className: 'gas-popover',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': detailsTitleId,
          onKeyDown: handlePopoverKeyDown,
        },
        h('div', { className: 'gas-popover-head' },
          h('strong', { id: detailsTitleId }, t('details.title')),
          h('button', {
            type: 'button',
            ref: closeButtonRef,
            className: 'gas-close',
            'aria-label': t('details.close'),
            onClick: () => setDetailsOpen(false),
          }, '×')),
        data?.lastError
          ? h('div', { className: 'gas-popover-error', role: 'alert' },
            t('hint.error', { message: cleanText(data.lastError) }))
          : null,
        h('dl', { className: 'gas-facts' }, facts),
        h('p', { className: 'gas-popover-hint' }, enabled ? t('hint.on') : t('hint.off')),
        enabled
          ? h('div', { className: 'gas-popover-actions' },
            h('button', {
              type: 'button',
              className: 'gas-action',
              'aria-disabled': inlineActionDisabled ? 'true' : 'false',
              'aria-busy': syncingNow || (enabled && status === 'syncing') ? 'true' : 'false',
              onClick: onSyncNow,
            }, inlineActionLabel))
          : null)) : null

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'gas-bar', title: tooltip },
          h('span', { className: 'gas-cluster gas-cluster-start' },
            h('span', { className: 'gas-mark' }, h(UploadMark)),
            h('span', { id: titleId, className: 'gas-title' }, t('sync.label')),
            h('button', {
              type: 'button',
              role: 'switch',
              className: 'gas-switch',
              'aria-checked': enabled,
              'aria-labelledby': titleId,
              'aria-describedby': statusId,
              title: t(enabled ? 'switch.title.on' : 'switch.title.off'),
              'aria-disabled': pending || data === null ? 'true' : 'false',
              'aria-busy': pending ? 'true' : 'false',
              onClick: onToggle,
            }, h('span', { className: 'gas-thumb', 'aria-hidden': 'true' })),
            h('span', { className: 'gas-status-wrap' },
              showSpinner ? h('span', { className: 'gas-spinner', 'aria-hidden': 'true' }) : null,
              h('span', {
                id: statusId,
                className: `gas-status${isError || actionError ? ' gas-danger' : ''}`,
                role: actionError ? 'alert' : 'status',
                'aria-live': actionError ? 'assertive' : 'polite',
              }, displayedStatus),
              skipped > 0
                ? h('span', { className: 'gas-skipped' }, `· ${t('hint.skippedShort', { count: skipped, unit: fileUnitFor(skipped) })}`)
                : null),
            h('button', {
              type: 'button',
              ref: detailsButtonRef,
              className: 'gas-info',
              'aria-expanded': detailsOpen,
              'aria-controls': detailsOpen ? detailsId : undefined,
              'aria-label': t('details.openAria'),
              title: t('details.openAria'),
              onClick: () => setDetailsOpen(open => !open),
            }, t('details.open'))),
          h('span', { className: 'gas-cluster gas-cluster-end' },
            enabled && shortCommit && commitUrl
              ? h('a', {
                className: 'gas-commit',
                href: commitUrl,
                target: '_blank',
                rel: 'noreferrer',
                title: t('link.commitAria', { sha: shortCommit }),
              }, t('link.commit', { sha: shortCommit }))
              : null,
            enabled ? renderSyncButton() : null)),
        details ? (Portal ? h(Portal, null, details) : details) : null)
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        ctx.effect(
          () => ctx.locale.register(NS, { zh: ZH, en: EN }),
          'github-asset-sync: dictionaries',
        )

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'github-asset-sync',
          order: 10,
          locale: NS,
          inject: () => ({
            callRpc: (endpoint, payload, signal) =>
              ctx.connection.rpc.call(CHANNEL, endpoint, payload, signal),
          }),
        }, AssetSyncBar))
      },
    }
  },
})
