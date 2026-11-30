// Turns a generated practice paper into the two things a student takes away: LaTeX source, and an HTML layout that
// is paginated onto A4 and drawn into a PDF (the same route the cheat sheet takes). Both come from the same data and
// the same sizes, so the .tex file looks like the PDF.
import { PRICES, USD_PER_GBP } from '../../server/pricing'
import { EXAM_LIMITS, PAPER_CEILING_GBP, paperMarks, questionMarks } from '../../shared/exam'
import type { ExamPaper, ExamPart, ExamQuestion } from '../../shared/types'
import { escapeLatex, markupToHtml, markupToLatex } from './cheatsheet'

export type PaperView = 'paper' | 'scheme'

/** Said on the mark scheme wherever it goes, since it is written by an AI. */
export const SCHEME_DISCLAIMER = 'This mark scheme was written by AI and could have mistakes. Check any answer you are unsure of against your notes.'

// ---------------------------------------------------------------- cost

/** Planning and writing questions run on luna (see ELM_TASK_MODELS in server/provider.ts) and the mark scheme runs on terra. Checking it is free. */
const HOSTED = PRICES['gpt-5.6-luna']
const SCHEME = PRICES['gpt-5.6-terra']
/** The most notes and documents one request reads (see handler.ts). */
export const EXAM_NOTES_CHARS = EXAM_LIMITS.planNotesChars
export const EXAM_DOCUMENT_CHARS = EXAM_LIMITS.planDocChars
/** The instructions and layout rules in every request, and the planned questions or written questions sent along. */
const PROMPT_TOKENS = 1_800
const CHUNK_TOKENS = 800

const gbp = (usd: number) => usd / USD_PER_GBP
const toks = (chars: number) => chars / 4

/**
 * The most one practice paper and its mark scheme can take from the AI allowance, in pounds, if every step reads all it may
 * and writes all it may (no discount for repeated reading). Worked out from EXAM_LIMITS, so a change to a limit cannot
 * quietly break the ceiling: a test fails if this passes it.
 */
export function worstCasePaperGbp(): number {
  const L = EXAM_LIMITS
  const worst = stepWorstUsd()
  return gbp(worst.plan + L.writeChunks * worst.write + L.schemeChunks * (worst.scheme + worst.check))
}

/** The most one request of each step can take from an allowance, in dollars, if it reads all it may and writes all it may. */
export function stepWorstUsd(): { plan: number; write: number; scheme: number; check: number } {
  const L = EXAM_LIMITS
  const hosted = (tokensIn: number, tokensOut: number) => (tokensIn * HOSTED.input + tokensOut * HOSTED.output) / 1_000_000
  return {
    plan: hosted(toks(L.planDocChars + L.planNotesChars) + PROMPT_TOKENS, L.planOut),
    write: hosted(toks(L.writeDocChars + L.writeNotesChars) + PROMPT_TOKENS + CHUNK_TOKENS, L.writeOut),
    scheme: ((toks(L.schemeNotesChars) + PROMPT_TOKENS + CHUNK_TOKENS * 2) * SCHEME.input + L.schemeOut * SCHEME.output) / 1_000_000,
    // The check runs on a University-hosted model that ELM does not bill (server/pricing.ts), so it takes nothing from an allowance.
    check: 0,
  }
}

/** The ceiling, in pounds, that worstCasePaperGbp must stay under. */
export { PAPER_CEILING_GBP }

/**
 * About what one paper takes from the AI allowance, in pounds, for this much reading. Less than the worst case, which
 * assumes the biggest paper: a 60 mark paper writes about 2,500 tokens of questions and 2,500 of mark scheme.
 */
export function estimatePaperGbp(notesChars: number, documentChars: number): number {
  const L = EXAM_LIMITS
  const plan = (toks(Math.min(notesChars, L.planNotesChars) + Math.min(documentChars, L.planDocChars)) + PROMPT_TOKENS) * HOSTED.input + 600 * HOSTED.output
  const writeChunks = 3
  const write = writeChunks * ((toks(Math.min(notesChars, L.writeNotesChars) + Math.min(documentChars, L.writeDocChars)) + PROMPT_TOKENS + CHUNK_TOKENS) * HOSTED.input + 900 * HOSTED.output)
  const schemeChunks = 2
  const scheme = schemeChunks * ((toks(Math.min(notesChars, L.schemeNotesChars)) + PROMPT_TOKENS + CHUNK_TOKENS * 2) * SCHEME.input + 1_100 * SCHEME.output)
  return gbp((plan + write + scheme) / 1_000_000)
}

