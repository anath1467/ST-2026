// Repairs the LaTeX in text an AI wrote, before it is shown or turned into a .tex file. Used by the server when it cleans a
// reply and by the browser when it draws one, so text saved before a repair existed is mended as well.
//
// The text uses a small markup: maths in LaTeX between single dollar signs, and plain text everywhere else. Models get this
// wrong in a few steady ways, none of which the maths checker (KaTeX) notices, because the wrong text is valid LaTeX:
//
//   - every backslash written twice, so "\neq" arrives as "\\neq", which LaTeX reads as a line break followed by "neq";
//   - a backslash lost to JSON, where "\neq" is a new line and "eq", "\theta" a tab and "heta", "\times" a tab and "imes";
//   - the wrong delimiters: \( ... \), \[ ... \] (also doubled, as \\[ ... \\]) and $$ ... $$ instead of $ ... $;
//   - a percent sign in maths, which LaTeX reads as the start of a comment that swallows the closing dollar sign.

import { mendSymbols } from './sanitize.js'

/** LaTeX commands that models use in maths, which are safe to recognise by name. */
const COMMANDS = [
  // Greek
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'varpi', 'rho', 'varrho', 'sigma', 'varsigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
  'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega',
  // Relations and operators
  'neq', 'ne', 'leq', 'le', 'geq', 'ge', 'll', 'gg', 'approx', 'equiv', 'sim', 'simeq', 'cong', 'propto', 'times', 'div', 'cdot', 'pm', 'mp', 'ast', 'star', 'circ', 'bullet', 'oplus', 'otimes', 'ominus',
  'cup', 'cap', 'setminus', 'subset', 'subseteq', 'supset', 'supseteq', 'in', 'notin', 'ni', 'emptyset', 'varnothing', 'forall', 'exists', 'nexists', 'neg', 'lnot', 'land', 'lor', 'wedge', 'vee',
  'implies', 'impliedby', 'iff', 'to', 'gets', 'mapsto', 'rightarrow', 'leftarrow', 'leftrightarrow', 'Rightarrow', 'Leftarrow', 'Leftrightarrow', 'longrightarrow', 'longleftarrow', 'uparrow', 'downarrow',
  'infty', 'partial', 'nabla', 'angle', 'perp', 'parallel', 'mid', 'nmid', 'triangle', 'therefore', 'because', 'ldots', 'cdots', 'vdots', 'ddots', 'dots', 'prime', 'degree',
  // Functions
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf', 'det', 'gcd', 'lcm', 'arg', 'deg', 'dim', 'ker', 'mod', 'bmod', 'pmod', 'Pr',
  // Structure and styles
  'frac', 'dfrac', 'tfrac', 'cfrac', 'sqrt', 'sum', 'prod', 'int', 'oint', 'iint', 'iiint', 'binom', 'choose', 'over', 'left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'langle', 'rangle', 'lfloor', 'rfloor', 'lceil', 'rceil',
  'begin', 'end', 'text', 'textbf', 'textit', 'textrm', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathtt', 'mathcal', 'mathbb', 'mathfrak', 'boldsymbol', 'bm', 'operatorname', 'vec', 'hat', 'bar', 'overline', 'underline', 'tilde',
  'widetilde', 'widehat', 'dot', 'ddot', 'overrightarrow', 'overbrace', 'underbrace', 'cancel', 'quad', 'qquad', 'hline', 'ce',
]
const NAMES = new Set(COMMANDS)
const NAME_PATTERN = [...COMMANDS].sort((a, b) => b.length - a.length).join('|')

/** What the control characters in a JSON string stand for, when a backslash and a letter were read as an escape. */
const ESCAPED: Record<string, string> = { '\n': 'n', '\t': 't', '\b': 'b', '\f': 'f', '\r': 'r' }

/** Maths between single dollar signs. */
const MATH = /\$([^$]+)\$/g

/**
 * Control characters other than a tab and a new line. They have no place in text for a sheet or a paper: they draw as boxes,
 * the XML a PDF is drawn from cannot hold them (the export fails), and pdflatex stops on them ("invalid character").
 */
// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f￾￿]/g

/**
 * The text as a sheet or a paper can print it: control characters removed, and the private-use characters that symbol fonts leave in
 * slides and PDFs turned into the symbols they stand for (see shared/sanitize.ts), since both draw as boxes.
 */
export function stripControls(text: string): string {
  return mendSymbols(text).replace(CONTROLS, '')
}

/** A backslash and a letter that JSON turned into a control character, with the rest of the word, when together they spell a command. */
function mendControls(text: string, controls = /[\n\t\b\f\r]/.source): string {
  return text.replace(new RegExp(`(${controls})([A-Za-z]+)`, 'g'), (whole, control: string, word: string) => (NAMES.has(ESCAPED[control] + word) ? `\\${ESCAPED[control]}${word}` : whole))
}

