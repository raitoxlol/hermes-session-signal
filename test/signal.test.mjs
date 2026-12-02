import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'

import { act, loadPlugin, mount, React } from './harness.mjs'
import { calls, behavior, resetFakeSdk, state } from './fake-sdk.mjs'

const { default: plugin, createSignalModel } = await import('../desktop/plugin.js')
const h = React.createElement

// Runtime ids differ from durable ids in the real app; keep them distinct.
const rt = id => `rt-${id}`
const setBusy = async map => act(async () => state.busyBySession.set(map))
const focus = async (durable, runtime) => act(async () => {
  state.focusedStoredSessionId.set(durable)
  state.focusedSessionId.set(runtime ?? null)
})

let loaded
let mounted
const rows = ids => ids.map(id => h(React.Fragment, { key: id }, loaded.row.data.render({ sessionId: id })))
const mountRows = async (ids, { withBar = true } = {}) => {
  mounted = await mount(() => h(React.Fragment, null, withBar ? loaded.bar.render() : null, ...rows(ids)))
  return mounted
}
const badge = (m, id) => m.container.querySelector(`[data-signal-session="${id}"]`)
const bar = m => m.container.querySelector('[data-signal-bar] button')

beforeEach(() => {
  resetFakeSdk()
  loaded = loadPlugin(plugin)
})
afterEach(async () => {
  await mounted?.unmount()
  mounted = undefined
  loaded.dispose()
})

describe('registration', () => {
  test('contributes one trailing row slot and one titlebar item', () => {
    assert.equal(plugin.id, 'hermes-session-signal')
    assert.equal(loaded.contributions.length, 2)
    assert.equal(typeof loaded.row.data.render, 'function')
    assert.equal(typeof loaded.bar.render, 'function')
  })
})

describe('Working label', () => {
  test('idle rows render an empty badge and no titlebar control', async () => {
    const m = await mountRows(['a', 'b'])
    assert.equal(badge(m, 'a').textContent, '')
    assert.equal(badge(m, 'a').dataset.signalWorking, 'false')
    assert.equal(bar(m), null)
  })

  test('a focused row learns its runtime id and shows Working', async () => {
    const m = await mountRows(['a', 'b'])
    await focus('a', rt('a'))
    await setBusy({ [rt('a')]: true })
    assert.equal(badge(m, 'a').textContent, 'Working')
    assert.equal(badge(m, 'a').dataset.signalFocused, 'true')
    assert.equal(badge(m, 'b').textContent, '')
    assert.equal(bar(m).textContent, '1 Working')
  })

  test('the binding survives focus moving to another session', async () => {
    const m = await mountRows(['a', 'b'])
    await focus('a', rt('a'))
    await focus('b', rt('b'))
    await setBusy({ [rt('a')]: true })
    assert.equal(badge(m, 'a').textContent, 'Working')
    assert.equal(badge(m, 'a').dataset.signalFocused, 'false')
    assert.equal(bar(m).textContent, '1 Working')
  })

  test('the binding follows a runtime id change while the row stays focused', async () => {
    const m = await mountRows(['a'])
    await focus('a', 'rt-1')
    await focus('a', 'rt-2')
    await setBusy({ 'rt-2': true })
    assert.equal(badge(m, 'a').textContent, 'Working')
    await setBusy({ 'rt-1': true })
    assert.equal(badge(m, 'a').textContent, '')
  })

  test('completion clears the label and the titlebar control', async () => {
    const m = await mountRows(['a'])
    await focus('a', rt('a'))
    await setBusy({ [rt('a')]: true })
    assert.ok(bar(m))
    await setBusy({ [rt('a')]: false })
    assert.equal(badge(m, 'a').textContent, '')
    assert.equal(bar(m), null)
  })

  test('an unfocused row never seen focused matches only an identical id (documented limit)', async () => {
    const m = await mountRows(['a', 'b'])
    await setBusy({ [rt('b')]: true })
    assert.equal(badge(m, 'b').textContent, '')
    await setBusy({ b: true })
    assert.equal(badge(m, 'b').textContent, 'Working')
  })
})

