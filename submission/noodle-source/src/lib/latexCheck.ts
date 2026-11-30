// Finds the texts of a practice paper whose LaTeX is wrong, so that they can be sent to the AI to mend. KaTeX is the judge of
// whether maths typesets, which is why this lives in the browser, and shared/markup.ts finds maths that was never put between
// dollar signs. Neither asks an AI anything: this only decides what is worth asking about.
import { hasStrayMaths } from '../../shared/markup'
import { mathToLatex, segments, validMath } from './cheatsheet'

export interface LatexState {
  /** Maths outside dollar signs, or a dollar sign with no partner. */
  stray: boolean
  /** Maths between dollar signs that KaTeX cannot typeset. */
  broken: boolean
}

export function latexState(text: string): LatexState {
  let broken = false
  for (const seg of segments(text)) {
    // KaTeX has no chemistry package, so \ce is shown as plain text by design and is not a fault.
    if ('math' in seg && !/\\ce\{/.test(seg.math) && !validMath(mathToLatex(seg.math))) broken = true
  }
  return { stray: hasStrayMaths(text), broken }
}

/** Is this text worth sending to be mended? */
export function needsLatexFix(text: string): boolean {
  const state = latexState(text)
  return state.stray || state.broken
}
