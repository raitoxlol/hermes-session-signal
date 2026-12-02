import { atom, computed, host, SESSION_ROW_AREAS, TITLEBAR_AREAS, useValue } from '@hermes/plugin-sdk'
import { useEffect, useMemo, useRef } from 'react'
import { jsx } from 'react/jsx-runtime'

const ID = 'hermes-session-signal'
const badgeStyle = {
  display: 'inline-flex', alignItems: 'center', flexShrink: 0,
  fontSize: '.6875rem', fontWeight: 500, lineHeight: 1.45,
  whiteSpace: 'nowrap', color: 'var(--ui-accent)'
}

export function createSignalModel() {
  const rows = new Map()
  const working = atom([])
  // Last session this control opened. The focused id can match no mounted row
  // (the sidebar opens a row by its live id, row slots carry the lineage root),
  // so the cycle must not depend on the focus alone.
  let cursor = null
  return {
    working,
    update(token, sessionId, busy) {
      rows.set(token, { sessionId, busy })
      this.refresh()
    },
    remove(token) { rows.delete(token); this.refresh() },
    clear() { rows.clear(); this.refresh() },
    refresh() {
      const next = [...new Set([...rows.values()].filter(row => row.busy).map(row => row.sessionId))].sort()
      if (JSON.stringify(next) !== JSON.stringify(working.get())) working.set(next)
    },
    openNext() {
      const ids = working.get()
      if (!ids.length) return
      const focused = host.state.focusedStoredSessionId.get()
      const focusedRowMounted = [...rows.values()].some(row => row.sessionId === focused)
      const index = ids.indexOf(focusedRowMounted ? focused : cursor)
      const next = ids[(index + 1) % ids.length]
      cursor = next
      void host.openSession(next).catch(error => host.notifyError(error, 'Could not open session'))
    }
  }
}

// The SDK publishes a fresh busyBySession object on every session-state change,
// including each streamed token. Subscribing a row to the whole map would
// re-render every mounted row at stream rate; a derived flag only notifies when
// this row's own value flips.
function useBusy(runtimeId) {
  const flag = useMemo(() => computed(host.state.busyBySession, map => Boolean(map[runtimeId])), [runtimeId])
  return useValue(flag)
}

export function SignalRow({ sessionId, model }) {
  const focused = useValue(host.state.focusedStoredSessionId)
  const runtime = useValue(host.state.focusedSessionId)
  const binding = useRef({ sessionId, runtimeId: sessionId })
  const token = useRef({})
  if (binding.current.sessionId !== sessionId) binding.current = { sessionId, runtimeId: sessionId }
  // Row slots carry durable ids; the busy map carries runtime ids. Remember
  // the SDK's focused pair so a background row survives that distinction.
  if (focused === sessionId && runtime) binding.current.runtimeId = runtime
  const busy = useBusy(binding.current.runtimeId)
  useEffect(() => {
    model.update(token.current, sessionId, busy)
  }, [sessionId, busy, model])
  useEffect(() => {
    const key = token.current
    return () => model.remove(key)
  }, [model])
  return jsx('span', {
    'data-signal-session': sessionId,
    'data-signal-working': String(busy),
    'data-signal-focused': String(focused === sessionId),
    style: { ...badgeStyle, pointerEvents: 'none' },
    children: busy ? 'Working' : null
  })
}

export function SignalBar({ model }) {
  const working = useValue(model.working)
  return jsx('span', {
    'data-signal-bar': '',
    style: { display: 'inline-flex', WebkitAppRegion: 'no-drag' },
    children: working.length ? jsx('button', {
      type: 'button',
      style: { ...badgeStyle, border: 0, borderRadius: '.375rem', background: 'transparent', padding: '.25rem .5rem', cursor: 'pointer' },
      'aria-label': `${working.length} visible working ${working.length === 1 ? 'chat' : 'chats'}. Open next`,
      onClick: () => model.openNext(),
      children: `${working.length} Working`
    }) : null
  })
}

export default {
  id: ID,
  name: 'Session Signal',
  description: 'SDK-backed Working labels and navigation for visible sessions.',
  register(ctx) {
    const model = createSignalModel()
    ctx.onDispose(() => model.clear())
    ctx.register({ id: 'row', area: SESSION_ROW_AREAS.trailing, data: { render: props => jsx(SignalRow, { ...props, model }) } })
    ctx.register({ id: 'bar', area: TITLEBAR_AREAS.left, render: () => jsx(SignalBar, { model }) })
  }
}
