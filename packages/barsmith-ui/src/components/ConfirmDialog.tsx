import { Modal } from './Modal'

interface ConfirmDialogProps {
  title: string
  message: string
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

/** Small modal asking to confirm a destructive action; Esc cancels, Enter confirms. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      width="w-96"
      z="z-[var(--z-confirm)]"
      align="center"
      onCancel={onCancel}
      onOk={onConfirm}
      okLabel={confirmLabel}
      danger
      enterOk
    >
      <p className="text-sm text-[color:var(--c-fg2)]">{message}</p>
    </Modal>
  )
}
