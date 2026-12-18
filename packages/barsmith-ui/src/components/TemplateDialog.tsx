import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { GHOST_BTN } from './Field'
import {
  applyTemplate,
  describeCurrent,
  describeTemplate,
  exportTemplate,
  parseTemplate
} from '../sync/templateTransfer'
import type { ParsedTemplate, SectionInfo, TemplateSection } from '../sync/templateTransfer'

const PRIMARY_BTN =
  'flex h-9 items-center gap-1.5 rounded-lg bg-[color:var(--c-strong)] px-3.5 text-xs font-semibold text-[color:var(--c-bg)] hover:bg-[color:var(--c-fg)] disabled:opacity-40'

interface Status {
  error: boolean
  text: string
}

function Rows({
  rows,
  picked,
  onToggle
}: {
  rows: SectionInfo[]
  picked?: Set<TemplateSection>
  onToggle?: (key: TemplateSection) => void
}) {
  return (
    <div className="flex flex-col">
      {rows.map((r) => (
        <label
          key={r.key}
          className={
            'flex items-start gap-2.5 rounded-md px-2 py-1.5 ' +
            (onToggle ? 'cursor-pointer hover:bg-[color:var(--c-border)]' : '')
          }
        >
          {onToggle && (
            <input
              type="checkbox"
              checked={picked?.has(r.key) ?? false}
              onChange={() => onToggle(r.key)}
              className="mt-0.5 accent-[color:var(--c-accent)]"
            />
          )}
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-[color:var(--c-fg)]">{r.label}</span>
            <span className="block text-[11px] text-[color:var(--c-muted)]">{r.detail}</span>
          </span>
        </label>
      ))}
    </div>
  )
}

/** Export the whole workspace to one file, or import one: a preview lists what the file holds and each part can be left out. */
export function TemplateDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState<SectionInfo[]>([])
  const [parsed, setParsed] = useState<ParsedTemplate | null>(null)
  const [fileName, setFileName] = useState('')
  const [picked, setPicked] = useState<Set<TemplateSection>>(new Set())
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void describeCurrent().then(setCurrent)
  }, [])

  const rows = parsed ? describeTemplate(parsed) : []

  const loadFile = (file: File | undefined) => {
    if (!file) return
    void file.text().then((text) => {
      try {
        const p = parseTemplate(text)
        const found = describeTemplate(p)
        if (found.length === 0) throw new Error('the file has nothing to import')
        setParsed(p)
        setFileName(file.name)
        setPicked(new Set(found.map((s) => s.key)))
        setStatus(null)
      } catch (err) {
        setParsed(null)
        setStatus({ error: true, text: 'Cannot read this file: ' + (err as Error).message })
      }
    })
  }

  const toggle = (key: TemplateSection) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const doExport = () => {
    exportTemplate().then(
      (text) => setStatus({ error: false, text }),
      (err: Error) => setStatus({ error: true, text: 'Export failed: ' + err.message })
    )
  }

  const doImport = () => {
    if (!parsed || busy) return
    setBusy(true)
    applyTemplate(parsed, picked).then(
      (text) => {
        setBusy(false)
        setParsed(null)
        setStatus({ error: false, text })
        void describeCurrent().then(setCurrent)
      },
      (err: Error) => {
        setBusy(false)
        setStatus({ error: true, text: 'Import failed: ' + err.message })
      }
    )
  }

  return (
    <Modal
      title="Template"
      onClose={onClose}
      width="w-[34rem]"
      align="center"
      z="z-[var(--z-menu)]"
      onCancel={onClose}
      cancelLabel="Close"
      onOk={doImport}
      okLabel={busy ? 'Importing...' : 'Import selected'}
      okDisabled={!parsed || picked.size === 0 || busy}
    >
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[color:var(--c-strong)]">Export</h3>
              <p className="text-[11px] text-[color:var(--c-muted)]">
                Everything below goes into one JSON file.
              </p>
            </div>
            <button type="button" onClick={doExport} className={PRIMARY_BTN}>
              <Icon name="download" size={14} />
              Export template
            </button>
          </div>
          <div className="rounded-lg border border-[color:var(--c-border)] p-1">
            <Rows rows={current} />
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-[color:var(--c-strong)]">Import</h3>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(false)
              loadFile(e.dataTransfer.files[0])
            }}
            className={
              'flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-4 text-center ' +
              (over
                ? 'border-[color:var(--c-accent)] bg-[color:var(--c-hover2)]'
                : 'border-[color:var(--c-border2)]')
            }
          >
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const input = e.currentTarget
                const file = input.files?.[0]
                // reset so picking the same file again fires change
                input.value = ''
                loadFile(file)
              }}
            />
            <p className="text-xs text-[color:var(--c-fg2)]">
              {parsed ? fileName : 'Drop a template file here'}
            </p>
            <button type="button" onClick={() => fileRef.current?.click()} className={GHOST_BTN}>
              <span className="flex items-center gap-1.5">
                <Icon name="upload" size={13} />
                {parsed ? 'Choose another file' : 'Choose file'}
              </span>
            </button>
          </div>
          {parsed && (
            <>
              <div className="rounded-lg border border-[color:var(--c-border)] p-1">
                <Rows rows={rows} picked={picked} onToggle={toggle} />
              </div>
              <p className="text-[11px] text-[color:var(--c-muted)]">
                Selected parts replace your current ones. Scripts are merged and never overwritten.
              </p>
            </>
          )}
        </section>

        {status && (
          <p
            role="status"
            className={
              'text-xs ' +
              (status.error ? 'text-[color:var(--c-down)]' : 'text-[color:var(--c-accent)]')
            }
          >
            {status.text}
          </p>
        )}
      </div>
    </Modal>
  )
}
