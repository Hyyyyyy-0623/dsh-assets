window.__ModuleLoader__.load({
  id: '@local/dsh-session-skill-shelf',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useId, useMemo, useRef, useState } = React

    const NS = 'sessionSkillShelf'
    const KIND = 'session-skill-shelf'
    const DEFINITION_ID = '@local/dsh-session-skill-shelf'
    const CHANNEL = '/dsh-session-skill-shelf'
    const GLOBAL_NS = 'skillsHubGlobal'
    const GLOBAL_CHANNEL = '/dsh-skill-hub-global'
    const GLOBAL_PANEL_ID = 'skills-hub-global'
    const RETRY_MS = 1500
    const CONFIRM_FALLBACK_MS = 3000
    const QUEUE_SETTLE_MS = 300
    const SORT_OPTIONS = ['default', 'name-asc', 'name-desc']
    const SORT_STORAGE_KEY = 'dsh-skill-hub.sort'
    const CATEGORY_IDS = ['video', 'image', 'document', 'development', 'research', 'other']

    const ZH = {
      'header.label': '技能',
      'header.hint': '打开当前会话的技能架',
      'header.aria': '技能：打开当前会话技能架',
      'tab.title': '技能',
      'guide.title': '技能',
      'guide.description': '查看并调用当前会话可用的 skill',
      'eyebrow': '当前会话',
      'title': '会话技能',
      'subtitle': '挑一个技能，直接交给当前对话。',
      'count.available': '{count} 个可用',
      'count.filtered': '{shown} / {total} 个匹配',
      'search.label': '筛选当前会话的可用技能',
      'search.placeholder': '筛选技能…',
      'search.clear': '清除筛选',
      'refresh': '刷新技能目录',
      'hint.empty': '点击技能会发送 /技能名，立即开始对应功能。',
      'hint.draft': '点击技能会把输入框中的草稿作为任务内容一起发送。',
      'hint.attachments': '点击技能会连同输入框中的附件一起发送。',
      'hint.both': '点击技能会把输入框中的草稿和附件一起发送。',
      'hint.busy': '正在发送当前消息，稍后即可选择技能。',
      'hint.references': '输入框含有 @ 引用；请先发送草稿，或移除引用后再点技能。',
      'hint.pending': '正在确认这次调用，完成后即可继续选择。',
      'hint.queuedOther': '已有排队中的调用 /{name}；待队列清空后可继续选择。',
      'hint.offline': '连接暂时中断，正在重试；恢复后才能调用技能。',
      'feedback.submitting': '正在提交 /{name}…',
      'feedback.accepted': '已发送 /{name}，正在当前会话中开始。',
      'feedback.queued': '已加入队列：/{name} 将在当前轮结束后开始。',
      'feedback.queueCleared': '队列中的 /{name} 已不在等待列表里，技能架已解锁。',
      'feedback.notSubmitted': '未能提交 /{name}，草稿已保留在输入区。',
      'feedback.unconfirmed': '已发起 /{name}，但还没收到会话确认；请查看输入区或对话。',
      'feedback.references': '输入框含有引用，无法无损附带。请先发送草稿，或移除引用后再调用。',
      'feedback.offline': '连接中断，恢复后才能调用技能。',
      'feedback.failed': '无法在此刻调用技能，请稍后再试。',
      'feedback.failedWith': '无法调用 {name}：{message}',
      'feedback.missing': '这个 skill 已不在当前目录中，列表已刷新。',
      'badge.manualOnly': '仅手动',
      'skill.noDescription': '暂无用途说明',
      'skill.invokeHint': '在当前会话中调用 {name}',
      'loading': '正在读取当前会话的可用技能…',
      'error.title': '技能目录暂时不可用',
      'error.body': '没能读取当前会话的可用技能。可以重试，或查看 DSH 的连接状态。',
      'error.retry': '重试',
      'stale.body': '连接暂时中断，正在重试；下面显示的是上次读取的目录。',
      'empty.title': '当前会话还没有可调用的技能',
      'empty.body': '安装或启用 skill 后，再打开这里就能看到；也可以点右上角刷新。',
      'filterEmpty.title': '没有找到匹配的技能',
      'filterEmpty.body': '换个关键词试试，或清除筛选查看全部 {count} 个技能。',
      'filterEmpty.clear': '清除筛选',
      'footer.note': '按当前会话的工作区与 preset 实时解析。',
      'list.label': '当前会话可用技能',
      'refreshing': '正在刷新技能目录…',
      'sort.label': '排序方式',
      'sort.default': '默认排序',
      'sort.nameAsc': '名称 A → Z',
      'sort.nameDesc': '名称 Z → A',
      'pin.add': '固定 {name} 到顶部',
      'pin.remove': '取消固定 {name}',
      'pin.error': '无法更新固定状态，请重试。',
      'pin.errorSave': '无法保存固定状态，请重试。',
      'category.label': '用途分类',
      'category.labelFor': '设置 {name} 的用途分类',
      'category.filter': '按用途筛选 Skill',
      'category.all': '全部',
      'category.uncategorized': '未分类',
      'category.video': '视频创作',
      'category.image': '图像设计',
      'category.document': '文档办公',
      'category.development': '开发工具',
      'category.research': '研究写作',
      'category.other': '其他',
      'category.error': '无法更新分类，请重试。',
      'category.errorSave': '无法保存分类，请重试。',
      'category.emptyTitle': '这个分类还没有 Skill',
      'category.emptyBody': '选择其他分类，或在 Skill 的「用途分类」中指定它。',
      'category.emptyClear': '查看全部',
    }

    const EN = {
      'header.label': 'Skills',
      'header.hint': 'Open the skill shelf for this conversation',
      'header.aria': 'Skills: open the skill shelf for this conversation',
      'tab.title': 'Skills',
      'guide.title': 'Skills',
      'guide.description': 'Browse and invoke skills for this conversation',
      'eyebrow': 'THIS CONVERSATION',
      'title': 'Session skills',
      'subtitle': 'Pick a skill and put it to work right here.',
      'count.available': '{count} available',
      'count.filtered': '{shown} of {total}',
      'search.label': 'Filter available skills for this conversation',
      'search.placeholder': 'Filter skills…',
      'search.clear': 'Clear filter',
      'refresh': 'Refresh skill catalog',
      'hint.empty': 'Click a skill to send /skill-name and start it right away.',
      'hint.draft': 'Clicking a skill also sends the draft in your composer as the task.',
      'hint.attachments': 'Clicking a skill also sends the attachments in your composer.',
      'hint.both': 'Clicking a skill also sends your composer draft and attachments.',
      'hint.busy': 'Sending your current message. You can pick a skill once it settles.',
      'hint.references': 'The composer has an @ reference. Send it first or remove the reference before picking a skill.',
      'hint.pending': 'Confirming this invocation. You can pick another skill when it settles.',
      'hint.queuedOther': 'Queued invocation /{name} is waiting. You can pick another skill once the queue clears.',
      'hint.offline': 'Connection interrupted. Retrying; skills can be invoked again when it returns.',
      'feedback.submitting': 'Submitting /{name}…',
      'feedback.accepted': 'Sent /{name}. Starting in this conversation.',
      'feedback.queued': 'Queued: /{name} starts after this turn.',
      'feedback.queueCleared': 'The queued /{name} is no longer waiting. The skill shelf is unlocked.',
      'feedback.notSubmitted': 'Couldn’t submit /{name}; your draft is still in the composer.',
      'feedback.unconfirmed': 'Requested /{name}, but the session hasn’t confirmed yet. Check the composer or conversation.',
      'feedback.references': 'The composer contains references that can’t be attached losslessly. Send those first or remove the references before invoking a skill.',
      'feedback.offline': 'Connection interrupted. You can invoke skills again once it returns.',
      'feedback.failed': 'Could not invoke this skill right now. Try again.',
      'feedback.failedWith': 'Could not invoke {name}: {message}',
      'feedback.missing': 'That skill is no longer in this catalog. The list was refreshed.',
      'badge.manualOnly': 'Manual only',
      'skill.noDescription': 'No description provided.',
      'skill.invokeHint': 'Invoke {name} in this conversation',
      'loading': 'Reading skills available to this conversation…',
      'error.title': 'The skill catalog is unavailable',
      'error.body': 'Couldn’t read the skills for this conversation. Retry, or check the DSH connection.',
      'error.retry': 'Retry',
      'stale.body': 'Connection interrupted. Retrying — showing the last catalog we read.',
      'empty.title': 'No invocable skills in this conversation',
      'empty.body': 'Install or enable a skill and it will appear here; you can also refresh from the top right.',
      'filterEmpty.title': 'No matching skills',
      'filterEmpty.body': 'Try another keyword, or clear the filter to see all {count} skills.',
      'filterEmpty.clear': 'Clear filter',
      'footer.note': 'Resolved live for this conversation’s workspace and preset.',
      'list.label': 'Skills available to this conversation',
      'refreshing': 'Refreshing the skill catalog…',
      'sort.label': 'Sort by',
      'sort.default': 'Default',
      'sort.nameAsc': 'Name A → Z',
      'sort.nameDesc': 'Name Z → A',
      'pin.add': 'Pin {name} to top',
      'pin.remove': 'Unpin {name}',
      'pin.error': 'Could not update the pin. Try again.',
      'pin.errorSave': 'Could not save the pin. Try again.',
      'category.label': 'Category',
      'category.labelFor': 'Set the category for {name}',
      'category.filter': 'Filter skills by category',
      'category.all': 'All',
      'category.uncategorized': 'Uncategorized',
      'category.video': 'Video',
      'category.image': 'Image design',
      'category.document': 'Documents',
      'category.development': 'Development',
      'category.research': 'Research & writing',
      'category.other': 'Other',
      'category.error': 'Could not update the category. Try again.',
      'category.errorSave': 'Could not save the category. Try again.',
      'category.emptyTitle': 'No skills in this category',
      'category.emptyBody': 'Choose another category, or set a skill’s category first.',
      'category.emptyClear': 'Show all',
    }

    const GLOBAL_ZH = {
      'panel.label': '可用 Skill',
      'page.title': '可用 Skill',
      'page.subtitle': '查看 DSH 当前可用的 Skill，并启用或停用它。切换后立即生效，目录变化会自动同步。',
      'page.footnote': '开关会立即影响模型自动加载、skill 工具与 /名称 调用；状态保存在本机，重载后保留。',
      'status.loading': '正在读取 Skill…',
      'status.ready': '已启用 {enabled} / {count} 个 Skill',
      'status.retrying': '正在重试…',
      'notice.incomplete': '部分 Skill 来源暂时不可用，当前列表可能不完整。',
      'notice.reconnecting': '与 DSH 的连接暂时中断，正在自动重试。',
      'error.title': '暂时无法读取 Skill 列表',
      'error.body': '与 DSH 的连接没有就绪。页面会自动重试，无需刷新。',
      'empty.title': '暂无可用 Skill',
      'empty.body': '安装或启用 Skill 后，它们会自动出现在这里，无需刷新。',
      'list.label': '可用 Skill 列表',
      'meta.source': '来源',
      'meta.provider': '提供方',
      'invoke.auto': '自动触发',
      'invoke.manual': '手动 /{name}',
      'invoke.none': '未开放调用',
      'invoke.autoHint': '任务与用途说明匹配时，由模型自动加载。',
      'invoke.manualHint': '在输入框输入 /{name} 手动调用。',
      'invoke.noneHint': '当前不能由模型触发，也不能通过 /名称 调用。',
      'toggle.label': '切换 {name} 的启用状态',
      'toggle.on': '已启用',
      'toggle.off': '已停用',
      'toggle.hintOn': '停用后，模型自动加载、skill 工具与 /名称 调用都将不可用。',
      'toggle.hintOff': '重新启用后，此 Skill 将恢复可用。',
      'toggle.error': '切换失败，请重试。',
      'toggle.errorMissing': '该 Skill 已不存在，正在同步最新列表。',
      'toggle.errorSave': '无法保存开关状态，请重试。',
      'toggle.errorForbidden': '仅 DSH 所有者可以更改 Skill 开关。',
      'toggle.errorInvalid': '开关请求无效，请重试。',
      'sort.label': '排序方式',
      'sort.default': '默认排序',
      'sort.nameAsc': '名称 A → Z',
      'sort.nameDesc': '名称 Z → A',
      'pin.add': '固定 {name} 到顶部',
      'pin.remove': '取消固定 {name}',
      'pin.error': '无法更新固定状态，请重试。',
      'pin.errorSave': '无法保存固定状态，请重试。',
      'category.label': '用途分类',
      'category.labelFor': '设置 {name} 的用途分类',
      'category.filter': '按用途筛选 Skill',
      'category.all': '全部',
      'category.uncategorized': '未分类',
      'category.video': '视频创作',
      'category.image': '图像设计',
      'category.document': '文档办公',
      'category.development': '开发工具',
      'category.research': '研究写作',
      'category.other': '其他',
      'category.error': '无法更新分类，请重试。',
      'category.errorSave': '无法保存分类，请重试。',
      'category.emptyTitle': '这个分类还没有 Skill',
      'category.emptyBody': '选择其他分类，或在 Skill 的「用途分类」中指定它。',
      'category.emptyClear': '查看全部',
      'skill.noDescription': '暂无用途说明',
      'source.bundled': '内置',
      'source.user-dsh': '用户 DSH 目录',
      'source.user-agents': '用户 Agents 目录',
      'source.custom': '自定义目录',
      'source.runtime': '运行时注册',
      'source.project-dsh': '项目 .dsh 目录',
      'source.project-agents': '项目 .agents 目录',
      'source.unknown': '未知来源',
    }

    const GLOBAL_EN = {
      'panel.label': 'Available skills',
      'page.title': 'Available skills',
      'page.subtitle': 'Browse the skills available to DSH and enable or disable them. Changes take effect immediately, and the catalog stays in sync.',
      'page.footnote': 'Switches immediately affect model loading, the skill tool, and /name invocation. States are saved on this machine and persist across reloads.',
      'status.loading': 'Reading skills…',
      'status.ready': 'Live · {enabled} of {count} enabled',
      'status.retrying': 'Retrying…',
      'notice.incomplete': 'Some skill sources are unavailable right now, so this list may be incomplete.',
      'notice.reconnecting': 'The connection to DSH was interrupted. Retrying automatically.',
      'error.title': 'Skill list is unavailable right now',
      'error.body': 'The connection to DSH is not ready. This page retries automatically; no refresh is needed.',
      'empty.title': 'No skills available',
      'empty.body': 'Installed or enabled skills will appear here automatically, with no refresh needed.',
      'list.label': 'Available skills',
      'meta.source': 'Source',
      'meta.provider': 'Provider',
      'invoke.auto': 'Auto-triggered',
      'invoke.manual': 'Manual /{name}',
      'invoke.none': 'Not invocable',
      'invoke.autoHint': 'The model may load this skill automatically when the task matches its description.',
      'invoke.manualHint': 'Type /{name} in the composer to invoke it manually.',
      'invoke.noneHint': 'This skill cannot currently be triggered by the model or invoked with /name.',
      'toggle.label': 'Toggle {name}',
      'toggle.on': 'Enabled',
      'toggle.off': 'Disabled',
      'toggle.hintOn': 'When disabled, model loading, the skill tool, and /name invocation are unavailable.',
      'toggle.hintOff': 'Enable to restore this skill.',
      'toggle.error': 'Could not change the switch. Try again.',
      'toggle.errorMissing': 'This skill no longer exists. Refreshing the list.',
      'toggle.errorSave': 'Could not save the switch state. Try again.',
      'toggle.errorForbidden': 'Only the DSH owner can change skill switches.',
      'toggle.errorInvalid': 'The switch request was invalid. Try again.',
      'sort.label': 'Sort by',
      'sort.default': 'Default',
      'sort.nameAsc': 'Name A → Z',
      'sort.nameDesc': 'Name Z → A',
      'pin.add': 'Pin {name} to top',
      'pin.remove': 'Unpin {name}',
      'pin.error': 'Could not update the pin. Try again.',
      'pin.errorSave': 'Could not save the pin. Try again.',
      'category.label': 'Category',
      'category.labelFor': 'Set the category for {name}',
      'category.filter': 'Filter skills by category',
      'category.all': 'All',
      'category.uncategorized': 'Uncategorized',
      'category.video': 'Video',
      'category.image': 'Image design',
      'category.document': 'Documents',
      'category.development': 'Development',
      'category.research': 'Research & writing',
      'category.other': 'Other',
      'category.error': 'Could not update the category. Try again.',
      'category.errorSave': 'Could not save the category. Try again.',
      'category.emptyTitle': 'No skills in this category',
      'category.emptyBody': 'Choose another category, or set a skill’s category first.',
      'category.emptyClear': 'Show all',
      'skill.noDescription': 'No description provided.',
      'source.bundled': 'Bundled',
      'source.user-dsh': 'User DSH folder',
      'source.user-agents': 'Agents user folder',
      'source.custom': 'Custom folder',
      'source.runtime': 'Runtime',
      'source.project-dsh': 'Project .dsh folder',
      'source.project-agents': 'Project .agents folder',
      'source.unknown': 'Unknown source',
    }

    const KNOWN_SOURCES = new Set([
      'bundled',
      'user-dsh',
      'user-agents',
      'custom',
      'runtime',
      'project-dsh',
      'project-agents',
    ])

    const CATEGORY_CSS = `
.skhc-filter {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 1px 1px 4px;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}
.skhc-filter::-webkit-scrollbar { display: none; }
.skhc-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  height: 26px;
  margin: 0;
  padding: 0 9px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  line-height: 24px;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}
.skhc-chip:hover {
  border-color: var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.skhc-chip:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.skhc-chip[aria-pressed='true'] {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 32%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-brand-primary);
}
.skhc-chip-count {
  color: inherit;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  opacity: 0.62;
}
.skhc-select {
  max-width: 100%;
  height: 28px;
  margin: 0;
  padding: 0 6px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  line-height: 18px;
  cursor: pointer;
  text-overflow: ellipsis;
}
.skhc-select:hover:not(:disabled) {
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}
.skhc-select:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.skhc-select:disabled {
  cursor: default;
  opacity: 0.55;
}
`

    const CSS = `
.sks-root {
  --sks-brand: var(--dsw-alias-brand-primary);
  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  container-type: inline-size;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
}
.sks-root *, .sks-root *::before, .sks-root *::after { box-sizing: border-box; }
.sks-shell {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  width: 100%;
  max-width: 900px;
  min-width: 0;
  min-height: 0;
  margin: 0 auto;
}
.sks-top {
  flex: 0 0 auto;
  padding: 20px 20px 0;
}
.sks-header { min-width: 0; }
.sks-kicker {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  min-height: 22px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: 0.105em;
  text-transform: uppercase;
}
.sks-kicker-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  color: var(--sks-brand);
  background: color-mix(in srgb, var(--sks-brand) 10%, transparent);
}
.sks-eyebrow { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sks-count {
  display: inline-flex;
  flex: none;
  align-items: center;
  height: 22px;
  margin-left: auto;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 500;
  line-height: 20px;
  letter-spacing: 0;
  text-transform: none;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.sks-title {
  margin: 8px 0 0;
  font-size: 22px;
  line-height: 29px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.sks-subtitle {
  margin: 3px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 20px;
}
.sks-tools {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 15px;
}
.sks-search {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 7px;
  min-width: 0;
  height: 34px;
  padding: 0 6px 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  transition: border-color 160ms ease, box-shadow 160ms ease;
}
.sks-search:focus-within {
  border-color: var(--sks-brand);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--sks-brand) 18%, transparent);
}
.sks-search-icon { display: inline-flex; flex: none; pointer-events: none; }
.sks-input {
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  height: 30px;
  margin: 0;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
}
.sks-input::placeholder { color: var(--dsw-alias-label-secondary); }
.sks-input::-webkit-search-cancel-button { display: none; -webkit-appearance: none; }
.sks-clear {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.sks-clear:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sks-clear:focus-visible, .sks-refresh:focus-visible, .sks-button:focus-visible {
  outline: 2px solid var(--sks-brand);
  outline-offset: 2px;
}
.sks-refresh {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}
.sks-refresh:hover {
  border-color: var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.sks-refresh[data-refreshing='true'] svg { animation: sks-spin 900ms linear infinite; }
.sks-sort-wrap {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
}
.sks-sort {
  appearance: none;
  -webkit-appearance: none;
  height: 34px;
  max-width: 112px;
  margin: 0;
  padding: 0 23px 0 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  line-height: 32px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease, color 160ms ease;
}
.sks-sort:hover {
  border-color: var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.sks-sort:focus-visible {
  outline: 2px solid var(--sks-brand);
  outline-offset: 2px;
}
.sks-sort-chevron {
  position: absolute;
  top: 50%;
  right: 7px;
  display: inline-flex;
  transform: translateY(-50%);
  color: var(--dsw-alias-label-secondary);
  pointer-events: none;
}
.sks-hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-height: 18px;
  margin: 9px 2px 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 18px;
  overflow-wrap: anywhere;
}
.sks-hint::before {
  content: '';
  flex: none;
  width: 5px;
  height: 5px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--sks-brand);
  opacity: 0.82;
}
.sks-notice {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 10px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  overflow-wrap: anywhere;
}
.sks-notice[data-tone='success'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 36%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, var(--dsw-alias-bg-layer-1));
}
.sks-notice[data-tone='success'] .sks-notice-icon { color: var(--dsw-alias-state-success-primary); }
.sks-notice[data-tone='error'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 38%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}
.sks-notice[data-tone='error'] .sks-notice-icon { color: var(--dsw-alias-state-error-primary); }
.sks-notice[data-tone='warn'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 36%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1));
}
.sks-notice[data-tone='warn'] .sks-notice-icon { color: var(--dsw-alias-state-warn-primary); }
.sks-notice-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 18px;
  color: var(--sks-brand);
}
.sks-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 14px 20px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-border-l2) transparent;
}
.sks-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.sks-item { display: flex; min-width: 0; }
.sks-card-wrap {
  display: flex;
  width: 100%;
  min-width: 0;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  transition: border-color 160ms ease, background-color 160ms ease, transform 160ms ease;
}
.sks-item[data-pinned='true'] .sks-card-wrap {
  border-color: color-mix(in srgb, var(--sks-brand) 38%, var(--dsw-alias-border-l1));
}
.sks-card-wrap:hover {
  border-color: color-mix(in srgb, var(--sks-brand) 48%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--sks-brand) 5%, var(--dsw-alias-bg-layer-1));
}
.sks-card-wrap:focus-within { border-color: var(--sks-brand); }
.sks-card {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: 23px minmax(0, 1fr) 18px;
  align-items: start;
  column-gap: 7px;
  min-width: 0;
  min-height: 92px;
  margin: 0;
  padding: 12px 7px 13px 10px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.sks-card:focus-visible {
  outline: 2px solid var(--sks-brand);
  outline-offset: -2px;
  border-radius: 12px 0 0 12px;
}
.sks-card:not([aria-disabled='true']):active { transform: translateY(1px); }
.sks-card[aria-disabled='true'] { cursor: default; opacity: 0.58; }
.sks-side {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: stretch;
  justify-content: space-between;
  gap: 8px;
  width: 74px;
  padding: 6px 6px 8px;
  border-left: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 0 12px 12px 0;
}
.sks-pin {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  align-self: flex-end;
  width: 28px;
  height: 28px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: color 160ms ease, background-color 160ms ease;
}
.sks-pin:hover {
  background: color-mix(in srgb, var(--sks-brand) 8%, transparent);
  color: var(--sks-brand);
}
.sks-pin[aria-pressed='true'] { color: var(--sks-brand); }
.sks-pin[aria-busy='true'] { cursor: default; opacity: 0.45; }
.sks-pin:focus-visible {
  outline: 2px solid var(--sks-brand);
  outline-offset: -2px;
  border-radius: 8px;
}
.skhc-select.sks-cat-select {
  width: 100%;
  height: 26px;
  padding: 0 4px;
  border-radius: 7px;
  font-size: 10.5px;
  line-height: 16px;
}
.sks-cat-control {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.sks-cat-label {
  color: var(--dsw-alias-label-secondary);
  font-size: 9.5px;
  line-height: 12px;
  text-align: center;
  white-space: nowrap;
}
.sks-cat-filter { margin-top: 11px; }
.sks-index {
  padding-top: 2px;
  color: var(--dsw-alias-label-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 10px;
  font-weight: 500;
  line-height: 16px;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
  transition: color 160ms ease;
}
.sks-card:not([aria-disabled='true']):hover .sks-index,
.sks-card[data-invoking='true'] .sks-index { color: var(--sks-brand); }
.sks-main { min-width: 0; }
.sks-card-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 7px;
  min-width: 0;
}
.sks-name {
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.sks-tag {
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 6px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--sks-brand) 10%, transparent);
  color: var(--sks-brand);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 18px;
  white-space: nowrap;
}
.sks-desc {
  display: -webkit-box;
  margin: 4px 0 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18.5px;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}
.sks-go {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-top: -1px;
  color: var(--dsw-alias-label-secondary);
  transition: color 160ms ease, transform 160ms ease;
}
.sks-card:not([aria-disabled='true']):hover .sks-go {
  color: var(--sks-brand);
  transform: translate(1px, -1px);
}
.sks-card[data-invoking='true'] .sks-go { color: var(--sks-brand); }
.sks-go[data-spin='true'] svg { animation: sks-spin 800ms linear infinite; }
.sks-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 260px;
  padding: 28px 14px 36px;
  text-align: center;
}
.sks-state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  margin-bottom: 11px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--sks-brand) 10%, transparent);
  color: var(--sks-brand);
}
.sks-state[data-tone='error'] .sks-state-icon {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.sks-state-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 21px; }
.sks-state-body {
  max-width: 360px;
  margin: 5px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 19px;
  overflow-wrap: anywhere;
}
.sks-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 13px; }
.sks-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 30px;
  margin: 0;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 20px;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}
.sks-button:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--sks-brand); }
.sks-skeleton {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
  min-height: 92px;
  padding: 14px 13px;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
}
.sks-skeleton-line {
  display: block;
  flex: none;
  height: 10px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
}
.sks-skeleton-line:first-child { width: 52%; height: 12px; margin-left: 20px; }
.sks-skeleton-line:nth-child(2) { width: 94%; margin-left: 20px; }
.sks-skeleton-line:last-child { width: 68%; margin-left: 20px; }
.sks-footer {
  flex: 0 0 auto;
  padding: 9px 20px 12px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  line-height: 16px;
  overflow-wrap: anywhere;
}
.sks-header-trigger {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  height: 24px;
  margin: 0;
  padding: 0 7px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 22px;
  white-space: nowrap;
  cursor: pointer;
  transition: color 160ms ease, background-color 160ms ease;
}
.sks-header-trigger:hover {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.sks-header-trigger:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.sks-header-trigger-glyph {
  display: inline-flex;
  flex: none;
  color: var(--dsw-alias-brand-primary);
}
.sks-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
@container (max-width: 360px) {
  .sks-top { padding: 16px 15px 0; }
  .sks-body { padding: 12px 15px 16px; }
  .sks-footer { padding: 8px 15px 10px; }
  .sks-title { font-size: 20px; line-height: 27px; }
  .sks-subtitle { font-size: 12px; }
}
@container (max-width: 680px) {
  .sks-header-label { display: none; }
  .sks-header-trigger { padding: 0 5px; }
}
@media (max-width: 720px) {
  .sks-header-label { display: none; }
  .sks-header-trigger { padding: 0 5px; }
}
@media (prefers-reduced-motion: no-preference) {
  .sks-skeleton-line { animation: sks-pulse 1.4s ease-in-out infinite; }
  .sks-skeleton-line:nth-child(2) { animation-delay: 100ms; }
  .sks-skeleton-line:last-child { animation-delay: 200ms; }
}
@media (prefers-reduced-motion: reduce) {
  .sks-root *, .sks-header-trigger { transition: none !important; animation: none !important; }
}
@keyframes sks-spin { to { transform: rotate(360deg); } }
@keyframes sks-pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
${CATEGORY_CSS}
`

    const GLOBAL_CSS = `
.askp-page, .askp-page * { box-sizing: border-box; }
.askp-page {
  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: 14px;
  line-height: 1.6;
}
.askp-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
  --dsh-scrollbar-width: 9px;
  --dsh-scrollbar-thumb-border: 2px;
}
.askp-content {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: calc(960px + 2 * clamp(24px, 4vw, 48px));
  min-height: 100%;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 40px;
}
.askp-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  padding-top: 28px;
  margin-bottom: 24px;
}
[data-platform='darwin'] .askp-header {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.askp-heading { min-width: 0; max-width: 720px; }
.askp-header-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}
.askp-sort {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 20px;
}
.askp-sort-label { white-space: nowrap; }
.askp-sort-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.askp-sort-select {
  appearance: none;
  -webkit-appearance: none;
  height: 28px;
  max-width: 116px;
  margin: 0;
  padding: 0 24px 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease, color 160ms ease;
}
.askp-sort-select:hover {
  border-color: var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.askp-sort-select:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.askp-sort-chevron {
  position: absolute;
  top: 50%;
  right: 7px;
  display: inline-flex;
  transform: translateY(-50%);
  color: var(--dsw-alias-label-secondary);
  pointer-events: none;
}
.skhc-filter.askp-cat-filter {
  flex-wrap: wrap;
  margin: 0 0 14px;
  padding: 0;
  overflow: visible;
}
.askp-cat-meta .skhc-select { height: 26px; font-size: 12px; }
.askp-category-clear { margin-top: 14px; }
.askp-title {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
  font-weight: 500;
  letter-spacing: 0.01em;
}
.askp-subtitle {
  margin: 6px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 21px;
}
.askp-summary {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 7px;
  min-height: 28px;
  padding: 3px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 20px;
}
.askp-summary-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary);
}
.askp-summary-dot[data-tone='ready'] { background: var(--dsw-alias-state-success-primary); }
.askp-summary-dot[data-tone='warn'] { background: var(--dsw-alias-state-warn-primary); }
.askp-summary-text { white-space: nowrap; }
.askp-banners {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}
.askp-banner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, var(--dsw-alias-border-l1));
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
}
.askp-banner-icon {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  color: var(--dsw-alias-state-warn-primary);
}
.askp-catalog {
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
}
.askp-row {
  display: grid;
  grid-template-columns: minmax(188px, 0.6fr) minmax(0, 1.4fr) auto;
  gap: 20px 28px;
  padding: 16px 20px;
}
.askp-row + .askp-row { border-top: 0.5px solid var(--dsw-alias-border-l1); }
.askp-row-identity {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}
.askp-row-detail { min-width: 0; }
.askp-name {
  margin: 0;
  padding-top: 1px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 14px;
  line-height: 22px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.askp-badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 6px;
}
.askp-badge {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 1px 8px;
  border: 0.5px solid transparent;
  border-radius: 999px;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}
.askp-badge-auto {
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border-color: var(--dsw-alias-border-l1);
}
.askp-badge-manual {
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 25%, transparent);
}
.askp-badge-none {
  color: var(--dsw-alias-state-warn-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 25%, transparent);
}
.askp-row-control {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  align-content: flex-start;
  justify-content: flex-end;
  gap: 8px;
  min-width: 100px;
  padding-top: 1px;
}
.askp-switch-state {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}
.askp-switch {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 28px;
  margin: -4px 0;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
}
.askp-switch-track {
  display: inline-flex;
  align-items: center;
  width: 34px;
  height: 20px;
  padding: 2px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  transition: background-color 160ms ease, border-color 160ms ease;
}
.askp-switch[aria-checked='true'] .askp-switch-track {
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
}
.askp-switch-thumb {
  display: block;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--dsw-alias-label-secondary);
  transition: transform 160ms ease, background-color 160ms ease;
}
.askp-switch[aria-checked='true'] .askp-switch-thumb {
  background: var(--dsw-alias-bg-base);
  transform: translateX(14px);
}
@media (hover: hover) {
  .askp-switch:not(:disabled):hover .askp-switch-track { border-color: var(--dsw-alias-brand-primary); }
}
.askp-switch:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 0;
}
.askp-switch:disabled { cursor: default; }
.askp-pin {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -4px 0;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease;
}
.askp-pin:hover {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-brand-primary);
}
.askp-pin[aria-pressed='true'] { color: var(--dsw-alias-brand-primary); }
.askp-pin[aria-busy='true'] { cursor: default; opacity: 0.45; }
.askp-pin:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 0;
}
.askp-switch:disabled .askp-switch-thumb { opacity: 0.6; }
.askp-switch[aria-busy='true'] { opacity: 0.72; }
.askp-switch-error {
  flex-basis: 100%;
  margin: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
  text-align: right;
  overflow-wrap: anywhere;
}
.askp-row[data-enabled='false'] .askp-name { color: var(--dsw-alias-label-secondary); }
.askp-description {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 21px;
  overflow-wrap: anywhere;
}
.askp-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 20px;
}
.askp-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.askp-meta-label { color: var(--dsw-alias-label-secondary); }
.askp-source {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  white-space: nowrap;
}
.askp-meta-dot {
  flex: none;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--dsw-alias-border-l2);
}
.askp-provider {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  overflow-wrap: anywhere;
}
.askp-skeleton {
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
}
.askp-skeleton-row {
  display: grid;
  grid-template-columns: minmax(188px, 0.62fr) minmax(0, 1.38fr);
  gap: 20px 28px;
  padding: 18px 20px;
}
.askp-skeleton-row + .askp-skeleton-row { border-top: 0.5px solid var(--dsw-alias-border-l1); }
.askp-skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}
.askp-skeleton-line {
  display: block;
  align-self: flex-start;
  width: 100%;
  height: 11px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
}
.askp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: 8px;
  padding: 58px 24px 62px;
  border: 0.5px dashed var(--dsw-alias-border-l2);
  border-radius: 16px;
  background: var(--dsw-alias-bg-layer-1);
  text-align: center;
}
.askp-empty-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  margin-bottom: 16px;
  border-radius: 16px;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
}
.askp-empty-error .askp-empty-icon {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, transparent);
}
.askp-empty-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 500;
}
.askp-empty-body {
  max-width: 420px;
  margin: 6px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 21px;
}
.askp-footnote {
  margin-top: 22px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 20px;
}
@media (max-width: 767px) {
  .askp-content { padding-inline: 20px; padding-bottom: 28px; }
}
@media (max-width: 720px) {
  .askp-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px 14px;
    padding: 14px 16px;
  }
  .askp-row-control {
    grid-column: 2;
    grid-row: 1;
    align-self: start;
  }
  .askp-row-detail {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .askp-skeleton-row { grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 14px 16px; }
  .askp-row-identity { gap: 6px; }
}
@media (prefers-reduced-motion: no-preference) {
  .askp-skeleton-line { animation: askp-skeleton-pulse 1.4s ease-in-out infinite; }
}
@media (prefers-reduced-motion: reduce) {
  .askp-switch-track,
  .askp-switch-thumb { transition: none; }
}
@keyframes askp-skeleton-pulse {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
${CATEGORY_CSS}
`

    function SkillsGlyph({ size = 18, className }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        className,
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('rect', {
        x: 4.9, y: 7.3, width: 11.2, height: 13.6, rx: 2.8,
        transform: 'rotate(-8 10.5 14)',
        stroke: 'currentColor', strokeWidth: 1.45,
      }),
      h('rect', {
        x: 8.2, y: 5.7, width: 11.5, height: 14.2, rx: 2.8,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.65,
      }),
      h('path', {
        d: 'M12.65 10.15L15.6 12.55L12.65 14.95',
        stroke: 'currentColor', strokeWidth: 1.75,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      }),
      h('circle', { cx: 19.15, cy: 4.9, r: 1.4, fill: 'currentColor' }))
    }

    function SearchGlyph({ size = 15 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': 'true', focusable: 'false',
      },
      h('circle', { cx: 8.75, cy: 8.75, r: 5.25, stroke: 'currentColor', strokeWidth: 1.5 }),
      h('path', { d: 'M12.8 12.8L16.2 16.2', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
    }

    function RefreshGlyph({ size = 16, className }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        className, 'aria-hidden': 'true', focusable: 'false',
      },
      h('path', {
        d: 'M15.4 7.25A6.15 6.15 0 1 0 16.1 11.3',
        stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M15.45 3.7V7.4H11.8',
        stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function CloseGlyph({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': 'true', focusable: 'false',
      }, h('path', {
        d: 'M5.5 5.5L14.5 14.5M14.5 5.5L5.5 14.5',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
      }))
    }

    function ChevronGlyph({ size = 12 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': 'true', focusable: 'false',
      }, h('path', {
        d: 'M5.5 7.5L10 12L14.5 7.5',
        stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function StarGlyph({ size = 16, filled = false }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': 'true', focusable: 'false',
      }, h('path', {
        d: 'M10 2.75L12.28 7.37L17.38 8.11L13.69 11.7L14.56 16.78L10 14.38L5.44 16.78L6.31 11.7L2.62 8.11L7.72 7.37L10 2.75Z',
        fill: filled ? 'currentColor' : 'none',
        stroke: 'currentColor', strokeWidth: 1.45, strokeLinejoin: 'round',
      }))
    }

    function PinButton({ t, name, pinned, pending, onClick, className }) {
      const label = t(pinned ? 'pin.remove' : 'pin.add', { name })
      return h('button', {
        type: 'button',
        className,
        'aria-label': label,
        'aria-pressed': pinned === true,
        'aria-busy': pending === true ? 'true' : 'false',
        title: label,
        onClick,
      }, h(StarGlyph, { size: 16, filled: pinned === true }))
    }

    function ArrowGlyph({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': 'true', focusable: 'false',
      },
      h('path', {
        d: 'M5.8 14.2L14.1 5.9M7.2 5.9H14.1V12.8',
        stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function CheckGlyph({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': 'true', focusable: 'false',
      }, h('path', {
        d: 'M4.4 10.5L8.2 14.2L15.8 6.2',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function NoticeGlyph({ size = 15, className }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none', className,
        'aria-hidden': 'true', focusable: 'false',
      },
      h('path', { d: 'M10 3.1L17.2 15.3C17.5 15.9 17.1 16.7 16.4 16.7H3.6C2.9 16.7 2.5 15.9 2.8 15.3L10 3.1Z', stroke: 'currentColor', strokeWidth: 1.45, strokeLinejoin: 'round' }),
      h('path', { d: 'M10 7.5V11.4', stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round' }),
      h('circle', { cx: 10, cy: 13.55, r: 0.85, fill: 'currentColor' }))
    }

    function InfoGlyph({ size = 15 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': 'true', focusable: 'false',
      },
      h('circle', { cx: 10, cy: 10, r: 6.8, stroke: 'currentColor', strokeWidth: 1.45 }),
      h('path', { d: 'M10 9.1V13.4', stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round' }),
      h('circle', { cx: 10, cy: 6.35, r: 0.85, fill: 'currentColor' }))
    }

    function pause(ms, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) {
          resolve()
          return
        }
        const finish = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        const timer = setTimeout(finish, ms)
        signal.addEventListener('abort', finish, { once: true })
      })
    }

    function cleanSkills(input) {
      if (!Array.isArray(input)) return []
      const seen = new Set()
      const result = []
      for (const item of input) {
        if (item === null || typeof item !== 'object') continue
        const name = typeof item.name === 'string' ? item.name.trim() : ''
        if (name === '' || seen.has(name)) continue
        seen.add(name)
        result.push({
          name,
          description: typeof item.description === 'string' ? item.description.trim() : '',
          whenToUse: typeof item.whenToUse === 'string' ? item.whenToUse.trim() : '',
          modelInvocable: item.modelInvocable === true,
          category: normalizeCategory(item.category),
        })
      }
      return result
    }

    function isValidCatalogResult(result) {
      return result !== null && result !== undefined && result.ok === true
        && result.value !== null && typeof result.value === 'object'
        && typeof result.value.revision === 'number'
        && Number.isSafeInteger(result.value.revision)
        && result.value.revision >= 0
        && Array.isArray(result.value.skills)
    }

    function cleanPins(input) {
      if (!Array.isArray(input)) return []
      const seen = new Set()
      const result = []
      for (const item of input) {
        if (typeof item !== 'string') continue
        const name = item.trim()
        if (name === '' || seen.has(name)) continue
        seen.add(name)
        result.push(name)
      }
      return result
    }

    function isSortMode(value) {
      return SORT_OPTIONS.includes(value)
    }

    function loadSortPreference() {
      try {
        const stored = globalThis.localStorage?.getItem(SORT_STORAGE_KEY)
        return isSortMode(stored) ? stored : 'default'
      } catch {
        return 'default'
      }
    }

    function saveSortPreference(value) {
      try {
        globalThis.localStorage?.setItem(SORT_STORAGE_KEY, value)
      } catch {
        // Local storage can be unavailable in a hardened/sandboxed page; the
        // choice still applies for the current mount through React state.
      }
    }

    function useSortMode() {
      const [sortMode, setSortMode] = useState(loadSortPreference)
      const changeSortMode = useCallback((next) => {
        const normalized = isSortMode(next) ? next : 'default'
        setSortMode(normalized)
        saveSortPreference(normalized)
      }, [])
      return [sortMode, changeSortMode]
    }

    function sortSkills(skills, pins, sortMode) {
      const pinRank = new Map()
      for (const name of pins) {
        if (!pinRank.has(name)) pinRank.set(name, pinRank.size)
      }
      if (pinRank.size === 0 && sortMode === 'default') return skills

      const pinned = []
      const rest = []
      for (const skill of skills) {
        if (pinRank.has(skill.name)) pinned.push(skill)
        else rest.push(skill)
      }
      if (sortMode === 'default') {
        pinned.sort((a, b) => pinRank.get(a.name) - pinRank.get(b.name))
      } else {
        const direction = sortMode === 'name-desc' ? -1 : 1
        const byName = (a, b) => direction * a.name.localeCompare(b.name)
        pinned.sort(byName)
        rest.sort(byName)
      }
      return pinned.concat(rest)
    }

    function normalizeCategory(value) {
      return typeof value === 'string' && CATEGORY_IDS.includes(value) ? value : ''
    }

    function countByCategory(skills) {
      const counts = { all: skills.length, uncategorized: 0 }
      for (const id of CATEGORY_IDS) counts[id] = 0
      for (const skill of skills) {
        const id = normalizeCategory(skill.category)
        counts[id === '' ? 'uncategorized' : id] += 1
      }
      return counts
    }

    function matchesCategory(skill, filter) {
      if (filter === 'all') return true
      const id = normalizeCategory(skill.category)
      return id === '' ? filter === 'uncategorized' : id === filter
    }

    function CategorySelect({ t, name, value, pending = false, onChange, className }) {
      const normalized = normalizeCategory(value)
      return h('select', {
        className: className === undefined ? 'skhc-select' : `skhc-select ${className}`,
        value: normalized,
        'aria-label': t('category.labelFor', { name }),
        title: t('category.labelFor', { name }),
        disabled: pending === true,
        onChange: event => onChange(event.currentTarget.value === '' ? null : event.currentTarget.value),
      },
      h('option', { value: '' }, t('category.uncategorized')),
      CATEGORY_IDS.map(id => h('option', { key: id, value: id }, t('category.' + id))))
    }

    function CategoryFilter({ t, skills, value, onChange, className }) {
      const counts = useMemo(() => countByCategory(skills), [skills])
      const items = [{ id: 'all', label: t('category.all'), count: counts.all }]
      // Unused categories stay out of the way, but keep the active filter visible
      // after its last skill is reassigned so an empty result still has context.
      for (const id of CATEGORY_IDS) {
        if (counts[id] > 0 || value === id) {
          items.push({ id, label: t('category.' + id), count: counts[id] })
        }
      }
      if (counts.uncategorized > 0 || value === 'uncategorized') {
        items.push({
          id: 'uncategorized',
          label: t('category.uncategorized'),
          count: counts.uncategorized,
        })
      }
      return h('div', {
        className: className === undefined ? 'skhc-filter' : `skhc-filter ${className}`,
        role: 'group',
        'aria-label': t('category.filter'),
      },
      items.map(item => h('button', {
        key: item.id,
        type: 'button',
        className: 'skhc-chip',
        'aria-pressed': value === item.id,
        onClick: () => onChange(item.id),
      },
      h('span', null, item.label),
      h('span', { className: 'skhc-chip-count' }, String(item.count)))))
    }

    function makeInvocationLine(name, draft) {
      const task = typeof draft === 'string' ? draft.trim() : ''
      return task === '' ? `/${name}` : `/${name} ${task}`
    }

    function firstLineStartsWithInvocation(text, name) {
      if (typeof text !== 'string' || typeof name !== 'string' || name === '') return false
      const token = `/${name}`
      const firstLine = text.trimStart().split(/\r?\n/, 1)[0]
      return firstLine === token
        || (firstLine.startsWith(token) && /\s/.test(firstLine.charAt(token.length)))
    }

    function queueHasInvocation(queue, name) {
      if (!Array.isArray(queue)) return false
      for (const message of queue) {
        const content = message && message.content
        const texts = typeof content === 'string'
          ? [content]
          : Array.isArray(content)
            ? content.filter(block => block && block.type === 'text' && typeof block.text === 'string').map(block => block.text)
            : []
        for (const text of texts) {
          if (firstLineStartsWithInvocation(text, name)) return true
        }
      }
      return false
    }

    function findPendingSubmission(pending, line) {
      if (!Array.isArray(pending)) return null
      for (const entry of pending) {
        if (entry !== null && typeof entry === 'object' && entry.text === line) return entry
      }
      return null
    }

    function pendingHasQueuedInvocation(pending, name) {
      if (!Array.isArray(pending)) return false
      for (const entry of pending) {
        if (entry === null || typeof entry !== 'object') continue
        if (entry.placement !== 'queued' && entry.placement !== 'steering') continue
        if (firstLineStartsWithInvocation(entry.text, name)) return true
      }
      return false
    }

    function InitialCatalog() {
      return { status: 'loading', skills: [], pins: [], connected: true }
    }

    function Skeleton({ t }) {
      return h('div', {
        className: 'sks-grid',
        role: 'status',
        'aria-label': t('loading'),
      }, [0, 1, 2, 3].map(index => h('div', {
        key: index,
        className: 'sks-skeleton',
        'aria-hidden': 'true',
      },
      h('span', { className: 'sks-skeleton-line' }),
      h('span', { className: 'sks-skeleton-line' }),
      h('span', { className: 'sks-skeleton-line' }))))
    }

    function StatePanel({ tone = 'neutral', Glyph = SkillsGlyph, title, body, children }) {
      return h('div', {
        className: 'sks-state',
        'data-tone': tone,
        role: tone === 'error' ? 'alert' : 'status',
      },
        h('span', { className: 'sks-state-icon', 'aria-hidden': 'true' },
          h(Glyph, { size: 22 })),
        h('h2', { className: 'sks-state-title' }, title),
        body ? h('p', { className: 'sks-state-body' }, body) : null,
        children ? h('div', { className: 'sks-actions' }, children) : null)
    }

    function SkillCard({
      skill,
      position,
      t,
      busy,
      invoking,
      pinned,
      pinPending,
      categoryPending,
      onInvoke,
      onTogglePin,
      onCategoryChange,
      hintId,
    }) {
      const description = skill.description || skill.whenToUse || t('skill.noDescription')
      return h('li', {
        className: 'sks-item',
        'data-pinned': pinned ? 'true' : 'false',
      },
        h('div', { className: 'sks-card-wrap' },
          h('button', {
            type: 'button',
            className: 'sks-card',
            'aria-disabled': busy ? 'true' : 'false',
            'data-skill-name': skill.name,
            'data-invoking': invoking ? 'true' : 'false',
            'aria-describedby': hintId,
            title: t('skill.invokeHint', { name: skill.name }),
            onClick: () => onInvoke(skill),
          },
          h('span', { className: 'sks-index', 'aria-hidden': 'true' },
            String(position + 1).padStart(2, '0')),
          h('span', { className: 'sks-main' },
            h('span', { className: 'sks-card-head' },
              h('span', { className: 'sks-name' }, skill.name),
              skill.modelInvocable === false
                ? h('span', { className: 'sks-tag' }, t('badge.manualOnly'))
                : null),
            h('span', { className: 'sks-desc' }, description)),
          h('span', {
            className: 'sks-go',
            'data-spin': invoking ? 'true' : 'false',
            'aria-hidden': 'true',
          }, invoking ? h(RefreshGlyph, { size: 14 }) : h(ArrowGlyph, { size: 16 }))),
          h('div', { className: 'sks-side' },
            h(PinButton, {
              t,
              name: skill.name,
              pinned: pinned === true,
              pending: pinPending === true,
              className: 'sks-pin',
              onClick: () => onTogglePin(skill),
            }),
            h('div', { className: 'sks-cat-control' },
              h('span', { className: 'sks-cat-label' }, t('category.label')),
              h(CategorySelect, {
                t,
                name: skill.name,
                value: skill.category,
                pending: categoryPending === true,
                className: 'sks-cat-select',
                onChange: next => onCategoryChange(skill, next),
              })))))
    }

    function SkillShelfPanel({
      t,
      sessionId,
      useInput,
      useSession,
      inputActions,
      useTabInfo,
      readCatalog,
      setPin,
      setCategory,
    }) {
      const headingId = useId()
      const hintId = useId()
      const tabInfo = useTabInfo()
      const tab = tabInfo.tab
      const visible = tab.visible === true

      const phase = useInput(state => state.phase)
      const draft = useInput(state => state.draft)
      const attachmentCount = useInput(state => state.attachmentIds.length)
      const occurrences = useInput(state => state.occurrences)
      const queue = useInput(state => state.queue)
      const pendingSubmissions = useSession(state => state.pendingSubmissions)
      const hasReferences = Array.isArray(occurrences) && occurrences.length > 0

      const [catalog, setCatalog] = useState(InitialCatalog)
      const [query, setQuery] = useState('')
      const [refreshEpoch, setRefreshEpoch] = useState(0)
      const [invocation, setInvocation] = useState(null)
      const [feedback, setFeedback] = useState(null)
      const [isChecking, setIsChecking] = useState(true)
      const [pinPending, setPinPending] = useState({})
      const [categoryFilter, setCategoryFilter] = useState('all')
      const [categoryPending, setCategoryPending] = useState({})
      const [sortMode, changeSortMode] = useSortMode()

      const pendingRef = useRef(false)
      const feedbackTimer = useRef(null)
      const readCatalogRef = useRef(readCatalog)
      const setPinRef = useRef(setPin)
      const setCategoryRef = useRef(setCategory)
      const searchRef = useRef(null)
      const refreshRef = useRef(null)
      const queueRef = useRef(queue)
      const pendingSubmissionsRef = useRef(pendingSubmissions)
      const pinPendingRef = useRef(new Set())
      const pinControllersRef = useRef(new Set())
      const categoryPendingRef = useRef(new Set())
      const categoryControllersRef = useRef(new Set())
      readCatalogRef.current = readCatalog
      setPinRef.current = setPin
      setCategoryRef.current = setCategory
      queueRef.current = queue
      pendingSubmissionsRef.current = pendingSubmissions

      const reload = useCallback(() => {
        setRefreshEpoch(value => value + 1)
      }, [])

      const retry = useCallback(() => {
        reload()
        if (refreshRef.current !== null) refreshRef.current.focus()
      }, [reload])

      const clearQuery = useCallback(() => {
        if (searchRef.current !== null) searchRef.current.focus()
        setQuery('')
      }, [])

      const clearFilters = useCallback(() => {
        setQuery('')
        setCategoryFilter('all')
        if (searchRef.current !== null) searchRef.current.focus()
      }, [])

      const showFeedback = useCallback((next, lifetime) => {
        if (feedbackTimer.current !== null) {
          clearTimeout(feedbackTimer.current)
          feedbackTimer.current = null
        }
        setFeedback(next)
        if (lifetime !== undefined && lifetime > 0) {
          feedbackTimer.current = setTimeout(() => {
            feedbackTimer.current = null
            setFeedback(null)
          }, lifetime)
        }
      }, [])

      useEffect(() => () => {
        if (feedbackTimer.current !== null) clearTimeout(feedbackTimer.current)
        for (const controller of pinControllersRef.current) controller.abort()
        pinControllersRef.current.clear()
        for (const controller of categoryControllersRef.current) controller.abort()
        categoryControllersRef.current.clear()
      }, [])

      useEffect(() => tab.actions.bindCommands({ refresh: reload }), [tab.actions, reload])

      useEffect(() => {
        // A hidden shelf must not keep a long-poll alive. For an ordinary
        // inactive tab this effect is unmounted anyway; session-kept views may
        // stay mounted while collapsed, and this guard covers that case.
        if (!visible) return undefined
        const controller = new AbortController()
        const signal = controller.signal
        let cancelled = false
        let revision

        setIsChecking(true)
        setCatalog(previous => previous.status === 'ready'
          ? previous
          : { ...previous, status: 'loading', connected: true })

        const load = async () => {
          while (!cancelled && !signal.aborted) {
            try {
              const request = revision === undefined ? {} : { since: revision }
              const result = await readCatalogRef.current(request, signal)
              if (cancelled || signal.aborted) return
              if (isValidCatalogResult(result)) {
                revision = result.value.revision
                setIsChecking(false)
                setCatalog({
                  status: 'ready',
                  skills: cleanSkills(result.value.skills),
                  pins: cleanPins(result.value.pins),
                  connected: true,
                })
                continue
              }
              const detail = result && result.ok === false && result.error
                && typeof result.error.message === 'string'
                ? result.error.message
                : 'catalog read failed'
              throw new Error(detail)
            } catch {
              if (cancelled || signal.aborted) return
              setIsChecking(false)
              setCatalog(previous => previous.status === 'ready'
                ? { ...previous, connected: false }
                : { ...previous, status: 'error', connected: false })
              revision = undefined
              await pause(RETRY_MS, signal)
            }
          }
        }

        void load()
        return () => {
          cancelled = true
          controller.abort()
        }
      }, [sessionId, refreshEpoch, visible])

      useEffect(() => {
        if (invocation === null) return
        const name = invocation.name
        const pendingMatch = findPendingSubmission(pendingSubmissions, invocation.line)
        const queuedNow = pendingHasQueuedInvocation(pendingSubmissions, name)
          || queueHasInvocation(queue, name)

        if (invocation.status === 'submitting') {
          if (phase !== 'plain') return
          if (draft === invocation.line) {
            pendingRef.current = false
            setInvocation(null)
            showFeedback({
              tone: 'error',
              text: t('feedback.notSubmitted', { name }),
            }, 6000)
            return
          }
          if (pendingMatch !== null) {
            if (pendingMatch.placement === 'queued' || pendingMatch.placement === 'steering') {
              setInvocation({ ...invocation, status: 'queued' })
              showFeedback({
                tone: 'info',
                text: t('feedback.queued', { name }),
              })
              return
            }
            pendingRef.current = false
            setInvocation(null)
            showFeedback({
              tone: 'success',
              text: t('feedback.accepted', { name }),
            }, 5000)
            return
          }
          if (queuedNow) {
            setInvocation({ ...invocation, status: 'queued' })
            showFeedback({
              tone: 'info',
              text: t('feedback.queued', { name }),
            })
            return
          }
          // Host acceptance is confirmed by SessionSnapshot.pendingSubmissions
          // (or by the real queue projection), not by our first synchronous
          // return. Until either arrives, keep the card locked. This timeout
          // only produces a deliberately neutral "unconfirmed" notice; it
          // never claims the skill has started.
          const timer = setTimeout(() => {
            if (pendingHasQueuedInvocation(pendingSubmissionsRef.current, name)
              || queueHasInvocation(queueRef.current, name)) {
              setInvocation({ ...invocation, status: 'queued' })
              showFeedback({
                tone: 'info',
                text: t('feedback.queued', { name }),
              })
              return
            }
            pendingRef.current = false
            setInvocation(null)
            showFeedback({
              tone: 'info',
              text: t('feedback.unconfirmed', { name }),
            }, 6000)
          }, CONFIRM_FALLBACK_MS)
          return () => clearTimeout(timer)
        }

        if (invocation.status === 'queued' && !queuedNow) {
          // The queue can shrink because the message started, was edited, or
          // was discarded. None of those is proof of "started", so report
          // only the observable fact after one settling beat.
          const timer = setTimeout(() => {
            if (pendingHasQueuedInvocation(pendingSubmissionsRef.current, name)
              || queueHasInvocation(queueRef.current, name)) return
            pendingRef.current = false
            setInvocation(null)
            showFeedback({
              tone: 'info',
              text: t('feedback.queueCleared', { name }),
            }, 5000)
          }, QUEUE_SETTLE_MS)
          return () => clearTimeout(timer)
        }
      }, [invocation, phase, draft, queue, pendingSubmissions, showFeedback, t])

      const total = catalog.skills.length
      const normalizedQuery = query.trim().toLowerCase()
      const rows = useMemo(() => {
        let filtered = catalog.skills
        if (normalizedQuery !== '') {
          filtered = filtered.filter(skill =>
            `${skill.name}\n${skill.description}\n${skill.whenToUse}`
              .toLowerCase().includes(normalizedQuery))
        }
        if (categoryFilter !== 'all') {
          filtered = filtered.filter(skill => matchesCategory(skill, categoryFilter))
        }
        return sortSkills(filtered, catalog.pins, sortMode)
      }, [catalog.skills, catalog.pins, normalizedQuery, categoryFilter, sortMode])

      const queuedSkillName = useMemo(() => {
        for (const skill of catalog.skills) {
          if (queueHasInvocation(queue, skill.name)
            || pendingHasQueuedInvocation(pendingSubmissions, skill.name)) {
            return skill.name
          }
        }
        return null
      }, [catalog.skills, queue, pendingSubmissions])
      const queuedElsewhere = invocation === null && queuedSkillName !== null
      const offline = catalog.status === 'ready' && catalog.connected === false
      const busy = phase !== 'plain' || invocation !== null || queuedElsewhere || offline
      const activeSkillName = invocation !== null ? invocation.name : queuedSkillName

      let countText = ''
      if (catalog.status === 'ready') {
        countText = normalizedQuery === '' && categoryFilter === 'all'
          ? t('count.available', { count: total })
          : t('count.filtered', { shown: rows.length, total })
      }

      let hint
      if (phase !== 'plain') hint = t('hint.busy')
      else if (invocation !== null) hint = t('hint.pending')
      else if (queuedElsewhere) hint = t('hint.queuedOther', { name: queuedSkillName })
      else if (offline) hint = t('hint.offline')
      else if (hasReferences) hint = t('hint.references')
      else if (draft.trim() !== '' && attachmentCount > 0) hint = t('hint.both')
      else if (draft.trim() !== '') hint = t('hint.draft')
      else if (attachmentCount > 0) hint = t('hint.attachments')
      else hint = t('hint.empty')

      const togglePin = async (skill) => {
        const name = skill.name
        if (pinPendingRef.current.has(name)) return
        const wantPinned = !catalog.pins.includes(name)
        pinPendingRef.current.add(name)
        setPinPending(previous => ({ ...previous, [name]: true }))
        const controller = new AbortController()
        pinControllersRef.current.add(controller)
        try {
          const result = await setPinRef.current({ name, pinned: wantPinned }, controller.signal)
          if (controller.signal.aborted) return
          if (result !== null && result !== undefined && result.ok === true
            && result.value !== null && typeof result.value === 'object') {
            setCatalog(previous => ({ ...previous, pins: cleanPins(result.value.pins) }))
            return
          }
          const code = result !== null && result !== undefined && result.error
            ? result.error.code
            : ''
          showFeedback({
            tone: 'error',
            text: t(code === 'available-skills/persist-failed' ? 'pin.errorSave' : 'pin.error'),
          }, 5000)
        } catch {
          if (!controller.signal.aborted) {
            showFeedback({ tone: 'error', text: t('pin.error') }, 5000)
          }
        } finally {
          pinPendingRef.current.delete(name)
          pinControllersRef.current.delete(controller)
          if (!controller.signal.aborted) {
            setPinPending(previous => {
              if (previous[name] !== true) return previous
              const next = { ...previous }
              delete next[name]
              return next
            })
          }
        }
      }

      const changeCategory = async (skill, nextCategory) => {
        const name = skill.name
        if (categoryPendingRef.current.has(name)) return
        const category = nextCategory === null || nextCategory === undefined
          ? null
          : normalizeCategory(nextCategory) || null
        const current = normalizeCategory(skill.category) || null
        if (category === current) return

        categoryPendingRef.current.add(name)
        setCategoryPending(previous => ({ ...previous, [name]: true }))
        const controller = new AbortController()
        categoryControllersRef.current.add(controller)
        try {
          const result = await setCategoryRef.current({ name, category }, controller.signal)
          if (controller.signal.aborted) return
          if (result !== null && result !== undefined && result.ok === true
            && result.value !== null && typeof result.value === 'object') {
            const committed = result.value.category === null
              ? ''
              : normalizeCategory(result.value.category)
            setCatalog(previous => ({
              ...previous,
              skills: previous.skills.map(item => item.name === name
                ? { ...item, category: committed }
                : item),
            }))
            return
          }
          const code = result !== null && result !== undefined && result.error
            ? result.error.code
            : ''
          showFeedback({
            tone: 'error',
            text: t(code === 'available-skills/persist-failed' ? 'category.errorSave' : 'category.error'),
          }, 5000)
        } catch {
          if (!controller.signal.aborted) {
            showFeedback({ tone: 'error', text: t('category.error') }, 5000)
          }
        } finally {
          categoryPendingRef.current.delete(name)
          categoryControllersRef.current.delete(controller)
          if (!controller.signal.aborted) {
            setCategoryPending(previous => {
              if (previous[name] !== true) return previous
              const next = { ...previous }
              delete next[name]
              return next
            })
          }
        }
      }

      const invoke = (skill) => {
        if (pendingRef.current) return
        if (offline) {
          showFeedback({ tone: 'error', text: t('feedback.offline') }, 4000)
          return
        }
        if (phase !== 'plain') {
          showFeedback({ tone: 'error', text: t('feedback.failed') }, 4000)
          return
        }
        if (hasReferences) {
          showFeedback({ tone: 'error', text: t('feedback.references') }, 6500)
          return
        }
        if (invocation !== null || queuedElsewhere) return
        const current = catalog.skills.find(item => item.name === skill.name)
        if (current === undefined) {
          showFeedback({ tone: 'error', text: t('feedback.missing') }, 4000)
          reload()
          return
        }

        const line = makeInvocationLine(current.name, draft)
        pendingRef.current = true
        setInvocation({ name: current.name, line, status: 'submitting' })
        try {
          inputActions.setDraft(line)
          inputActions.submit()
          showFeedback({
            tone: 'info',
            text: t('feedback.submitting', { name: current.name }),
          })
        } catch (error) {
          pendingRef.current = false
          setInvocation(null)
          try { inputActions.setDraft(draft) } catch {}
          const message = error instanceof Error ? error.message : String(error)
          showFeedback({
            tone: 'error',
            text: t('feedback.failedWith', { name: current.name, message }),
          }, 6000)
          return
        }
      }

      const notices = []
      if (feedback !== null) {
        notices.push(h('div', {
          key: 'feedback',
          className: 'sks-notice',
          'data-tone': feedback.tone,
          role: feedback.tone === 'error' ? 'alert' : 'status',
          'aria-live': feedback.tone === 'error' ? 'assertive' : 'polite',
        },
        h('span', { className: 'sks-notice-icon', 'aria-hidden': 'true' },
          feedback.tone === 'success'
            ? h(CheckGlyph, { size: 15 })
            : feedback.tone === 'error'
              ? h(NoticeGlyph, { size: 15 })
              : h(InfoGlyph, { size: 15 })),
        h('span', null, feedback.text)))
      }
      if (catalog.status === 'ready' && catalog.connected === false) {
        notices.push(h('div', {
          key: 'stale',
          className: 'sks-notice',
          'data-tone': 'warn',
          role: 'status',
        },
        h('span', { className: 'sks-notice-icon', 'aria-hidden': 'true' }, h(NoticeGlyph, { size: 15 })),
        h('span', null, t('stale.body'))))
      }

      let body
      if (catalog.status === 'loading') {
        body = h(Skeleton, { t })
      } else if (catalog.status === 'error') {
        body = h(StatePanel, {
          tone: 'error',
          Glyph: NoticeGlyph,
          title: t('error.title'),
          body: t('error.body'),
        }, h('button', { type: 'button', className: 'sks-button', onClick: retry }, t('error.retry')))
      } else if (total === 0) {
        body = h(StatePanel, {
          Glyph: SkillsGlyph,
          title: t('empty.title'),
          body: t('empty.body'),
        })
      } else if (rows.length === 0) {
        body = h(StatePanel, {
          Glyph: SearchGlyph,
          title: normalizedQuery !== '' ? t('filterEmpty.title') : t('category.emptyTitle'),
          body: normalizedQuery !== ''
            ? t('filterEmpty.body', { count: total })
            : t('category.emptyBody'),
        }, h('button', {
          type: 'button',
          className: 'sks-button',
          onClick: clearFilters,
        }, normalizedQuery !== '' ? t('filterEmpty.clear') : t('category.emptyClear')))
      } else {
        body = h('ul', { className: 'sks-grid', 'aria-label': t('list.label') },
          rows.map((skill, position) => h(SkillCard, {
            key: skill.name,
            skill,
            position,
            t,
            busy,
            invoking: activeSkillName === skill.name,
            pinned: catalog.pins.includes(skill.name),
            pinPending: pinPending[skill.name] === true,
            categoryPending: categoryPending[skill.name] === true,
            onInvoke: invoke,
            onTogglePin: togglePin,
            onCategoryChange: changeCategory,
            hintId,
          })))
      }

      return h('section', {
        className: 'sks-root',
        'aria-labelledby': headingId,
        'aria-busy': catalog.status === 'loading' || isChecking ? 'true' : 'false',
        'data-session-skill-shelf': '',
      },
      h('style', { 'data-session-skill-shelf-styles': 'true' }, CSS),
      h('span', {
        className: 'sks-sr',
        role: 'status',
        'aria-live': 'polite',
      }, catalog.status === 'ready' && isChecking ? t('refreshing') : ''),
      h('div', { className: 'sks-shell' },
        h('div', { className: 'sks-top' },
          h('header', { className: 'sks-header' },
            h('div', { className: 'sks-kicker' },
              h('span', { className: 'sks-kicker-icon' }, h(SkillsGlyph, { size: 15 })),
              h('span', { className: 'sks-eyebrow' }, t('eyebrow')),
              countText === '' ? null : h('span', {
                className: 'sks-count',
                role: 'status',
                'aria-live': 'polite',
                'aria-atomic': 'true',
              }, countText)),
            h('h1', { id: headingId, className: 'sks-title' }, t('title')),
            h('p', { className: 'sks-subtitle' }, t('subtitle'))),
          h('div', { className: 'sks-tools' },
            h('div', { className: 'sks-search' },
              h('span', { className: 'sks-search-icon' }, h(SearchGlyph, { size: 15 })),
              h('input', {
                ref: searchRef,
                className: 'sks-input',
                type: 'search',
                value: query,
                autoComplete: 'off',
                spellCheck: false,
                placeholder: t('search.placeholder'),
                'aria-label': t('search.label'),
                onChange: event => setQuery(event.currentTarget.value),
                onKeyDown: event => {
                  if (event.key === 'Escape' && query !== '') {
                    event.preventDefault()
                    setQuery('')
                  }
                },
              }),
              query === '' ? null : h('button', {
                type: 'button',
                className: 'sks-clear',
                'aria-label': t('search.clear'),
                title: t('search.clear'),
                onClick: clearQuery,
              }, h(CloseGlyph, { size: 14 }))),
            h('span', { className: 'sks-sort-wrap' },
              h('select', {
                className: 'sks-sort',
                value: sortMode,
                'aria-label': t('sort.label'),
                title: t('sort.label'),
                onChange: event => changeSortMode(event.currentTarget.value),
              },
              h('option', { value: 'default' }, t('sort.default')),
              h('option', { value: 'name-asc' }, t('sort.nameAsc')),
              h('option', { value: 'name-desc' }, t('sort.nameDesc'))),
              h('span', { className: 'sks-sort-chevron', 'aria-hidden': 'true' },
                h(ChevronGlyph, { size: 12 }))),
            h('button', {
              ref: refreshRef,
              type: 'button',
              className: 'sks-refresh',
              'aria-label': t('refresh'),
              title: t('refresh'),
              'aria-busy': isChecking ? 'true' : 'false',
              'data-refreshing': catalog.status === 'loading' || isChecking ? 'true' : 'false',
              onClick: reload,
            }, h(RefreshGlyph, { size: 16 }))),
          catalog.status === 'ready' && total > 0
            ? h(CategoryFilter, {
                t,
                skills: catalog.skills,
                value: categoryFilter,
                onChange: setCategoryFilter,
                className: 'sks-cat-filter',
              })
            : null,
          h('p', { id: hintId, className: 'sks-hint' }, hint),
          notices.length === 0 ? null : h('div', null, notices)),
        h('div', { className: 'sks-body' }, body),
        h('footer', { className: 'sks-footer' }, t('footer.note'))))
    }

    function toggleErrorMessage(t, code) {
      if (code === 'available-skills/not-found') return t('toggle.errorMissing')
      if (code === 'available-skills/persist-failed') return t('toggle.errorSave')
      if (code === 'available-skills/forbidden') return t('toggle.errorForbidden')
      if (code === 'available-skills/bad-request') return t('toggle.errorInvalid')
      return t('toggle.error')
    }

    function GlobalSkillCard({
      skill,
      t,
      onToggle,
      pending,
      error,
      pinned,
      pinPending,
      categoryPending,
      onTogglePin,
      onCategoryChange,
    }) {
      const name = String(skill.name ?? '')
      const enabled = skill.enabled !== false
      const description = typeof skill.description === 'string' && skill.description.trim() !== ''
        ? skill.description.trim()
        : t('skill.noDescription')
      const provider = typeof skill.provider === 'string' ? skill.provider : ''
      const source = typeof skill.source === 'string' ? skill.source : ''
      const sourceLabel = source === ''
        ? t('source.unknown')
        : KNOWN_SOURCES.has(source) ? t('source.' + source) : source

      const badges = []
      if (skill.modelInvocable === true) {
        badges.push(h('span', {
          key: 'auto',
          className: 'askp-badge askp-badge-auto',
          title: t('invoke.autoHint'),
        }, t('invoke.auto')))
      }
      if (skill.userInvocable === true) {
        badges.push(h('span', {
          key: 'manual',
          className: 'askp-badge askp-badge-manual',
          title: t('invoke.manualHint', { name }),
        }, t('invoke.manual', { name })))
      }
      if (badges.length === 0) {
        badges.push(h('span', {
          key: 'none',
          className: 'askp-badge askp-badge-none',
          title: t('invoke.noneHint'),
        }, t('invoke.none')))
      }

      return h('li', {
        className: 'askp-row',
        'data-skill-name': name,
        'data-enabled': enabled ? 'true' : 'false',
        'data-pinned': pinned ? 'true' : 'false',
      },
        h('div', { className: 'askp-row-identity' },
          h('h2', { className: 'askp-name' }, name),
          h('div', { className: 'askp-badges' }, badges)),
        h('div', { className: 'askp-row-detail' },
          h('p', { className: 'askp-description' }, description),
          h('div', { className: 'askp-meta' },
            h('span', { className: 'askp-meta-item' },
              h('span', { className: 'askp-meta-label' }, t('meta.source')),
              h('span', { className: 'askp-source' }, sourceLabel)),
            provider === '' ? null : h('span', { className: 'askp-meta-dot', 'aria-hidden': 'true' }),
            provider === '' ? null : h('span', { className: 'askp-meta-item' },
              h('span', { className: 'askp-meta-label' }, t('meta.provider')),
              h('span', { className: 'askp-provider' }, provider)),
            h('span', { className: 'askp-meta-dot', 'aria-hidden': 'true' }),
            h('label', { className: 'askp-meta-item askp-cat-meta' },
              h('span', { className: 'askp-meta-label' }, t('category.label')),
              h(CategorySelect, {
                t,
                name,
                value: skill.category,
                pending: categoryPending === true,
                onChange: next => onCategoryChange(skill, next),
              })))),
        h('div', { className: 'askp-row-control' },
          h(PinButton, {
            t,
            name,
            pinned: pinned === true,
            pending: pinPending === true,
            className: 'askp-pin',
            onClick: () => onTogglePin(skill),
          }),
          h('span', { className: 'askp-switch-state' }, t(enabled ? 'toggle.on' : 'toggle.off')),
          h('button', {
            type: 'button',
            role: 'switch',
            className: 'askp-switch',
            'aria-checked': enabled,
            'aria-label': t('toggle.label', { name }),
            'aria-busy': pending ? 'true' : 'false',
            title: t(enabled ? 'toggle.hintOn' : 'toggle.hintOff'),
            disabled: pending === true,
            'data-skill-name': name,
            onClick: () => { onToggle(skill) },
          }, h('span', { className: 'askp-switch-track' },
            h('span', { className: 'askp-switch-thumb', 'aria-hidden': 'true' }))),
          error ? h('span', { className: 'askp-switch-error', role: 'alert' }, error) : null))
    }

    function GlobalSkillPanel({ t, readCatalog, setEnabled, setPin, setCategory }) {
      const [catalog, setCatalog] = React.useState({
        status: 'loading',
        skills: [],
        pins: [],
        complete: true,
        connected: true,
      })
      const [pending, setPending] = React.useState({})
      const [errors, setErrors] = React.useState({})
      const [pinPending, setPinPending] = React.useState({})
      const [categoryFilter, setCategoryFilter] = React.useState('all')
      const [categoryPending, setCategoryPending] = React.useState({})
      const [sortMode, changeSortMode] = useSortMode()
      const readCatalogRef = React.useRef(readCatalog)
      readCatalogRef.current = readCatalog
      const setEnabledRef = React.useRef(setEnabled)
      setEnabledRef.current = setEnabled
      const setPinRef = React.useRef(setPin)
      setPinRef.current = setPin
      const setCategoryRef = React.useRef(setCategory)
      setCategoryRef.current = setCategory
      const pendingRef = React.useRef(new Set())
      const writesRef = React.useRef(new Map())
      const pinPendingRef = React.useRef(new Set())
      const pinWritesRef = React.useRef(new Map())
      const categoryPendingRef = React.useRef(new Set())
      const categoryWritesRef = React.useRef(new Map())

      React.useEffect(() => () => {
        for (const controller of writesRef.current.values()) controller.abort()
        writesRef.current.clear()
        pendingRef.current.clear()
        for (const controller of pinWritesRef.current.values()) controller.abort()
        pinWritesRef.current.clear()
        pinPendingRef.current.clear()
        for (const controller of categoryWritesRef.current.values()) controller.abort()
        categoryWritesRef.current.clear()
        categoryPendingRef.current.clear()
      }, [])

      React.useEffect(() => {
        const controller = new AbortController()
        let cancelled = false
        let revision

        const load = async () => {
          while (!controller.signal.aborted && !cancelled) {
            try {
              const request = revision === undefined ? {} : { since: revision }
              const result = await readCatalogRef.current(request, controller.signal)
              if (controller.signal.aborted || cancelled) return
              if (isValidCatalogResult(result)) {
                const value = result.value
                revision = value.revision
                setCatalog({
                  status: 'ready',
                  skills: value.skills.map(skill => ({
                    ...skill,
                    enabled: skill.enabled !== false,
                    category: normalizeCategory(skill.category),
                  })),
                  pins: cleanPins(value.pins),
                  complete: value.complete !== false,
                  connected: true,
                })
                continue
              }
              const detail = result && result.ok === false && result.error
                ? result.error.message
                : 'catalog read failed'
              throw new Error(detail)
            } catch {
              if (controller.signal.aborted || cancelled) return
              setCatalog(previous => ({
                ...previous,
                status: previous.status === 'ready' ? 'ready' : 'error',
                connected: false,
              }))
              // Reconnect with a fresh snapshot instead of resuming an old wait.
              revision = undefined
              await pause(1500, controller.signal)
            }
          }
        }

        void load()
        return () => {
          cancelled = true
          controller.abort()
        }
      }, [])

      const onToggle = (skill) => {
        const name = String(skill.name ?? '')
        if (name === '' || pendingRef.current.has(name)) return

        const nextEnabled = skill.enabled === false
        pendingRef.current.add(name)
        setPending(previous => ({ ...previous, [name]: true }))
        setErrors(previous => {
          if (previous[name] === undefined) return previous
          const next = { ...previous }
          delete next[name]
          return next
        })

        const controller = new AbortController()
        writesRef.current.set(name, controller)
        void (async () => {
          try {
            const result = await setEnabledRef.current({ name, enabled: nextEnabled }, controller.signal)
            if (controller.signal.aborted) return
            if (result && result.ok === true) {
              const committed = result.value && typeof result.value.enabled === 'boolean'
                ? result.value.enabled
                : nextEnabled
              setCatalog(previous => previous.status === 'ready'
                ? {
                    ...previous,
                    skills: previous.skills.map(item => item.name === name
                      ? { ...item, enabled: committed }
                      : item),
                  }
                : previous)
            } else {
              const code = result && result.ok === false && result.error
                && typeof result.error.code === 'string'
                ? result.error.code
                : ''
              setErrors(previous => ({ ...previous, [name]: toggleErrorMessage(t, code) }))
            }
          } catch {
            if (controller.signal.aborted) return
            setErrors(previous => ({ ...previous, [name]: toggleErrorMessage(t, '') }))
          } finally {
            if (writesRef.current.get(name) === controller) writesRef.current.delete(name)
            pendingRef.current.delete(name)
            if (!controller.signal.aborted) {
              setPending(previous => {
                if (previous[name] !== true) return previous
                const next = { ...previous }
                delete next[name]
                return next
              })
            }
          }
        })()
      }

      const onTogglePin = (skill) => {
        const name = String(skill.name ?? '')
        if (name === '' || pinPendingRef.current.has(name)) return

        const nextPinned = !catalog.pins.includes(name)
        pinPendingRef.current.add(name)
        setPinPending(previous => ({ ...previous, [name]: true }))
        setErrors(previous => {
          if (previous[name] === undefined) return previous
          const next = { ...previous }
          delete next[name]
          return next
        })

        const controller = new AbortController()
        pinWritesRef.current.set(name, controller)
        void (async () => {
          try {
            const result = await setPinRef.current(
              { name, pinned: nextPinned },
              controller.signal,
            )
            if (controller.signal.aborted) return
            if (result && result.ok === true) {
              setCatalog(previous => {
                const pins = result.value && Array.isArray(result.value.pins)
                  ? cleanPins(result.value.pins)
                  : nextPinned
                    ? [name, ...previous.pins.filter(item => item !== name)]
                    : previous.pins.filter(item => item !== name)
                return previous.status === 'ready' ? { ...previous, pins } : previous
              })
            } else {
              const code = result && result.ok === false && result.error
                && typeof result.error.code === 'string'
                ? result.error.code
                : ''
              setErrors(previous => ({
                ...previous,
                [name]: t(code === 'available-skills/persist-failed'
                  ? 'pin.errorSave'
                  : 'pin.error'),
              }))
            }
          } catch {
            if (controller.signal.aborted) return
            setErrors(previous => ({ ...previous, [name]: t('pin.error') }))
          } finally {
            if (pinWritesRef.current.get(name) === controller) pinWritesRef.current.delete(name)
            pinPendingRef.current.delete(name)
            if (!controller.signal.aborted) {
              setPinPending(previous => {
                if (previous[name] !== true) return previous
                const next = { ...previous }
                delete next[name]
                return next
              })
            }
          }
        })()
      }

      const onCategoryChange = (skill, nextCategory) => {
        const name = String(skill.name ?? '')
        if (name === '' || categoryPendingRef.current.has(name)) return
        const category = nextCategory === null || nextCategory === undefined
          ? null
          : normalizeCategory(nextCategory) || null
        const current = normalizeCategory(skill.category) || null
        if (category === current) return

        categoryPendingRef.current.add(name)
        setCategoryPending(previous => ({ ...previous, [name]: true }))
        setErrors(previous => {
          if (previous[name] === undefined) return previous
          const next = { ...previous }
          delete next[name]
          return next
        })

        const controller = new AbortController()
        categoryWritesRef.current.set(name, controller)
        void (async () => {
          try {
            const result = await setCategoryRef.current(
              { name, category },
              controller.signal,
            )
            if (controller.signal.aborted) return
            if (result && result.ok === true
              && result.value !== null && typeof result.value === 'object') {
              const committed = result.value.category === null
                ? ''
                : normalizeCategory(result.value.category)
              setCatalog(previous => previous.status === 'ready'
                ? {
                    ...previous,
                    skills: previous.skills.map(item => item.name === name
                      ? { ...item, category: committed }
                      : item),
                  }
                : previous)
            } else {
              const code = result && result.ok === false && result.error
                && typeof result.error.code === 'string'
                ? result.error.code
                : ''
              setErrors(previous => ({
                ...previous,
                [name]: t(code === 'available-skills/persist-failed'
                  ? 'category.errorSave'
                  : 'category.error'),
              }))
            }
          } catch {
            if (controller.signal.aborted) return
            setErrors(previous => ({ ...previous, [name]: t('category.error') }))
          } finally {
            if (categoryWritesRef.current.get(name) === controller) {
              categoryWritesRef.current.delete(name)
            }
            categoryPendingRef.current.delete(name)
            if (!controller.signal.aborted) {
              setCategoryPending(previous => {
                if (previous[name] !== true) return previous
                const next = { ...previous }
                delete next[name]
                return next
              })
            }
          }
        })()
      }

      const count = catalog.skills.length
      const enabledCount = catalog.skills.reduce(
        (total, skill) => total + (skill.enabled !== false ? 1 : 0),
        0,
      )
      const orderedSkills = useMemo(() => {
        const filtered = categoryFilter === 'all'
          ? catalog.skills
          : catalog.skills.filter(skill => matchesCategory(skill, categoryFilter))
        return sortSkills(filtered, catalog.pins, sortMode)
      }, [catalog.skills, catalog.pins, categoryFilter, sortMode])
      let summaryText = t('status.loading')
      let summaryTone = 'idle'
      if (catalog.status === 'ready') {
        if (catalog.connected) {
          summaryText = t('status.ready', { enabled: enabledCount, count })
          summaryTone = 'ready'
        } else {
          summaryText = t('status.retrying')
          summaryTone = 'warn'
        }
      } else if (catalog.status === 'error') {
        summaryText = t('status.retrying')
        summaryTone = 'warn'
      }

      const banners = []
      if (catalog.status === 'ready' && !catalog.connected) {
        banners.push(h('div', { key: 'reconnecting', className: 'askp-banner', role: 'status' },
          h(NoticeGlyph, { size: 16, className: 'askp-banner-icon' }),
          h('span', null, t('notice.reconnecting'))))
      }
      if (catalog.status === 'ready' && catalog.complete === false) {
        banners.push(h('div', { key: 'incomplete', className: 'askp-banner', role: 'status' },
          h(NoticeGlyph, { size: 16, className: 'askp-banner-icon' }),
          h('span', null, t('notice.incomplete'))))
      }

      let body
      if (catalog.status === 'loading') {
        body = h('div', {
          className: 'askp-skeleton',
          role: 'status',
          'aria-label': t('status.loading'),
          'data-testid': 'available-skills-loading',
        }, [0, 1, 2, 3].map(index => h('div', {
          key: index,
          className: 'askp-skeleton-row',
          'aria-hidden': 'true',
        },
        h('div', { className: 'askp-skeleton-stack' },
          h('span', { className: 'askp-skeleton-line', style: { width: '64%' } }),
          h('span', { className: 'askp-skeleton-line', style: { width: '106px', height: '20px' } })),
        h('div', { className: 'askp-skeleton-stack' },
          h('span', { className: 'askp-skeleton-line', style: { width: '94%' } }),
          h('span', { className: 'askp-skeleton-line', style: { width: '78%' } }),
          h('span', { className: 'askp-skeleton-line', style: { width: '34%', height: '9px' } })))))
      } else if (catalog.status === 'error') {
        body = h('div', { className: 'askp-empty askp-empty-error', role: 'alert' },
          h('div', { className: 'askp-empty-icon', 'aria-hidden': 'true' }, h(NoticeGlyph, { size: 26 })),
          h('h2', { className: 'askp-empty-title' }, t('error.title')),
          h('p', { className: 'askp-empty-body' }, t('error.body')))
      } else if (count === 0) {
        body = h('div', { className: 'askp-empty', role: 'status' },
          h('div', { className: 'askp-empty-icon', 'aria-hidden': 'true' }, h(SkillsGlyph, { size: 26 })),
          h('h2', { className: 'askp-empty-title' }, t('empty.title')),
          h('p', { className: 'askp-empty-body' }, t('empty.body')))
      } else if (orderedSkills.length === 0) {
        body = h('div', { className: 'askp-empty', role: 'status' },
          h('div', { className: 'askp-empty-icon', 'aria-hidden': 'true' }, h(SearchGlyph, { size: 26 })),
          h('h2', { className: 'askp-empty-title' }, t('category.emptyTitle')),
          h('p', { className: 'askp-empty-body' }, t('category.emptyBody')),
          h('button', {
            type: 'button',
            className: 'skhc-chip askp-category-clear',
            onClick: () => setCategoryFilter('all'),
          }, t('category.emptyClear')))
      } else {
        body = h('ul', { className: 'askp-catalog', 'aria-label': t('list.label') },
          orderedSkills.map((skill, index) => {
            const name = String(skill.name ?? index)
            return h(GlobalSkillCard, {
              key: name,
              skill,
              t,
              onToggle,
              pending: pending[name] === true,
              error: errors[name] ?? '',
              pinned: catalog.pins.includes(name),
              pinPending: pinPending[name] === true,
              categoryPending: categoryPending[name] === true,
              onTogglePin,
              onCategoryChange,
            })
          }))
      }

      return h('section', {
        className: 'askp-page',
        'aria-labelledby': 'available-skills-page-title',
        'aria-busy': catalog.status === 'loading' ? 'true' : 'false',
        'data-testid': 'available-skills-page',
      },
      h('style', { 'data-available-skills-styles': 'true' }, GLOBAL_CSS),
      h('div', { className: 'askp-scroll' },
        h('div', { className: 'askp-content' },
          h('header', { className: 'askp-header' },
            h('div', { className: 'askp-heading' },
              h('h1', { id: 'available-skills-page-title', className: 'askp-title' }, t('page.title')),
              h('p', { className: 'askp-subtitle' }, t('page.subtitle'))),
            h('div', { className: 'askp-header-actions' },
              h('label', { className: 'askp-sort' },
                h('span', { className: 'askp-sort-label' }, t('sort.label')),
                h('span', { className: 'askp-sort-wrap' },
                  h('select', {
                    className: 'askp-sort-select',
                    value: sortMode,
                    'aria-label': t('sort.label'),
                    onChange: event => changeSortMode(event.currentTarget.value),
                  },
                  h('option', { value: 'default' }, t('sort.default')),
                  h('option', { value: 'name-asc' }, t('sort.nameAsc')),
                  h('option', { value: 'name-desc' }, t('sort.nameDesc'))),
                  h('span', { className: 'askp-sort-chevron', 'aria-hidden': 'true' },
                    h(ChevronGlyph, { size: 12 })))),
              h('div', {
                className: 'askp-summary',
                role: 'status',
                'aria-live': 'polite',
                'aria-atomic': 'true',
                'data-testid': 'available-skills-count',
              },
              h('span', { className: 'askp-summary-dot', 'data-tone': summaryTone, 'aria-hidden': 'true' }),
              h('span', { className: 'askp-summary-text' }, summaryText)))),
          catalog.status === 'ready' && count > 0
            ? h(CategoryFilter, {
                t,
                skills: catalog.skills,
                value: categoryFilter,
                onChange: setCategoryFilter,
                className: 'askp-cat-filter',
              })
            : null,
          banners.length === 0 ? null : h('div', { className: 'askp-banners' }, banners),
          body,
          catalog.status === 'ready'
            ? h('p', { className: 'askp-footnote' }, t('page.footnote'))
            : null)))
    }

    function HeaderAction({ t, openShelf }) {
      return h(React.Fragment, null,
        h('style', { 'data-session-skill-shelf-styles': 'true' }, CSS),
        h('button', {
          type: 'button',
          className: 'sks-header-trigger',
          title: t('header.hint'),
          'aria-label': t('header.aria'),
          onClick: openShelf,
        },
        h('span', { className: 'sks-header-trigger-glyph', 'aria-hidden': 'true' },
          h(SkillsGlyph, { size: 16 })),
        h('span', { className: 'sks-header-label' }, t('header.label'))))
    }

    function TabTitle({ t }) {
      return h(React.Fragment, null, t('tab.title'))
    }

    return {
      inject: ['slots', 'locale', 'connection', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        const tGlobal = ctx.locale.bind(GLOBAL_NS)

        ctx.effect(
          () => ctx.locale.register(NS, { zh: ZH, en: EN }),
          'session-skill-shelf: dictionaries',
        )
        ctx.effect(
          () => ctx.locale.register(GLOBAL_NS, { zh: GLOBAL_ZH, en: GLOBAL_EN }),
          'skill-hub: global dictionaries',
        )

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: DEFINITION_ID,
          kind: KIND,
          title: () => t('tab.title'),
          guide: [{
            id: 'open',
            order: 25,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
            icon: SkillsGlyph,
          }],
        }), 'session-skill-shelf: tab type')

        const openShelf = () => {
          ctx.sidebarRight.openTab(KIND)
        }

        const setPin = (request, signal) =>
          ctx.connection.rpc.call(GLOBAL_CHANNEL, 'pin', request, signal)
        const setCategory = (request, signal) =>
          ctx.connection.rpc.call(GLOBAL_CHANNEL, 'category', request, signal)

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: DEFINITION_ID,
          locale: NS,
          inject: sessionId => ({
            readCatalog: (request, signal) =>
              ctx.connection.rpc.call(CHANNEL, 'list', { sessionId, ...request }, signal),
            setPin,
            setCategory,
          }),
        }, SkillShelfPanel))

        ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: DEFINITION_ID,
          locale: NS,
        }, TabTitle))

        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'session-skill-shelf',
          order: 30,
          locale: NS,
          inject: () => ({ openShelf }),
        }, HeaderAction))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: GLOBAL_PANEL_ID,
          locale: GLOBAL_NS,
          inject: () => ({
            readCatalog: (request, signal) =>
              ctx.connection.rpc.call(GLOBAL_CHANNEL, 'read', request, signal),
            setEnabled: (request, signal) =>
              ctx.connection.rpc.call(GLOBAL_CHANNEL, 'set', request, signal),
            setPin,
            setCategory,
          }),
        }, GlobalSkillPanel))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: GLOBAL_PANEL_ID,
          order: 30,
          locale: GLOBAL_NS,
          label: () => tGlobal('panel.label'),
        }, SkillsGlyph))
      },
    }
  },
})
