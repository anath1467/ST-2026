// Cheat sheets from lecture slides: batching a long deck for the AI, checking every point against the slides,
// merging the batches into sections, and writing the result as LaTeX or as HTML for the preview and the PDF.
// Pure functions only, so all of it is tested without a browser.
import katex from 'katex'
import { repairMarkup, stripControls } from '../../shared/markup'
import type { CheatItem, CheatLine, CheatSection } from '../../shared/types'
import { adminPages } from './adminSlides'

export type { CheatItem, CheatLine, CheatSection }

/** Characters of slide text per request. The server takes up to 24,000; this leaves room and keeps replies quick. */
export const BATCH_CHARS = 14_000
/**
 * The most text one piece may hold. Slides are short and stay whole; a long page (a text file is one page) is
 * split into pieces this size at paragraph and sentence breaks, so nothing is cut off.
 */
export const SLIDE_CHARS = 2_500
export const MAX_BATCH_SLIDES = 60
/** The most text read for one sheet: about 1000 busy slides. Past this the rest is left out, and the page says so. */
export const MAX_CHARS = 2_500_000
/** Bumped when the reading gets more thorough, so older saved reads are redone instead of reused. */
export const READING_VERSION = 2

/** One piece of the course sent to the AI: a whole slide, or part of a long page. */
export interface Unit {
  /** Unique across the course. The AI cites these, and they are what the checks look up. */
  index: number
  /** The slide or page it came from (1-based), for the progress labels. */
  page: number
  text: string
}

export interface Batch {
  /** Stable for the same slides, so finished batches can be reused after a stop or a reload. */
  key: string
  slides: Unit[]
}

export interface Sheet {
  title: string
  sections: CheatSection[]
}

export interface Layout {
  /** How many A4 landscape pages to fill at most. */
  pages: 1 | 2
  columns: number
  /** Body text size in points. */
  fontPt: number
}

// ---------------------------------------------------------------- batching

const flatten = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Cuts text into pieces of at most `max` characters, at a paragraph break if there is one in the back half, then a sentence end, then a space. */
export function splitText(text: string, max = SLIDE_CHARS): string[] {
  const out: string[] = []
  let rest = text.trim()
  while (rest.length > max) {
    const window = rest.slice(0, max)
    const floor = Math.floor(max * 0.5)
    const breaks = [window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf('. ') + 1, window.lastIndexOf('? ') + 1, window.lastIndexOf('! ') + 1, window.lastIndexOf(' ')]
    // Prefer the strongest break that leaves a reasonably full piece: paragraphs, then lines, then sentences, then words.
    const cut = breaks.find((at) => at > floor) ?? max
    out.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) out.push(rest)
  return out.map(flatten).filter(Boolean)
}

/**
 * Splits a course into requests, leaving out empty and admin pages. A page that is too long for one piece is
 * split, not cut, so a whole textbook chapter or a pasted lecture goes through. `cut` counts pages not read
 * because the course is past MAX_CHARS.
 */
export function batchSlides(pages: string[]): { batches: Batch[]; skipped: number; empty: number; cut: number; chars: number } {
  const admin = adminPages(pages)
  const batches: Batch[] = []
  let current: Unit[] = []
  let size = 0
  let total = 0
  let skipped = 0
  let empty = 0
  let cut = 0
  let next = 1
  const close = () => {
    if (!current.length) return
    batches.push({ key: `${current[0].index}-${current[current.length - 1].index}-${size}`, slides: current })
    current = []
    size = 0
  }
  pages.forEach((page, i) => {
    if (!page.trim()) return void empty++
    if (admin.has(i)) return void skipped++
    if (total >= MAX_CHARS) return void cut++
    const flat = flatten(page)
    for (const text of flat.length <= SLIDE_CHARS ? [flat] : splitText(page)) {
      if (current.length >= MAX_BATCH_SLIDES || size + text.length > BATCH_CHARS) close()
      current.push({ index: next++, page: i + 1, text })
      size += text.length
      total += text.length
    }
  })
  close()
  return { batches, skipped, empty, cut, chars: total }
}

/** A short fingerprint of the deck, so saved progress is thrown away if the slides change. */
export function sourceKey(pages: string[]): string {
  let h = 5381
  for (const page of pages) for (let i = 0; i < page.length; i++) h = ((h << 5) + h + page.charCodeAt(i)) | 0
  return `${pages.length}:${pages.reduce((n, p) => n + p.length, 0)}:${(h >>> 0).toString(36)}`
}

