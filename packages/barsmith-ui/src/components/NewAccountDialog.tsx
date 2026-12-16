import { Icon } from './Icon'
import { Modal } from './Modal'
import { ProviderIcon } from './ProviderIcon'
import { BROKER_NAMES } from '../trading/trading'

export const NEW_ACCOUNT_BROKERS = ['upstox', 'navia'] as const
export type NewBroker = (typeof NEW_ACCOUNT_BROKERS)[number]

const CARD =
  'flex w-full items-center gap-3 rounded-xl border border-[color:var(--c-border)] px-3 py-2.5 text-start hover:border-[color:var(--c-accent)] hover:bg-[color:var(--c-hover2)]'

function Card(p: { icon: React.ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={p.onClick} className={CARD}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[color:var(--c-raised)] text-[color:var(--c-fg)]">
        {p.icon}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-sm font-semibold text-[color:var(--c-strong)]">{p.title}</span>
        <span className="block truncate text-[11px] text-[color:var(--c-muted)]">{p.text}</span>
      </span>
      <Icon name="chevron-right" size={14} className="shrink-0 text-[color:var(--c-muted)]" />
    </button>
  )
}

const Label = ({ children }: { children: string }) => (
  <div className="px-1 pb-1.5 pt-3 text-[10px] font-semibold uppercase tracking-wide text-[color:var(--c-muted)] first:pt-0">
    {children}
  </div>
)

/** 'New account': practice with a demo, bring past orders, or log in to a broker (each broker has its own login popup). */
export function NewAccountDialog(p: {
  onClose: () => void
  onDemo: () => void
  onImport: () => void
  onBroker: (id: NewBroker) => void
}) {
  return (
    <Modal title="New account" onClose={p.onClose} width="w-[26rem]" align="center">
      <Label>Practice</Label>
      <Card
        icon={<Icon name="circle-dollar-sign" size={18} />}
        title="Demo account"
        text="Virtual money, your own starting capital"
        onClick={p.onDemo}
      />
      <Label>Real accounts</Label>
      <div className="flex flex-col gap-2">
        {NEW_ACCOUNT_BROKERS.map((b) => (
          <Card
            key={b}
            icon={<ProviderIcon id={b} name={BROKER_NAMES[b]} size={36} />}
            title={BROKER_NAMES[b]}
            text="Log in to see balance, positions and orders"
            onClick={() => p.onBroker(b)}
          />
        ))}
      </div>
      <Label>Past trades</Label>
      <Card
        icon={<Icon name="upload" size={18} />}
        title="Imported orders"
        text="Read-only report from a CSV or contract note"
        onClick={p.onImport}
      />
    </Modal>
  )
}
