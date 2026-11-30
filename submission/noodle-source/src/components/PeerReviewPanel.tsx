import { ChatCircleText, PaperPlaneTilt, ThumbsUp, Trash } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { canSeeAnswers, reviewable, type AnswerView, type Thread } from '../lib/peerReview'
import type { PeerReview, RoomNote } from '../lib/rooms'
import { Button } from './Button'

interface Props {
  threads: Thread[]
  meId: string
  isHost: boolean
  myVotes: Set<string>
  onAsk: (body: string) => Promise<void>
  onAnswer: (question: RoomNote, body: string) => Promise<void>
  onReview: (answer: RoomNote, body: string) => Promise<void>
  onVote: (note: RoomNote) => void
  onDelete: (note: RoomNote) => void
  onDeleteReview: (review: PeerReview) => void
}

function Composer({ label, placeholder, max, cta, onSubmit }: { label: string; placeholder: string; max: number; cta: string; onSubmit: (body: string) => Promise<void> }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    try {
      await onSubmit(body)
      setText('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
      <label className="flex min-w-48 flex-1 flex-col gap-1">
        <span className="sr-only">{label}</span>
        <input className="field" maxLength={max} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} />
      </label>
      <Button type="submit" size="sm" icon={<PaperPlaneTilt weight="fill" aria-hidden />} disabled={busy || !text.trim()}>
        {cta}
      </Button>
    </form>
  )
}

function Answer({ answer, meId, isHost, voted, onVote, onDelete, onReview, onDeleteReview }: { answer: AnswerView; meId: string; isHost: boolean; voted: boolean; onVote: () => void; onDelete: () => void; onReview: (body: string) => Promise<void>; onDeleteReview: (r: PeerReview) => void }) {
  const [open, setOpen] = useState(false)
  const mine = answer.note.author_id === meId
  const canReview = reviewable(answer, meId)
  const count = answer.reviews.length

  return (
    <li className="inset flex flex-col gap-2 p-3">
      <p className="whitespace-pre-line">{answer.note.body}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-soft">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-full" style={{ background: answer.note.color }} aria-hidden />
          {mine ? 'You' : answer.note.author_name}
        </span>
        <button
          type="button"
          onClick={onVote}
          aria-pressed={voted}
          aria-label={`Mark ${mine ? 'your' : `${answer.note.author_name}'s`} answer helpful. ${answer.votes} so far`}
          className={`inline-flex items-center gap-1 rounded-full border-2 border-line px-2.5 py-0.5 hover:bg-surface ${voted ? 'bg-good-soft text-text' : ''}`}
        >
          <ThumbsUp size={14} weight={voted ? 'fill' : 'bold'} aria-hidden />
          <span className="tabular">{answer.votes}</span>
        </button>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="inline-flex items-center gap-1 rounded-full border-2 border-line px-2.5 py-0.5 hover:bg-surface"
        >
          <ChatCircleText size={14} weight="bold" aria-hidden />
          {count === 0 ? (canReview ? 'Review' : 'No reviews yet') : `${count} ${count === 1 ? 'review' : 'reviews'}`}
        </button>
        {(mine || isHost) && (
          <button type="button" aria-label="Delete this answer" className="ml-auto text-soft hover:text-bad" onClick={onDelete}>
            <Trash size={16} weight="bold" aria-hidden />
          </button>
        )}
      </div>

      {open && (
        <div className="flex flex-col gap-2 border-t-2 border-line pt-2">
          {count > 0 && (
            <ul className="flex flex-col gap-1.5">
              {answer.reviews.map((r) => (
                <li key={r.id} className="flex items-start gap-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="font-extrabold">{r.author_id === meId ? 'You' : r.author_name}: </span>
                    {r.body}
                  </span>
                  {(r.author_id === meId || isHost) && (
                    <button type="button" aria-label="Delete this review" className="text-soft hover:text-bad" onClick={() => onDeleteReview(r)}>
                      <Trash size={14} weight="bold" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canReview ? (
            <Composer label={`Review ${answer.note.author_name}'s answer`} placeholder="What is right, what is missing?" max={300} cta="Post review" onSubmit={onReview} />
          ) : (
            count === 0 && <p className="text-sm text-soft">Classmates can review your answer here.</p>
          )}
        </div>
      )}
    </li>
  )
}

/** Open-ended questions for the room, answers from classmates, and their votes and comments. */
export function PeerReviewPanel({ threads, meId, isHost, myVotes, onAsk, onAnswer, onReview, onVote, onDelete, onDeleteReview }: Props) {
  return (
    <details className="panel p-4" open={threads.length > 0}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 font-display text-2xl">
        Peer review
        {threads.length > 0 && <span className="tabular text-soft">({threads.length})</span>}
      </summary>
      <div className="mt-3 flex flex-col gap-5">
        <p className="text-soft">Ask the room an open question. Classmates write their answer first, then see each other's and review them with a thumbs up or a comment.</p>
        <Composer label="Your question for the room" placeholder="Explain in your own words why..." max={300} cta="Ask the room" onSubmit={onAsk} />

        {threads.length === 0 && <p className="text-soft">No questions yet.</p>}

        {threads.map((t) => {
          const reveal = canSeeAnswers(t, meId, isHost)
          const asker = t.question.author_id === meId ? 'You asked' : `${t.question.author_name} asked`
          return (
            <section key={t.question.id} className="flex flex-col gap-3" aria-label={`Question: ${t.question.body}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-soft">{asker}</p>
                  <h3 className="text-lg font-extrabold">{t.question.body}</h3>
                </div>
                {(t.question.author_id === meId || isHost) && (
                  <button type="button" aria-label="Delete this question" className="text-soft hover:text-bad" onClick={() => onDelete(t.question)}>
                    <Trash size={18} weight="bold" aria-hidden />
                  </button>
                )}
              </div>

              {!t.mine && <Composer label="Your answer" placeholder="Your answer, in your own words" max={500} cta="Post answer" onSubmit={(body) => onAnswer(t.question, body)} />}

              {reveal ? (
                t.answers.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {t.answers.map((a) => (
                      <Answer
                        key={a.note.id}
                        answer={a}
                        meId={meId}
                        isHost={isHost}
                        voted={myVotes.has(a.note.id)}
                        onVote={() => onVote(a.note)}
                        onDelete={() => onDelete(a.note)}
                        onReview={(body) => onReview(a.note, body)}
                        onDeleteReview={onDeleteReview}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-soft">No answers yet.</p>
                )
              ) : (
                <p className="text-sm text-soft" role="status">
                  {t.answers.length === 0
                    ? 'Be the first to answer.'
                    : `${t.answers.length} ${t.answers.length === 1 ? 'classmate has' : 'classmates have'} answered. Post yours to see them.`}
                </p>
              )}
            </section>
          )
        })}
      </div>
    </details>
  )
}