// ---------------------------------------------------------------- staying on the slides

const STOP = new Set(
  'the and for are but not you all any can had her was one our out has his how its may new now see two who did get let put say she too use that with have this will your from they been more when what were than then them these into each such only over also very most just some like used uses using where which while there their about after before other same both between does done make makes made given gives take takes when'.split(' '),
)

/** Words worth checking, with LaTeX commands removed so \forall and \Theta do not count as words. */
function words(text: string): string[] {
  return (text.toLowerCase().replace(/\\[a-z]+/g, ' ').match(/[a-z][a-z0-9]{2,}/g) ?? []).filter((w) => !STOP.has(w))
}

/** Six letters is enough to match "sorting" with "sorted" and "complexities" with "complexity". */
const stem = (w: string) => w.slice(0, 6)

export const stemsOf = (text: string) => new Set(words(text).map(stem))

/** Everything written on an item, for checking and for spotting repeats. */
export function itemText(item: CheatItem): string {
  return [item.label, item.text, item.comment, ...(item.lines ?? []).flatMap((l) => [l.text, l.comment]), ...(item.header ?? []), ...(item.rows ?? []).flat()].filter(Boolean).join(' ')
}

/**
 * True when the item's words come from the slides. A cheat sheet must use exactly the lecture notes, so an
 * item whose wording is mostly not on its slides is treated as made up. Comments are left out of the check
 * because they are short asides; very short items (a bare formula) are kept.
 */
export function grounded(item: CheatItem, source: Set<string>): boolean {
  const checked = words(itemText({ ...item, comment: undefined, lines: item.lines?.map((l) => ({ ...l, comment: undefined })) }))
  if (checked.length < 3) return true
  const hits = checked.filter((w) => source.has(stem(w))).length
  return hits / checked.length >= 0.6
}

// ---------------------------------------------------------------- merging

export interface Topic {
  title: string
  key: string
  firstSlide: number
  items: CheatItem[]
}

const topicKey = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const RANK = { 1: 0, 2: 1, 3: 2 } as const

/** Drops items that say the same thing as an earlier one, keeping whichever matters more. */
export function dedupe(items: CheatItem[]): CheatItem[] {
  const kept: { item: CheatItem; sig: Set<string> }[] = []
  for (const item of items) {
    const sig = new Set(words(itemText(item)))
    const twin = kept.findIndex((k) => {
      if (!sig.size || !k.sig.size) return false
      let shared = 0
      for (const w of sig) if (k.sig.has(w)) shared++
      return shared / (sig.size + k.sig.size - shared) >= 0.8
    })
    if (twin < 0) kept.push({ item, sig })
    else if (RANK[item.priority] < RANK[kept[twin].item.priority]) kept[twin] = { item, sig }
  }
  return kept.map((k) => k.item)
}

/**
 * Gathers every batch's sections into topics in teaching order, checking each item against the slides it
 * cites (or the whole batch when it cites none). Topics with the same title from different batches merge.
 */
export function collectTopics(results: { batch: Batch; sections: CheatSection[] }[]): { topics: Topic[]; dropped: number } {
  const topics = new Map<string, Topic>()
  let dropped = 0
  for (const { batch, sections } of results) {
    const bySlide = new Map(batch.slides.map((s) => [s.index, s.text]))
    const whole = stemsOf(batch.slides.map((s) => s.text).join(' '))
    for (const section of sections) {
      const key = topicKey(section.title) || 'notes'
      const items = section.items.filter((item) => {
        const cited = item.src.map((n) => bySlide.get(n)).filter(Boolean)
        const ok = grounded(item, cited.length ? stemsOf(cited.join(' ')) : whole)
        if (!ok) dropped++
        return ok
      })
      if (!items.length) continue
      const first = Math.min(...items.flatMap((i) => i.src), batch.slides[0].index)
      const existing = topics.get(key)
      if (existing) existing.items.push(...items)
      else topics.set(key, { title: section.title, key, firstSlide: first, items })
    }
  }
  const list = [...topics.values()].map((t) => ({ ...t, items: dedupe(t.items) }))
  return { topics: list, dropped }
}

/**
 * Turns topics into sheet sections, following the AI's grouping when there is one. Topics it left out keep a
 * section of their own, and sections stay in the order the course taught them.
 */