// ---------------------------------------------------------------- shared pieces

/** "2 hours", "1 hour 30 minutes", "45 minutes". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const hours = h ? `${h} hour${h === 1 ? '' : 's'}` : ''
  const mins = m ? `${m} minute${m === 1 ? '' : 's'}` : ''
  return [hours, mins].filter(Boolean).join(' ') || '0 minutes'
}

export const marksLabel = (n: number) => `${n} mark${n === 1 ? '' : 's'}`

/** Room left for an answer, in centimetres, in proportion to the marks. */
export const spaceCm = (marks: number) => Math.min(8, Math.max(1.2, Math.round(marks * 9) / 10))

/** The opening line of a question, for the mark scheme to say which one it answers. Empty when it is long or cuts maths in half. */
export function stemOf(text: string): string {
  const first = text.split('\n').find((l) => l.trim())?.trim() ?? ''
  const dollars = (first.match(/\$/g) ?? []).length
  if (first.length <= 110 && dollars % 2 === 0) return first
  // Too long, or the cut would fall inside maths: keep the words up to the first maths or 80 characters.
  const math = first.indexOf('$')
  const head = first.slice(0, math >= 0 ? Math.min(math, 80) : 80)
  const words = math >= 0 && math <= 80 ? head : head.slice(0, Math.max(0, head.lastIndexOf(' ')))
  const cut = words.trim().replace(/[,;:\s]+$/, '')
  return cut.length >= 12 ? `${cut} ...` : ''
}

const paragraphs = (text: string) => text.split('\n').filter((l) => l.trim())
const letter = (i: number) => String.fromCharCode(65 + i)
const partLabel = (p: ExamPart) => `(${p.label})`
const sectionTitle = (title: string) => title

/** Walks the questions in order with their running number, so LaTeX and HTML number them the same way. */
function numbered(paper: ExamPaper): { section: ExamPaper['sections'][number]; first: boolean; question?: ExamQuestion; number: number }[] {
  const out: ReturnType<typeof numbered> = []
  let n = 0
  for (const section of paper.sections) {
    out.push({ section, first: true, number: n })
    for (const question of section.questions) out.push({ section, first: false, question, number: ++n })
  }
  return out
}

// ---------------------------------------------------------------- LaTeX

