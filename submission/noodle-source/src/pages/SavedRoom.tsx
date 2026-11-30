import { ArrowLeft, Trash } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { LectureActions, useLectureExport } from '../components/LectureActions'
import { LecturePaper, useLecture } from '../components/LecturePaper'
import { Noodly } from '../components/Noodly'
import { confirmDialog } from '../components/Dialog'
import { toast } from '../components/Toaster'
import { savedRooms } from '../lib/accountSync'
import type { SavedRoom } from '../lib/files'

/** A lecture room saved to this device and your account: the slides and everyone's notes, read only. */
export function SavedRoomPage() {
  const { roomId = '' } = useParams()
  const navigate = useNavigate()
  const [saved, setSaved] = useState<SavedRoom | null | undefined>(undefined)

  useEffect(() => {
    let alive = true
    savedRooms.get(roomId).then((s) => alive && setSaved(s ?? null))
    return () => {
      alive = false
    }
  }, [roomId])

  const source = useMemo(() => (saved ? { file: saved.file ?? null, pages: saved.pages, notes: saved.pages.join('\n\n') } : null), [saved])
  const { slides, total, error } = useLecture(source)
  const exp = useLectureExport({
    title: saved?.title ?? 'Lecture',
    pages: saved?.pages ?? [],
    notes: saved?.notes ?? [],
    votes: saved?.votes ?? {},
    contributors: saved?.contributors ?? [],
    savedAt: saved?.savedAt,
  })

  if (saved === undefined) return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading saved lecture" />
  if (saved === null) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Noodly mood="sad" size={72} />
        <p className="max-w-md text-lg font-bold">There is no saved copy of that lecture.</p>
        <ButtonLink to="/app">Go home</ButtonLink>
      </div>
    )
  }

  const when = new Date(saved.savedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link to="/app" className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Home
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl md:text-5xl">{saved.title}</h1>
            <p className="mt-1 text-soft">
              Saved copy from {when}. {saved.notes.length} {saved.notes.length === 1 ? 'note' : 'notes'}
              {saved.contributors.length ? ` from ${saved.contributors.join(', ')}` : ''}.
            </p>
          </div>
          <Button
            variant="plain"
            size="sm"
            icon={<Trash weight="bold" />}
            onClick={async () => {
              if (!(await confirmDialog({ title: 'Delete this saved copy?', message: 'It is removed from your saved lectures on every device. The live room, if it still exists, is not affected.', confirm: 'Delete it', danger: true }))) return
              await savedRooms.remove(saved.roomId)
              toast('Saved copy deleted.')
              navigate('/app')
            }}
          >
            Delete this copy
          </Button>
        </div>
      </div>

      <LectureActions exp={exp} />

      <LecturePaper paperRef={exp.paperRef} still={exp.still} slides={slides} total={total} error={error} notes={saved.notes} strokes={saved.strokes} voteCount={saved.votes} />
    </div>
  )
}