describe('titlebar count', () => {
  test('the same session mounted twice counts once', async () => {
    const m = await mountRows(['a', 'a', 'b'])
    await focus('a', rt('a'))
    await setBusy({ [rt('a')]: true })
    assert.equal(bar(m).textContent, '1 Working')
  })

  test('unmounting a row drops it from the count', async () => {
    let ids = ['a', 'b']
    mounted = await mount(() => h(React.Fragment, null, loaded.bar.render(), ...rows(ids)))
    await focus('a', rt('a'))
    await focus('b', rt('b'))
    await setBusy({ [rt('a')]: true, [rt('b')]: true })
    assert.equal(bar(mounted).textContent, '2 Working')
    ids = ['a']
    await mounted.render()
    assert.equal(bar(mounted).textContent, '1 Working')
  })

  test('the label is singular for one chat and plural for several', async () => {
    const m = await mountRows(['a', 'b'])
    await focus('a', rt('a'))
    await focus('b', rt('b'))
    await setBusy({ [rt('a')]: true })
    assert.equal(bar(m).getAttribute('aria-label'), '1 visible working chat. Open next')
    await setBusy({ [rt('a')]: true, [rt('b')]: true })
    assert.equal(bar(m).getAttribute('aria-label'), '2 visible working chats. Open next')
  })

  test('disposing the plugin clears the model', async () => {
    const m = await mountRows(['a'])
    await focus('a', rt('a'))
    await setBusy({ [rt('a')]: true })
    assert.ok(bar(m))
    await act(async () => loaded.dispose())
    assert.equal(bar(m), null)
  })
})

describe('openNext navigation', () => {
  const startThree = async () => {
    const m = await mountRows(['a', 'b', 'c'])
    await focus('a', rt('a'))
    await focus('b', rt('b'))
    await focus('c', rt('c'))
    await setBusy({ [rt('a')]: true, [rt('b')]: true, [rt('c')]: true })
    return m
  }
  const click = async m => act(async () => bar(m).click())

  test('opens the first working session when the focused one is not working', async () => {
    const m = await mountRows(['a', 'b', 'c'])
    await focus('a', rt('a'))
    await focus('b', rt('b'))
    await focus('c', rt('c'))
    await setBusy({ [rt('a')]: true, [rt('b')]: true })
    await focus('c', rt('c'))
    await click(m)
    assert.deepEqual(calls.openSession, ['a'])
  })

  test('cycles in durable-id order and wraps', async () => {
    const m = await startThree()
    await focus('a', rt('a'))
    await click(m)
    assert.deepEqual(calls.openSession, ['b'])
    await focus('b', rt('b'))
    await click(m)
    await focus('c', rt('c'))
    await click(m)
    assert.deepEqual(calls.openSession, ['b', 'c', 'a'])
  })

  test('keeps advancing when the focused id matches no row (compressed lineage)', async () => {
    // The sidebar resumes a row by its live id while the row slot carries the
    // lineage root, so the focused id can match no mounted row.
    const m = await startThree()
    await focus('tip-of-a', rt('a'))
    await click(m)
    await click(m)
    await click(m)
    await click(m)
    assert.deepEqual(calls.openSession, ['a', 'b', 'c', 'a'])
  })

  test('restarts from the first working session when focus is on a mounted idle row', async () => {
    const m = await mountRows(['a', 'b', 'c', 'z'])
    await focus('a', rt('a'))
    await focus('b', rt('b'))
    await focus('c', rt('c'))
    await focus('z', rt('z'))
    await setBusy({ [rt('a')]: true, [rt('b')]: true, [rt('c')]: true })
    await act(async () => bar(m).click())
    await focus('z', rt('z'))
    await act(async () => bar(m).click())
    assert.deepEqual(calls.openSession, ['a', 'a'])
  })

  test('reports a rejected open through notifyError', async () => {
    const m = await startThree()
    const failure = new Error('gateway down')
    behavior.openSession = async () => { throw failure }
    await click(m)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    assert.deepEqual(calls.notifyError, [{ error: failure, title: 'Could not open session' }])
  })

  test('does nothing without working sessions', () => {
    const model = createSignalModel()
    model.openNext()
    assert.deepEqual(calls.openSession, [])
  })
})

describe('render cost', () => {
  test('rows do not re-render when only unrelated sessions change busy state', async () => {
    const commits = {}
    const profiled = id => h(React.Profiler, { id, onRender: () => { commits[id] = (commits[id] ?? 0) + 1 } },
      loaded.row.data.render({ sessionId: id }))
    mounted = await mount(() => h(React.Fragment, null, profiled('a'), profiled('b')))
    await focus('a', rt('a'))
    await focus('b', rt('b'))
    const before = { ...commits }
    // The SDK publishes a fresh busyBySession object on every session-state
    // change, including each streamed token of a background turn.
    for (let i = 0; i < 25; i++) await setBusy({ [rt('other')]: true, [`noise-${i}`]: false })
    assert.deepEqual(commits, before)
    await setBusy({ [rt('a')]: true })
    assert.equal(commits.a, before.a + 1)
    assert.equal(commits.b, before.b)
  })
})
