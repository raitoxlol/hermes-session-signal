// Mounts the plugin's real contributions with real React in jsdom.
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>')
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })

const React = await import('react')
const { createRoot } = await import('react-dom/client')

export const act = React.act
export { React }

/** Run the plugin's `register(ctx)` and collect what it contributes. */
export function loadPlugin(plugin) {
  const contributions = []
  const disposers = []
  plugin.register({
    register: contribution => contributions.push(contribution),
    onDispose: fn => disposers.push(fn)
  })
  return {
    row: contributions.find(c => c.area === 'sessionRow.trailing'),
    bar: contributions.find(c => c.area === 'titleBar.left'),
    contributions,
    dispose: () => disposers.splice(0).forEach(fn => fn())
  }
}

/** Mount nodes in a container; returns helpers to update and unmount them. */
export async function mount(build) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = async () => act(async () => root.render(build()))
  await render()
  return {
    container,
    render,
    unmount: async () => { await act(async () => root.unmount()); container.remove() }
  }
}
