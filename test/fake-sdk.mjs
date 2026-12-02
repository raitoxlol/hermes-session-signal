// Minimal stand-in for `@hermes/plugin-sdk`, limited to what Session Signal
// reads. Shapes follow apps/desktop/src/sdk/index.ts and
// lib/session-row-slots.ts in Hermes Agent v0.23.3:
//   - host.state.* are read-only nanostores atoms; `useValue` is `useStore`.
//   - busyBySession is keyed by RUNTIME session id.
//   - focusedStoredSessionId is the DURABLE id; focusedSessionId the runtime id.
//   - row slots receive the durable id as `sessionId`.
import { atom, computed } from 'nanostores'
import { useStore } from '@nanostores/react'

export { atom, computed }
export const useValue = useStore

export const SESSION_ROW_AREAS = { leading: 'sessionRow.leading', trailing: 'sessionRow.trailing' }
export const TITLEBAR_AREAS = { center: 'titleBar.center', left: 'titleBar.left', right: 'titleBar.right' }

export const state = {
  busyBySession: atom({}),
  focusedSessionId: atom(null),
  focusedStoredSessionId: atom(null)
}

export const calls = { openSession: [], notifyError: [] }
export const behavior = { openSession: async () => {} }

export const host = {
  state,
  openSession: (id, options) => {
    calls.openSession.push(id)
    return behavior.openSession(id, options)
  },
  notifyError: (error, title) => calls.notifyError.push({ error, title })
}

export function resetFakeSdk() {
  state.busyBySession.set({})
  state.focusedSessionId.set(null)
  state.focusedStoredSessionId.set(null)
  calls.openSession.length = 0
  calls.notifyError.length = 0
  behavior.openSession = async () => {}
}
