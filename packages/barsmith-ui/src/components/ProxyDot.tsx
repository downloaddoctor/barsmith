import { PROXY_SETUP_EVENT } from './ProxySetup'
import { ProxyIcon, probeProxy, useProxyState } from './ProxyStatus'

// Proxy status at the bottom of the right rail: an accent-coloured Wi-Fi mark while the proxy link (WebSocket) is open, a red
// searching one while it is not. Click opens the proxy window.
export function ProxyDot() {
  const state = useProxyState()
  const title = state.up
    ? 'Proxy connected (click for details)'
    : 'Connecting to the proxy: new data will not come (click for setup)'
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={() => {
        window.dispatchEvent(new Event(PROXY_SETUP_EVENT))
        probeProxy()
      }}
      className="flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-[color:var(--c-border)]"
    >
      <ProxyIcon state={state} size={20} />
    </button>
  )
}