export function arrange(topics: Topic[], plan?: { sections: { title: string; topics: string[] }[] } | null): CheatSection[] {
  const byKey = new Map(topics.map((t) => [t.key, t]))
  const used = new Set<string>()
  const groups: { title: string; topics: Topic[] }[] = []
  for (const s of plan?.sections ?? []) {
    const members = s.topics.map((t) => byKey.get(topicKey(t))).filter((t): t is Topic => !!t && !used.has(t.key))
    members.forEach((t) => used.add(t.key))
    if (members.length) groups.push({ title: s.title, topics: members })
  }
  for (const t of topics) if (!used.has(t.key)) groups.push({ title: t.title, topics: [t] })
  const start = (g: { topics: Topic[] }) => Math.min(...g.topics.map((t) => t.firstSlide))
  return groups
    .sort((a, b) => start(a) - start(b))
    .map((g) => ({
      title: g.title,
      items: dedupe([...g.topics].sort((a, b) => a.firstSlide - b.firstSlide).flatMap((t) => t.items)),
    }))
    .filter((s) => s.items.length)
}

/** Leaves out the least important items first, from the end of each section, until `count` are gone. */
export function trim(sections: CheatSection[], count: number): CheatSection[] {
  if (count <= 0) return sections
  const order: { s: number; i: number; p: number }[] = []
  sections.forEach((sec, s) => sec.items.forEach((it, i) => order.push({ s, i, p: it.priority })))
  // Lowest priority first; within a priority, the later items in a section go first.
  order.sort((a, b) => b.p - a.p || b.i - a.i)
  const drop = new Set(order.slice(0, count).map((o) => `${o.s}:${o.i}`))
  return sections.map((sec, s) => ({ ...sec, items: sec.items.filter((_, i) => !drop.has(`${s}:${i}`)) })).filter((sec) => sec.items.length)
}

export const itemCount = (sections: CheatSection[]) => sections.reduce((n, s) => n + s.items.length, 0)

// ---------------------------------------------------------------- markup

type Segment = { math: string } | { text: string }

/** Splits a line into plain text and $maths$. An unmatched dollar sign is left as text. */
export function segments(raw: string): Segment[] {
  // Mended first: AI text has doubled backslashes, lost ones and the wrong delimiters, none of which KaTeX would flag.
  const line = repairMarkup(raw)
  const out: Segment[] = []
  const re = /\$([^$]+)\$/g
  let last = 0
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > last) out.push({ text: line.slice(last, m.index) })
    out.push({ math: m[1].trim() })
    last = m.index + m[0].length
  }
  if (last < line.length) out.push({ text: line.slice(last) })
  return out
}

/** Unicode symbols written in maths, as LaTeX. */
const MATH_SYMBOLS: Record<string, string> = {
  '→': '\\rightarrow ', '←': '\\leftarrow ', '↔': '\\leftrightarrow ', '⇒': '\\Rightarrow ', '⇐': '\\Leftarrow ', '⇔': '\\Leftrightarrow ',
  '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ', '≡': '\\equiv ', '×': '\\times ', '÷': '\\div ', '±': '\\pm ', '∞': '\\infty ',
  '∈': '\\in ', '∉': '\\notin ', '⊆': '\\subseteq ', '⊂': '\\subset ', '⊇': '\\supseteq ', '∪': '\\cup ', '∩': '\\cap ', '∅': '\\emptyset ',
  '∀': '\\forall ', '∃': '\\exists ', '¬': '\\neg ', '∧': '\\wedge ', '∨': '\\vee ', '√': '\\surd ', '∑': '\\sum ', '∏': '\\prod ', '∫': '\\int ',
  '·': '\\cdot ', '∘': '\\circ ', '…': '\\ldots ', '′': "'", '∂': '\\partial ', '∇': '\\nabla ', '⌊': '\\lfloor ', '⌋': '\\rfloor ', '⌈': '\\lceil ', '⌉': '\\rceil ',
  'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'δ': '\\delta ', 'ε': '\\varepsilon ', 'ζ': '\\zeta ', 'η': '\\eta ', 'θ': '\\theta ', 'ι': '\\iota ', 'κ': '\\kappa ',
  'λ': '\\lambda ', 'μ': '\\mu ', 'ν': '\\nu ', 'ξ': '\\xi ', 'π': '\\pi ', 'ρ': '\\rho ', 'σ': '\\sigma ', 'τ': '\\tau ', 'υ': '\\upsilon ', 'φ': '\\phi ',
  'χ': '\\chi ', 'ψ': '\\psi ', 'ω': '\\omega ', 'Γ': '\\Gamma ', 'Δ': '\\Delta ', 'Θ': '\\Theta ', 'Λ': '\\Lambda ', 'Ξ': '\\Xi ', 'Π': '\\Pi ', 'Σ': '\\Sigma ',
  'Φ': '\\Phi ', 'Ψ': '\\Psi ', 'Ω': '\\Omega ', 'µ': '\\mu ', '∆': '\\Delta ', '\u2126': '\\Omega ',
  '−': '-', '‐': '-', '‑': '-', '–': '-', '∗': '*', '∝': '\\propto ', '∼': '\\sim ', '≪': '\\ll ', '≫': '\\gg ', '∴': '\\therefore ', '∠': '\\angle ', '⊥': '\\perp ', '∥': '\\parallel ',
  '⁰': '^0 ', '¹': '^1 ', '²': '^2 ', '³': '^3 ', '⁴': '^4 ', '⁵': '^5 ', '⁶': '^6 ', '⁷': '^7 ', '⁸': '^8 ', '⁹': '^9 ',
  '₀': '_0 ', '₁': '_1 ', '₂': '_2 ', '₃': '_3 ', '₄': '_4 ', '₅': '_5 ', '₆': '_6 ', '₇': '_7 ', '₈': '_8 ', '₉': '_9 ',
  '½': '\\frac{1}{2} ', '¼': '\\frac{1}{4} ', '¾': '\\frac{3}{4} ', '°': '^\\circ ', 'ℝ': '\\mathbb{R} ', 'ℕ': '\\mathbb{N} ', 'ℤ': '\\mathbb{Z} ', 'ℚ': '\\mathbb{Q} ', 'ℂ': '\\mathbb{C} ', 'ℓ': '\\ell ',
}

