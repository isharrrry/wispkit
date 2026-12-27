/**
 * v2-editable-probe 客户端：仅测试用，验证 ideCode apiVersion 2 的
 * registerEditableDocument 在真实 DSH 页面里走通「打开→渲染→markDirty→save→revision 流转」，
 * 且不经过 Monaco / 不调用 fs.write（provider 自管内容，saveDocument 只记录参数）。
 */
window.__ModuleLoader__.load({
  id: 'v2-editable-probe',
  factory(require) {
    const React = require('react')
    const { createElement: h, useState } = React

    if (!Array.isArray(window.__v2ProbeSaveCalls)) window.__v2ProbeSaveCalls = []

    function ProbeDoc(props) {
      const [text, setText] = useState(
        props.document && props.document.content && typeof props.document.content.text === 'string'
          ? props.document.content.text
          : '',
      )
      const revision = props.document && typeof props.document.revision === 'string' ? props.document.revision : ''
      return h('div', { 'data-v2-probe': '', style: { padding: '16px', fontSize: '14px' } },
        h('div', { 'data-v2-probe-text': '' }, text),
        h('div', { 'data-v2-probe-dirty': '' }, 'dirty=' + String(props.dirty === true)),
        h('div', { 'data-v2-probe-revision': '' }, 'revision=' + revision),
        h('button', { type: 'button', 'data-v2-probe-markdirty': '', onClick: () => { setText('probe v2'); props.markDirty(true) } }, '标记脏并改内容'),
        h('button', { type: 'button', 'data-v2-probe-save': '', onClick: () => props.save() }, '保存'),
        h('button', { type: 'button', 'data-v2-probe-close': '', onClick: () => props.closeTab() }, '关闭'),
      )
    }

    return {
      inject: ['ideCode'],
      apply(ctx) {
        const api = ctx.ideCode
        ctx.effect(() => api.registerEditableDocument({
          id: 'v2editable.probe',
          label: 'Probe Editable',
          priority: 10,
          matches: (m) => typeof m.basename === 'string' && m.basename.toLowerCase().endsWith('.wprobe'),
          readDocument: async () => ({ content: { text: 'probe v1' }, revision: 'r1' }),
          renderDocument: ProbeDoc,
          saveDocument: async (m) => {
            window.__v2ProbeSaveCalls.push({ root: m.root, path: m.path, revision: m.revision })
            return { revision: 'r2' }
          },
          disposeDocument: () => { window.__v2ProbeDisposed = true },
        }))
      },
    }
  },
})
