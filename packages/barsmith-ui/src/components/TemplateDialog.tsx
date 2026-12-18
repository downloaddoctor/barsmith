import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { GHOST_BTN } from './Field'
import { SectionRows } from './SectionRows'
import {
  applyTemplate,
  describeCurrent,
  describeTemplate,
  exportTemplate,
  parseTemplate
} from '../sync/templateTransfer'
import type { ParsedTemplate, SectionInfo, TemplateSection } from '../sync/templateTransfer'

interface Status {
  error: boolean
  text: string
}

type Tab = 'export' | 'import'

/** Save the workspace to one file or load one: two tabs, each part can be left out. */
export function TemplateDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('export')
  const [current, setCurrent] = useState<SectionInfo[]>([])
  const [outPicked, setOutPicked] = useState<Set<TemplateSection>>(new Set())
  const [parsed, setParsed] = useState<ParsedTemplate | null>(null)
  const [fileName, setFileName] = useState('')
  const [picked, setPicked] = useState<Set<TemplateSection>>(new Set())
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void describeCurrent().then((rows) => {
      setCurrent(rows)
      setOutPicked(new Set(rows.map((r) => r.key)))
    })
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

  const flip = (set: Set<TemplateSection>, key: TemplateSection) => {
    const next = new Set(set)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  }

  const doExport = () => {
    if (outPicked.size === 0) return
    exportTemplate(outPicked).then(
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

  const tabBtn = (id: Tab, label: string, icon: string) => (
    <button
      type="button"
      onClick={() => {
        setTab(id)
        setStatus(null)
      }}
      className={
        'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md text-xs font-semibold ' +
        (tab === id
          ? 'bg-[color:var(--c-bg)] text-[color:var(--c-strong)] shadow'
          : 'text-[color:var(--c-muted)] hover:text-[color:var(--c-fg)]')
      }
    >
      <Icon name={icon} size={14} />
      {label}
    </button>
  )

  return (
    <Modal
      title="Template"
      onClose={onClose}
      width="w-[34rem]"
      align="center"
      z="z-[var(--z-menu)]"
      onCancel={onClose}
      cancelLabel="Close"
      onOk={tab === 'export' ? doExport : doImport}
      okLabel={tab === 'export' ? 'Export selected' : busy ? 'Importing...' : 'Import selected'}
      okDisabled={tab === 'export' ? outPicked.size === 0 : !parsed || picked.size === 0 || busy}
    >
      <div className="flex flex-col gap-4">
        <div className="flex gap-1 rounded-lg bg-[color:var(--c-border)] p-1">
          {tabBtn('export', 'Export', 'download')}
          {tabBtn('import', 'Import', 'upload')}
        </div>

        {tab === 'export' && (
          <section className="flex flex-col gap-2">
            <p className="text-[11px] text-[color:var(--c-muted)]">
              Tick what goes into the JSON file.
            </p>
            <div className="rounded-lg border border-[color:var(--c-border)] p-1">
              <SectionRows
                rows={current}
                picked={outPicked}
                onToggle={(k) => setOutPicked((p) => flip(p, k))}
              />
            </div>
          </section>
        )}

        {tab === 'import' && (
          <section className="flex flex-col gap-2">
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
                  <SectionRows
                    rows={rows}
                    picked={picked}
                    onToggle={(k) => setPicked((p) => flip(p, k))}
                  />
                </div>
                <p className="text-[11px] text-[color:var(--c-muted)]">
                  Selected parts replace your current ones. Scripts are merged and never
                  overwritten.
                </p>
              </>
            )}
          </section>
        )}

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