/** Typographic characters LaTeX text mode needs spelled out. Symbols borrow the maths table. */
const TEXT_SYMBOLS: Record<string, string> = {
  '\u2212': '-', '\u2010': '-', '\u2011': '-', '€': '\\texteuro{}', '\u200a': ' ', '\u2009': ' ',
  '–': '--', '—': '---', '‘': '`', '’': "'", '“': '``', '”': "''", '•': '\\textbullet{}', '°': '\\textdegree{}', '…': '\\ldots{}', ' ': '~',
}

export function mathToLatex(expr: string): string {
  let out = ''
  for (const ch of expr) out += MATH_SYMBOLS[ch] ?? ch
  return out.replace(/\s+/g, ' ').trim()
}

/**
 * The one letter number sets, as in the preamble of the .tex files (\providecommand), so that what the page draws and what
 * LaTeX compiles agree. KaTeX changes the object it is given, so each call gets its own.
 */
const katexMacros = () => ({ '\\Q': '\\mathbb{Q}', '\\C': '\\mathbb{C}' })

const mathChecks = new Map<string, boolean>()

/** Can the maths be typeset? KaTeX is the judge, which also keeps broken input out of the .tex file. */
export function validMath(expr: string): boolean {
  const known = mathChecks.get(expr)
  if (known !== undefined) return known
  let ok = true
  try {
    katex.renderToString(expr, { throwOnError: true, strict: 'ignore', trust: false, macros: katexMacros() })
  } catch {
    ok = false
  }
  if (mathChecks.size > 5000) mathChecks.clear()
  mathChecks.set(expr, ok)
  return ok
}

/** Plain text made safe for LaTeX: special characters escaped, symbols spelled out, anything else unknown dropped. */
export function escapeLatex(text: string): string {
  let out = ''
  for (const ch of stripControls(text)) {
    if (TEXT_SYMBOLS[ch]) out += TEXT_SYMBOLS[ch]
    else if (MATH_SYMBOLS[ch]) out += `$${MATH_SYMBOLS[ch].trim()}$`
    else if (ch === '\\') out += '\\textbackslash{}'
    else if ('{}$&#_%'.includes(ch)) out += `\\${ch}`
    else if (ch === '^') out += '\\^{}'
    else if (ch === '~') out += '\\textasciitilde{}'
    else if (ch === '|') out += '\\textbar{}'
    // Latin letters with accents are fine with T1 fonts and UTF-8 input. Other scripts and emoji are not.
    else if ((ch.codePointAt(0) ?? 0) <= 0x17f) out += ch
  }
  return out
}