const PREAMBLE = String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage{lmodern}
\usepackage{mathtools}
\usepackage{amssymb}
\usepackage{bm,cancel,xcolor,textcomp}
\usepackage[a4paper,left=22mm,right=22mm,top=26mm,bottom=24mm]{geometry}
% The number sets the browser's maths checker knows as one letter, which plain LaTeX does not.
\providecommand{\R}{\mathbb{R}}\providecommand{\N}{\mathbb{N}}\providecommand{\Z}{\mathbb{Z}}\providecommand{\Q}{\mathbb{Q}}\providecommand{\C}{\mathbb{C}}
\usepackage{fancyhdr}
\usepackage{lastpage}
\setlength{\parindent}{0pt}
\setlength{\parskip}{5pt}
\setlength{\headheight}{14pt}
\pagestyle{fancy}
\fancyhf{}
\renewcommand{\headrulewidth}{0.4pt}
\fancyfoot[C]{Page \thepage\ of \pageref{LastPage}}
\newcommand{\qmarks}[1]{\hspace*{\fill}\mbox{\textbf{[#1]}}}
% A question: its number in a column of 2em, with every paragraph of the question lined up beside it.
\newenvironment{qbody}{\begin{list}{}{\setlength{\leftmargin}{2em}\setlength{\labelwidth}{2em}\setlength{\labelsep}{0pt}\setlength{\itemsep}{0pt}\setlength{\topsep}{6pt}\setlength{\parsep}{4pt}\renewcommand{\makelabel}[1]{##1\hfil}}}{\end{list}}
% The parts of a question, or the choices of a multiple choice one: labels start under the question's own text.
\newenvironment{parts}{\begin{list}{}{\setlength{\leftmargin}{2.4em}\setlength{\labelwidth}{2.4em}\setlength{\labelsep}{0pt}\setlength{\itemsep}{4pt}\setlength{\topsep}{2pt}\setlength{\parsep}{3pt}\renewcommand{\makelabel}[1]{##1\hfil}}}{\end{list}}`

const para = (text: string) => paragraphs(text).map(markupToLatex).join('\n\n')
const lines = (...l: string[]) => l.filter((x) => x !== '').join('\n')

/** One question, numbered in the same column and with its marks at the same right edge whether it has parts or not. */
function questionLatex(q: ExamQuestion, number: number, view: PaperView): string {
  const total = questionMarks(q)
  const num = `\\item[\\textbf{${number}.}]`
  if (view === 'scheme') {
    if (q.parts.length) {
      return lines(
        '\\begin{qbody}',
        `${num}${stemOf(q.text) ? ` {\\itshape ${markupToLatex(stemOf(q.text))}}` : ''} \\qmarks{${marksLabel(total)}}`,
        '\\begin{parts}',
        ...q.parts.map((p) => `\\item[${partLabel(p)}] ${para(p.answer || 'No model answer was written for this part.')} \\qmarks{${marksLabel(p.marks)}}`),
        '\\end{parts}',
        '\\end{qbody}',
      )
    }
    return lines('\\begin{qbody}', `${num} ${para(q.answer || 'No model answer was written for this question.')} \\qmarks{${marksLabel(total)}}`, '\\end{qbody}')
  }
  const options = q.options?.length ? lines('\\begin{parts}', ...q.options.map((o, i) => `\\item[(${letter(i)})] ${markupToLatex(o)}`), '\\end{parts}') : ''
  return lines(
    '\\begin{qbody}',
    `${num} ${para(q.text)}${q.parts.length ? '' : ` \\qmarks{${marksLabel(total)}}`}`,
    options,
    q.parts.length ? '\\begin{parts}' : '',
    ...q.parts.map((p) => `\\item[${partLabel(p)}] ${para(p.text)} \\qmarks{${marksLabel(p.marks)}}\\par\\vspace{${spaceCm(p.marks)}cm}`),
    q.parts.length ? '\\end{parts}' : '',
    q.parts.length || q.options?.length ? '' : `\\par\\vspace{${spaceCm(total)}cm}`,
    '\\end{qbody}',
  )
}

/** The whole paper, or its mark scheme, as a document that compiles with pdflatex. */
export function paperToLatex(paper: ExamPaper, view: PaperView): string {
  const scheme = view === 'scheme'
  const title = scheme ? `${paper.title}: mark scheme` : paper.title
  const body = numbered(paper)
    .map((row) => {
      if (!row.question) {
        const s = row.section
        return lines(
          `\\bigskip\\par{\\large\\bfseries ${escapeLatex(sectionTitle(s.title))}}\\par`,
          !scheme && s.instructions ? `{\\itshape ${markupToLatex(s.instructions)}}\\par` : '',
        )
      }
      return questionLatex(row.question, row.number, view)
    })
    .join('\n\n')
  const info = scheme ? `Total marks: ${paperMarks(paper)}` : `Time allowed: ${formatDuration(paper.durationMinutes)} \\quad Total marks: ${paperMarks(paper)}`
  const instructions =
    !scheme && paper.instructions.length
      ? lines('\\textbf{Instructions}', '\\begin{itemize}\\setlength{\\itemsep}{2pt}', ...paper.instructions.map((i) => `\\item ${markupToLatex(i)}`), '\\end{itemize}', '\\medskip\\hrule')
      : ''
  return `% Made with Noodle from your notes and past papers. Compile with pdflatex.
${PREAMBLE}
\\fancyhead[L]{${escapeLatex(paper.course || paper.title)}}
\\fancyhead[R]{${escapeLatex(scheme ? 'Mark scheme' : 'Practice paper')}}

\\begin{document}
\\begin{center}
{\\LARGE\\bfseries ${escapeLatex(title)}}\\\\[6pt]
${paper.course ? `{\\large ${escapeLatex(paper.course)}}\\\\[6pt]\n` : ''}${info}${scheme ? `\\\\[6pt]{\\small\\itshape ${escapeLatex(SCHEME_DISCLAIMER)}}` : ''}
\\end{center}
\\hrule
\\medskip
${instructions}

${body}

\\bigskip
\\begin{center}\\textbf{${scheme ? 'End of mark scheme' : 'End of paper'}}\\end{center}
\\end{document}
`
}

// ---------------------------------------------------------------- HTML, paginated

/** The page the PDF is drawn on, in millimetres. */
export const A4 = { width: 210, height: 297, left: 22, right: 22, top: 22, bottom: 22 } as const
export const bodyWidthMm = A4.width - A4.left - A4.right
/** A little of each page is left empty so a block that only just fits is not clipped. */
export const bodyHeightMm = A4.height - A4.top - A4.bottom - 2

export interface Block {
  html: string
  /** Stays on the same page as the block after it (a heading or a question stem). */
  keepNext?: boolean
}

/** Styles for the paper. It is printed black on white whatever the app theme. */
export const EXAM_CSS = `
.ep-sheet { font-family: "Latin Modern Roman", "CMU Serif", "Computer Modern", "Times New Roman", Times, serif; color: #000; font-size: 11pt; line-height: 1.32; background: #fff; }
.ep-sheet p { margin: 0 0 4pt; }
.ep-sheet .ep-head { text-align: center; padding-bottom: 8pt; border-bottom: 0.6pt solid #000; margin-bottom: 4pt; }
.ep-sheet .ep-title { font-size: 20pt; font-weight: 700; line-height: 1.15; }
.ep-sheet .ep-course { font-size: 13pt; margin-top: 4pt; }
.ep-sheet .ep-info { margin-top: 5pt; }
.ep-sheet .ep-note { margin-top: 5pt; font-size: 9pt; font-style: italic; }
.ep-sheet .ep-rules { margin: 7pt 0 0; padding-left: 16pt; text-align: left; list-style: disc; }
.ep-sheet .ep-rules li { margin: 0 0 2pt; }
.ep-sheet .ep-rules-title { margin-top: 8pt; text-align: left; font-weight: 700; }
.ep-sheet .ep-section { font-size: 13.5pt; font-weight: 700; margin-top: 10pt; }
.ep-sheet .ep-section-note { font-style: italic; }
.ep-sheet .ep-row { display: flex; gap: 8pt; justify-content: space-between; align-items: flex-start; }
.ep-sheet .ep-row > .ep-main { flex: 1; min-width: 0; }
.ep-sheet .ep-lead { display: flex; gap: 4pt; }
.ep-sheet .ep-num { font-weight: 700; flex: 0 0 18pt; }
.ep-sheet .ep-body { flex: 1; min-width: 0; }
.ep-sheet .ep-marks { font-weight: 700; white-space: nowrap; }
.ep-sheet .ep-part { display: flex; gap: 8pt; margin: 2pt 0 0 22pt; }
.ep-sheet .ep-label { flex: 0 0 26.4pt; margin-right: -8pt; }
.ep-sheet .ep-opts { margin: 2pt 0 0 22pt; }
.ep-sheet .ep-opt { display: flex; }
.ep-sheet .ep-opt > span:first-child { flex: 0 0 26.4pt; }
.ep-sheet .ep-end { text-align: center; font-weight: 700; margin-top: 14pt; }
.ep-sheet .katex { font-size: 1em; }
.ep-sheet .ep-gap { display: block; }
`

const text = (s: string) => paragraphs(s).map((l) => `<p>${markupToHtml(l)}</p>`).join('')
const gap = (marks: number) => `<span class="ep-gap" style="height:${spaceCm(marks)}cm"></span>`
/** The question number beside its text. */
const lead = (number: number, html: string) => `<div class="ep-lead"><span class="ep-num">${number}.</span><div class="ep-body">${html}</div></div>`
const marksHtml = (n: number) => `<span class="ep-marks">[${marksLabel(n)}]</span>`

function questionBlocks(q: ExamQuestion, number: number, view: PaperView): Block[] {
  const total = questionMarks(q)
  if (view === 'scheme') {
    if (!q.parts.length) {
      return [{ html: `<div class="ep-row"><div class="ep-main">${lead(number, text(q.answer || 'No model answer was written for this question.'))}</div>${marksHtml(total)}</div>` }]
    }
    return [
      { html: `<div class="ep-row"><div class="ep-main">${lead(number, stemOf(q.text) ? `<p class="ep-section-note">${markupToHtml(stemOf(q.text))}</p>` : '')}</div>${marksHtml(total)}</div>`, keepNext: true },
      ...q.parts.map((p) => ({ html: `<div class="ep-part"><span class="ep-label">${partLabel(p)}</span><div class="ep-main" style="flex:1">${text(p.answer || 'No model answer was written for this part.')}</div>${marksHtml(p.marks)}</div>` })),
    ]
  }
  const options = q.options?.length ? `<div class="ep-opts">${q.options.map((o, i) => `<div class="ep-opt"><span>(${letter(i)})</span><span>${markupToHtml(o)}</span></div>`).join('')}</div>` : ''
  const stem = `<div class="ep-row"><div class="ep-main">${lead(number, text(q.text))}</div>${q.parts.length ? '' : marksHtml(total)}</div>${options}`
  if (!q.parts.length) return [{ html: `${stem}${q.options?.length ? '' : gap(total)}` }]
  return [
    { html: stem, keepNext: true },
    ...q.parts.map((p) => ({ html: `<div class="ep-part"><span class="ep-label">${partLabel(p)}</span><div class="ep-main" style="flex:1">${text(p.text)}${gap(p.marks)}</div>${marksHtml(p.marks)}</div>` })),
  ]
}

/** The paper cut into blocks that can be placed on pages, none of which is split. */
export function paperBlocks(paper: ExamPaper, view: PaperView): Block[] {
  const scheme = view === 'scheme'
  const info = scheme ? `Total marks: ${paperMarks(paper)}` : `Time allowed: ${formatDuration(paper.durationMinutes)} &nbsp;&middot;&nbsp; Total marks: ${paperMarks(paper)}`
  const rules = !scheme && paper.instructions.length ? `<div class="ep-rules-title">Instructions</div><ul class="ep-rules">${paper.instructions.map((i) => `<li>${markupToHtml(i)}</li>`).join('')}</ul>` : ''
  const blocks: Block[] = [
    {
      html: `<div class="ep-head"><div class="ep-title">${markupToHtml(scheme ? `${paper.title}: mark scheme` : paper.title)}</div>${paper.course ? `<div class="ep-course">${markupToHtml(paper.course)}</div>` : ''}<div class="ep-info">${info}</div>${scheme ? `<div class="ep-note">${SCHEME_DISCLAIMER}</div>` : ''}</div>${rules}`,
    },
  ]
  for (const row of numbered(paper)) {
    if (!row.question) {
      const s = row.section
      blocks.push({ html: `<div class="ep-section">${markupToHtml(sectionTitle(s.title))}</div>${!scheme && s.instructions ? `<p class="ep-section-note">${markupToHtml(s.instructions)}</p>` : ''}`, keepNext: true })
    } else {
      blocks.push(...questionBlocks(row.question, row.number, view))
    }
  }
  blocks.push({ html: `<div class="ep-end">${scheme ? 'End of mark scheme' : 'End of paper'}</div>` })
  return blocks
}

/**
 * Packs blocks onto pages in order. A block marked keepNext travels with the one after it, so a heading is never
 * left at the foot of a page. A group taller than a page is placed anyway, starting a fresh page. Returns the index
 * of each block on each page.
 */
export function paginate(heights: number[], keepNext: boolean[], limit: number): number[][] {
  const pages: number[][] = [[]]
  let used = 0
  let i = 0
  while (i < heights.length) {
    // The group: blocks that must stay together, ending with the first block that is not keepNext.
    let end = i
    let height = heights[i]
    while (keepNext[end] && end + 1 < heights.length) {
      end++
      height += heights[end]
    }
    const current = pages[pages.length - 1]
    if (used + height > limit && current.length) {
      pages.push([])
      used = 0
    }
    // A group too tall for one page is let through block by block, so nothing is lost.
    if (height > limit) {
      for (let k = i; k <= end; k++) {
        const here = pages[pages.length - 1]
        if (used + heights[k] > limit && here.length) {
          pages.push([])
          used = 0
        }
        pages[pages.length - 1].push(k)
        used += heights[k]
      }
    } else {
      for (let k = i; k <= end; k++) pages[pages.length - 1].push(k)
      used += height
    }
    i = end + 1
  }
  return pages
}

/** The questions of the papers written so far, one short line each, so the next paper does not repeat them. */
export function earlierQuestions(papers: ExamPaper[]): string[] {
  return papers
    .flatMap((p) => p.sections.flatMap((s) => s.questions.map((q) => (stemOf(q.text) || q.text.split('\n')[0] || '').slice(0, 140))))
    .filter(Boolean)
    .slice(0, 80)
}