/** The maths between two dollar signs, mended. Everything the text-mode repairs below cannot know about is left as it is. */
function repairMath(expr: string): string {
  let out = expr
  // "\" and a letter that JSON turned into a control character and the rest of the word, like a tab and "heta".
  out = mendControls(out)
  // Every backslash written twice: a doubled backslash before a command, or before a bracket or spacing that is never a line break.
  out = out.replace(new RegExp(`\\\\\\\\(?=(?:${NAME_PATTERN})(?![A-Za-z]))`, 'g'), '\\')
  out = out.replace(/\\\\(?=[{}|,;!])/g, '\\')
  // Whatever new lines are left cannot be in the middle of inline maths.
  out = out.replace(/[\n\r]+/g, ' ').replace(/[\t\b\f]/g, ' ')
  // A percent sign starts a comment in LaTeX, which would swallow the closing dollar sign.
  out = out.replace(/(^|[^\\])%/g, '$1\\%')
  return balanceBraces(out).trim()
}

/**
 * Braces that match: a closing brace with nothing to close is dropped, and one that was never closed, like the "}" missing in
 * "\mathrm{kg", is added at the end. A brace after a backslash is a symbol, not a group, and is left alone.
 */
export function balanceBraces(expr: string): string {
  let depth = 0
  let out = ''
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]
    if (ch === '\\') {
      out += ch + (expr[i + 1] ?? '')
      i++
    } else if (ch === '{') {
      depth++
      out += ch
    } else if (ch === '}') {
      if (depth === 0) continue
      depth--
      out += ch
    } else {
      out += ch
    }
  }
  // A group that would be closed with nothing in it, like the end of a cut-off fraction, is not mended: an empty fraction
  // would look like a result, and the text is better shown as it is.
  if (depth > 0 && out.endsWith('{')) return expr
  return out + '}'.repeat(depth)
}

/** Text outside any maths: the delimiters models use instead of dollar signs, as dollar signs. */
function repairOutside(text: string): string {
  // A backspace or form feed is a command's backslash and a letter that JSON read as an escape, since neither ever means anything in
  // prose. Any other control character is dropped, so it can neither draw as a box nor stop the PDF and the LaTeX.
  return stripControls(mendControls(text, '[\\b\\f]'))
    // A new line written as a backslash and an n, which is how a doubled backslash in JSON arrives. Left alone before a lowercase letter,
    // where it could be a command like \nu or the start of a path.
    .replace(/\\{1,2}n(?![a-z])/g, '\n')
    .replace(/\$\$([\s\S]+?)\$\$/g, (_m, inner: string) => `$${inner.trim()}$`)
    .replace(/\\{1,2}\[([\s\S]+?)\\{1,2}\]/g, (_m, inner: string) => `$${inner.trim()}$`)
    .replace(/\\{1,2}\(([\s\S]+?)\\{1,2}\)/g, (_m, inner: string) => `$${inner.trim()}$`)
}

/**
 * Text with its LaTeX mended. A line with no maths and none of the faults above comes back exactly as it was, so it is
 * safe to run on text that is not maths at all.
 */
export function repairMarkup(text: string): string {
  if (!/[$\\\n\t\b\f\r-]/.test(text) && !new RegExp(CONTROLS.source).test(text)) return text
  // $$ ... $$ first, since it would otherwise be read as an empty pair of dollar signs.
  const pairs = text.replace(/\$\$([\s\S]+?)\$\$/g, (_m, inner: string) => `$${inner.trim()}$`)
  return pairs
    .split(/(\$[^$]+\$)/)
    .map((part, i) => (i % 2 === 1 ? `$${repairMath(part.slice(1, -1))}$` : repairOutside(part)))
    .join('')
}

/**
 * Might the text have maths outside its dollar signs? The repairs above only mend what is between dollar signs, so a formula
 * written with none, or one that lost its backslash ("frac{1}{2}"), cannot be mended by them. This is only a cheap first look at
 * whether to ask the AI to typeset the text: the AI decides what is maths, and is told to leave text that is not.
 */
export function hasStrayMaths(text: string): boolean {
  const outside = repairMarkup(text).replace(/\$[^$]+\$/g, ' ')
  // A backslash command or symbol, a ^ or _, a dollar sign with no partner, or a word with a group of braces stuck to it.
  return /\\[A-Za-z,;:!{}()[\]|]|[\^_$\b\f]|[A-Za-z]\{[^}]*\}/.test(outside)
}

/** Does the text still have a doubled backslash before a command in its maths? For tests. */
export function hasDoubledBackslash(text: string): boolean {
  return [...text.matchAll(MATH)].some((m) => new RegExp(`\\\\\\\\(?:${NAME_PATTERN})(?![A-Za-z])`).test(m[1]))
}

/**
 * Is the typeset text the same text? Typesetting only adds dollar signs and backslashes, so what is left once those and the
 * braces are taken out is about as long as it was. A text that came back much shorter or longer was rewritten, which is not
 * what was asked, and the original is kept.
 */
export function keepsWords(before: string, after: string): boolean {
  const bare = (s: string) => s.replace(/[\s$\\{}]/g, '').length
  const was = bare(before)
  return was > 0 && bare(after) >= was * 0.7 && bare(after) <= was * 1.3
}

/**
 * Is the mended line the same line? Mending adds dollar signs and backslashes and may spell out a symbol that was a box, so what is left
 * once those are taken out is about as long as it was, give or take a few characters. One that came back much longer or shorter was
 * rewritten, which was not asked, and the original is kept.
 */
export function keepsLine(before: string, after: string): boolean {
  const bare = (s: string) => s.replace(/[\s$\{}]/g, '').length
  const was = bare(before)
  const slack = Math.max(14, Math.round(was * 0.3))
  return was > 0 && Math.abs(bare(after) - was) <= slack
}
