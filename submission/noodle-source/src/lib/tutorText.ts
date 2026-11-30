import katex from 'katex'
// Chemical formulas and equations, written \ce{H2O} or \ce{2H2 + O2 -> 2H2O}.
import 'katex/contrib/mhchem'
import { mathToLatex } from './cheatsheet'

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// $$...$$ and \[...\] are set on their own line; $...$ and \(...\) sit inside the sentence. Models use all four.
const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g

function typeset(expr: string, display: boolean): string {
  try {
    return katex.renderToString(mathToLatex(expr), { displayMode: display, throwOnError: true, strict: 'ignore', trust: false, output: 'html' })
  } catch {
    // Broken LaTeX is shown as written rather than as KaTeX's red error text.
    return `<span>${escapeHtml(expr)}</span>`
  }
}

const prose = (text: string) => escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '')

// ---------------------------------------------------------------- maths the model forgot to put in dollar signs

/** A word that is certainly maths: a backslash command, or a subscript or superscript like x_1, a^2, e^{x}. */
const STRONG = /\\[A-Za-z]+|[A-Za-z0-9)}\]]_(?:\{|\d|[A-Za-z]\b)|[A-Za-z0-9)}\]]\^(?:\{|\(|\d|-|[A-Za-z]\b)/
const OPERATOR = /^[-+*/=<>\u2264\u2265\u2260\u00B1\u00D7\u00F7]+$/
const NUMBER = /^[(]*[-+]?\d+(?:\.\d+)?[)]*[.,;:]?$/
/** A lone letter or a letter with a coefficient: x, 3x, (y. */
const TERM = /^[(]*[-+]?\d*[A-Za-z][)]*[.,;:]?$/
const BRACKETED = /^\(.*[0-9+\-*/^=].*\)[.,;:]?$/
/** A word that belongs in a run of maths when it sits next to one: an operator, a number, a lone letter or a term like 3x, a bracketed sum. */
const isWeak = (w: string) => OPERATOR.test(w) || NUMBER.test(w) || BRACKETED.test(w) || TERM.test(w)
const TRAILING = /[.,;:!?]+$/

/** `int_0^1` and `sum_{i=1}^n` written without their backslash. */
const bareNames = (run: string) => run.replace(/(^|[^\\A-Za-z])(int|sum|prod|lim)(?=[_^])/g, '$1\\$2')

/**
 * Wraps maths that was written in a sentence without dollar signs, such as "evaluate int_0^1 \frac{x^3}{x+1}\,dx.",
 * so KaTeX can set it. A run starts at a word that is certainly maths and takes in the operators, numbers and lone
 * letters around it, stopping at ordinary words. Text that is already in dollar signs is left alone.
 */
function wrapBare(text: string): string {
  const parts = text.split(/(\s+)/)
  const idx: number[] = []
  parts.forEach((p, i) => i % 2 === 0 && p && idx.push(i))
  const used = new Set<number>()
  let out = ''
  for (let n = 0; n < idx.length; n++) {
    if (used.has(n) || !STRONG.test(parts[idx[n]])) continue
    let [from, to] = [n, n]
    while (from > 0 && isWeak(parts[idx[from - 1]]) && !used.has(from - 1)) from--
    while (to + 1 < idx.length && (isWeak(parts[idx[to + 1]]) || STRONG.test(parts[idx[to + 1]]))) to++
    // A lone letter at the start is more likely a word ("a", "I") than a variable, unless an operator follows it.
    while (from < to && /^[A-Za-z]$/.test(parts[idx[from]]) && !OPERATOR.test(parts[idx[from + 1]])) from++
    for (let k = from; k <= to; k++) used.add(k)
    n = to
    // Words are rebuilt in place below, so remember where each run begins and ends.
    parts[idx[from]] = `\u0000${parts[idx[from]]}`
    const last = parts[idx[to]]
    const end = TRAILING.exec(last)?.[0] ?? ''
    parts[idx[to]] = `${end ? last.slice(0, -end.length) : last}\u0001${end}`
  }
  const joined = parts.join('')
  out = joined.replace(/\u0000([\s\S]*?)\u0001/g, (_m, run: string) => `$${bareNames(run)}$`)
  return out
}

/** The text with maths that was left outside dollar signs wrapped in them. */
export function wrapBareMaths(text: string): string {
  let out = ''
  let last = 0
  for (const m of text.matchAll(MATH)) {
    out += wrapBare(text.slice(last, m.index)) + m[0]
    last = m.index + m[0].length
  }
  return out + wrapBare(text.slice(last))
}

/**
 * Text from the tutor as HTML, with every formula typeset the way LaTeX would set it. Plain words are escaped, so
 * nothing in the text can add markup of its own.
 */
export function tutorHtml(raw: string): string {
  const text = wrapBareMaths(raw)
  let out = ''
  let last = 0
  for (const m of text.matchAll(MATH)) {
    out += prose(text.slice(last, m.index))
    const display = m[1] !== undefined || m[2] !== undefined
    out += typeset((m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').trim(), display)
    last = m.index + m[0].length
  }
  return out + prose(text.slice(last))
}