/** A line of markup as LaTeX: text escaped, **bold** kept, maths checked and passed through. */
export function markupToLatex(line: string): string {
  return segments(line)
    .map((seg) => {
      if ('math' in seg) {
        const expr = mathToLatex(seg.math)
        return validMath(expr) ? `$${expr}$` : escapeLatex(seg.math)
      }
      return escapeLatex(seg.text).replace(/\*\*(.+?)\*\*/g, '\\textbf{$1}').replace(/\*\*/g, '')
    })
    .join('')
}

const escapeHtml = (s: string) => stripControls(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A line of markup as HTML, with maths drawn by KaTeX the way LaTeX would set it. */
export function markupToHtml(line: string): string {
  return segments(line)
    .map((seg) => {
      if ('math' in seg) {
        const expr = mathToLatex(seg.math)
        return validMath(expr) ? katex.renderToString(expr, { throwOnError: false, strict: 'ignore', trust: false, output: 'html', macros: katexMacros() }) : escapeHtml(seg.math)
      }
      return escapeHtml(seg.text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '')
    })
    .join('')
}

// ---------------------------------------------------------------- page geometry, shared by LaTeX and HTML

export const PAGE = { width: 297, height: 210, margin: 1.2, gap: 1.7, tab: 1.6 } as const

/** Line spacing against the font size, the same ratio as the example sheet's 5.5pt on 5.7pt. */
export const LEADING = 1.04
/** Section headings, a touch larger than the body. */
export const HEADING_SCALE = 1.12

const pt = (n: number) => Math.round(n * 100) / 100

// ---------------------------------------------------------------- LaTeX

function itemLatex(item: CheatItem): string {
  const label = item.label ? markupToLatex(item.label) : ''
  const comment = item.comment ? ` \\comm{${markupToLatex(item.comment)}}` : ''
  if (item.kind === 'code') {
    const head = label ? `\\textbf{${label}}${comment}\\par\n` : ''
    const lines = (item.lines ?? [])
      // The space ends the command name, so "\tab if" is not read as an unknown "\tabif".
      .map((l) => `${'\\tab '.repeat(l.indent + (label ? 1 : 0))}${markupToLatex(l.text)}${l.comment ? ` \\comm{${markupToLatex(l.comment)}}` : ''}\\par`)
      .join('\n')
    return head + lines
  }
  if (item.kind === 'table') {
    const rows = item.rows ?? []
    const cols = Math.max(item.header?.length ?? 0, ...rows.map((r) => r.length), 1)
    const cells = (r: string[], bold = false) =>
      Array.from({ length: cols }, (_, i) => (r[i] ? (bold ? `\\textbf{${markupToLatex(r[i])}}` : markupToLatex(r[i])) : '')).join(' & ') + ' \\\\'
    const head = label ? `\\textbf{${label}}${comment}\\par\n` : ''
    return `${head}{\\setlength{\\tabcolsep}{1.5pt}\\begin{tabularx}{\\linewidth}{@{}${'X'.repeat(cols)}@{}}\n${item.header?.length ? cells(item.header, true) + '\n' : ''}${rows.map((r) => cells(r)).join('\n')}\n\\end{tabularx}}\\par`
  }
  const text = item.text ? markupToLatex(item.text) : ''
  return `${label ? `\\textbf{${label}}${text ? ': ' : ''}` : ''}${text}${comment}\\par`
}

/** A full .tex file in the style of a dense exam sheet: A4 landscape, tiny margins, sans serif, n columns. */
export function toLatex(sheet: Sheet, layout: Layout): string {
  const size = pt(layout.fontPt)
  const heading = pt(layout.fontPt * HEADING_SCALE)
  const body = sheet.sections
    .map((s) => `\\section{${escapeLatex(s.title)}}\n${s.items.map(itemLatex).join('\n')}`)
    .join('\n\n')
  return `% Made with Noodle from your lecture slides. Compile with pdflatex.
% Everything on it comes from the slides. Sized to fit ${layout.pages} ${layout.pages === 1 ? 'page' : 'pages'} at ${size}pt; if your
% compiler runs over, lower the two numbers in \\codefont a little.
\\documentclass[8pt]{extarticle}
\\usepackage[a4paper, landscape, margin=${PAGE.margin / 10}cm]{geometry}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{helvet}
\\usepackage{multicol}
\\usepackage{mathtools}
\\usepackage{amssymb}
\\usepackage{bm}
\\usepackage{cancel}
\\usepackage{titlesec}
\\usepackage{tabularx}
\\usepackage{xcolor}
\\usepackage{textcomp}
% The number sets the browser's maths checker knows as one letter, which plain LaTeX does not.
\\providecommand{\\R}{\\mathbb{R}}\\providecommand{\\N}{\\mathbb{N}}\\providecommand{\\Z}{\\mathbb{Z}}\\providecommand{\\Q}{\\mathbb{Q}}\\providecommand{\\C}{\\mathbb{C}}

\\renewcommand{\\familydefault}{\\sfdefault}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0pt}
\\setlength{\\columnsep}{${PAGE.gap / 10}cm}
\\setlength{\\multicolsep}{0pt}
\\setlength{\\abovedisplayskip}{0pt}
\\setlength{\\belowdisplayskip}{0pt}
\\setlength{\\topsep}{0pt}
\\setlength{\\partopsep}{0pt}
\\pagestyle{empty}

\\titleformat{\\section}{\\bfseries\\fontsize{${heading}pt}{${pt(heading * LEADING)}pt}\\selectfont\\uppercase}{}{0pt}{}
\\titlespacing*{\\section}{0pt}{0.8pt}{0.2pt}

\\newcommand{\\codefont}{\\fontsize{${size}pt}{${pt(size * LEADING)}pt}\\selectfont}
\\newcommand{\\tab}{\\hspace*{${PAGE.tab}mm}}
\\newcommand{\\comm}[1]{{\\color{darkgray}\\textit{\\# #1}}}
\\providecommand{\\R}{\\mathbb{R}}
\\providecommand{\\N}{\\mathbb{N}}
\\providecommand{\\Z}{\\mathbb{Z}}
\\providecommand{\\Q}{\\mathbb{Q}}
\\providecommand{\\lt}{<}
\\providecommand{\\gt}{>}

\\begin{document}
\\codefont
% Ragged right: justified text in columns this narrow opens wide gaps between words.
\\raggedright
\\begin{multicols*}{${layout.columns}}
{\\bfseries\\fontsize{${heading}pt}{${pt(heading * LEADING)}pt}\\selectfont ${escapeLatex(sheet.title)}}\\par

${body}

\\end{multicols*}
\\end{document}
`
}

// ---------------------------------------------------------------- HTML

/** Drawing maths is the slow part, and fitting lays the sheet out many times, so each item is drawn once. */
const drawn = new WeakMap<CheatItem, string>()

function itemHtml(item: CheatItem): string {
  const known = drawn.get(item)
  if (known !== undefined) return known
  const html = drawItem(item)
  drawn.set(item, html)
  return html
}

function drawItem(item: CheatItem): string {
  const label = item.label ? `<b>${markupToHtml(item.label)}</b>` : ''
  const comment = item.comment ? ` <span class="cs-comm"># ${markupToHtml(item.comment)}</span>` : ''
  if (item.kind === 'code') {
    const lines = (item.lines ?? [])
      .map((l) => `<div style="padding-left:${(l.indent + (label ? 1 : 0)) * PAGE.tab}mm">${markupToHtml(l.text)}${l.comment ? ` <span class="cs-comm"># ${markupToHtml(l.comment)}</span>` : ''}</div>`)
      .join('')
    return `${label ? `<div>${label}${comment}</div>` : ''}${lines}`
  }
  if (item.kind === 'table') {
    const rows = item.rows ?? []
    const cols = Math.max(item.header?.length ?? 0, ...rows.map((r) => r.length), 1)
    const row = (r: string[], tag: 'th' | 'td') => `<tr>${Array.from({ length: cols }, (_, i) => `<${tag}>${r[i] ? markupToHtml(r[i]) : ''}</${tag}>`).join('')}</tr>`
    return `<div class="cs-keep">${label ? `<div>${label}${comment}</div>` : ''}<table class="cs-table">${item.header?.length ? row(item.header, 'th') : ''}${rows.map((r) => row(r, 'td')).join('')}</table></div>`
  }
  const text = item.text ? markupToHtml(item.text) : ''
  return `<div>${label}${label && text ? ': ' : ''}${text}${comment}</div>`
}

/** The sheet's content as HTML. The preview lays it out in columns with the same sizes as the LaTeX. */
export function sheetHtml(sheet: Sheet): string {
  return `<div class="cs-title">${escapeHtml(sheet.title)}</div>${sheet.sections
    .map((s) => `<div class="cs-sec">${escapeHtml(s.title)}</div>${s.items.map(itemHtml).join('')}`)
    .join('')}`
}
