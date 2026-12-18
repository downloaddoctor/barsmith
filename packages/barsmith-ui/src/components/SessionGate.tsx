import { useEffect, useState } from 'react'
import { listApis, onSessionExpired } from '@barsmith/data-adapters'
import { INTEGRATIONS_EVENT } from './AccountPanel'
import { Modal } from './Modal'

/** Asks the user to log in again when any provider rejects the stored login (expired token); the button opens Integrations. */
export function SessionGate() {
  const [ids, setIds] = useState<string[]>([])
  useEffect(() => onSessionExpired((id) => setIds((l) => (l.includes(id) ? l : [...l, id]))), [])
  if (ids.length === 0) return null
  const names = ids.map((id) => listApis().find((a) => a.id === id)?.name ?? id)
  const close = () => setIds([])
  return (
    <Modal
      title="Session expired"
      onClose={close}
      width="w-96"
      z="z-[var(--z-confirm)]"
      align="center"
      onCancel={close}
      onOk={() => {
        close()
        window.dispatchEvent(new Event(INTEGRATIONS_EVENT))
      }}
      okLabel="Log in"
      enterOk
    >
      <p className="text-sm text-[color:var(--c-fg2)]">
        {names.join(', ')} {names.length > 1 ? 'logins have' : 'login has'} expired. Log in again to
        keep trading and see your balance and positions.
      </p>
    </Modal>
  )
}
