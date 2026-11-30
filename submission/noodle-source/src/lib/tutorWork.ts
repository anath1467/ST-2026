import type { Stroke } from './ink'

/** Keep only the most recent image; never retain a session's worth of base64 pictures. */
export function createWorkRenderer(render: (strokes: Stroke[]) => string | null) {
  let previous: Stroke[] | undefined
  let image: string | null = null
  return (strokes: Stroke[], ignore: string[]) => {
    const skip = new Set(ignore)
    const work = strokes.filter((s) => !skip.has(s.id))
    if (!previous || work.length !== previous.length || work.some((s, i) => s !== previous![i])) {
      image = render(work)
      previous = work
    }
    return image
  }
}
