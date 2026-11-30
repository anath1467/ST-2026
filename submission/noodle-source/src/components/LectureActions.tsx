import { BookmarkSimple, CheckCircle, FilePdf, NotePencil } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { downloadBlob, exportPdf, fileSafe, lectureMarkdown, settle } from '../lib/exportSheets'
import type { RoomNote } from '../lib/rooms'
import { Button } from './Button'
import { toast } from './Toaster'

interface ExportInput {
  title: string
  pages: string[]
  notes: RoomNote[]
  votes: Record<string, number>
  contributors: string[]
  savedAt?: number
}

/** Download actions for an annotated lecture. Pass `still` to the paper while `exporting`. */
export function useLectureExport(input: ExportInput) {
  const paperRef = useRef<HTMLDivElement>(null)
  const [still, setStill] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)

  async function downloadPdf() {
    const paper = paperRef.current
    if (!paper || progress) return
    setProgress({ done: 0, total: 0 })
    // Draw every note fully, then photograph each slide sheet.
    setStill(true)
    try {
      await settle()
      const sheets = Array.from(paper.querySelectorAll<HTMLElement>('figure'))
      if (!sheets.length) throw new Error('There is nothing to download yet.')
      const pdf = await exportPdf(sheets, (done, total) => setProgress({ done, total }))
      downloadBlob(pdf, `${fileSafe(input.title)}-annotated.pdf`)
    } catch (err) {
      toast((err as Error).message || 'Could not make the PDF.', 'bad')
    } finally {
      setStill(false)
      setProgress(null)
    }
  }

  function downloadNotes() {
    const text = lectureMarkdown(input)
    downloadBlob(new Blob([text], { type: 'text/markdown;charset=utf-8' }), `${fileSafe(input.title)}-notes.md`)
  }

  return { paperRef, still, progress, downloadPdf, downloadNotes, hasNotes: input.notes.length > 0 }
}

export type LectureExport = ReturnType<typeof useLectureExport>

export interface SaveControl {
  saved: boolean
  savedAt?: number
  busy?: boolean
  onSave: () => void
}

export function LectureActions({ exp, save }: { exp: LectureExport; save?: SaveControl }) {
  const time = save?.savedAt ? new Date(save.savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null
  return (
    <section className="panel flex flex-wrap items-center gap-3 p-4" aria-label="Save and download">
      {save && (
        <>
          <Button variant={save.saved ? 'plain' : 'primary'} size="sm" icon={save.saved ? <CheckCircle weight="fill" className="text-good" /> : <BookmarkSimple weight="bold" />} onClick={save.onSave} disabled={save.busy}>
            {save.busy ? 'Saving...' : save.saved ? 'Saved to your account' : 'Save a copy'}
          </Button>
          <span className="text-sm text-soft">
            {save.saved && time ? `Kept up to date. Last saved ${time}. It stays even if the room closes.` : 'Keep your own copy on your account. It stays even if the room closes.'}
          </span>
        </>
      )}
      <div className="ml-auto flex flex-wrap gap-2">
        <Button variant="sky" size="sm" icon={<FilePdf weight="bold" />} onClick={exp.downloadPdf} disabled={!!exp.progress}>
          {exp.progress ? (exp.progress.total ? `Making PDF ${exp.progress.done} of ${exp.progress.total}...` : 'Making PDF...') : 'Download PDF'}
        </Button>
        <Button variant="plain" size="sm" icon={<NotePencil weight="bold" />} onClick={exp.downloadNotes} disabled={!exp.hasNotes} title={exp.hasNotes ? undefined : 'Add a note first'}>
          Download notes
        </Button>
      </div>
    </section>
  )
}
