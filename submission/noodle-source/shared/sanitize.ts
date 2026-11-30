// Shared by the browser (right after a file is read) and the server (before anything reaches the AI), because the
// server cannot trust that the browser did it.

// Characters that carry no study content but can do harm in text a person or the AI reads later:
// control codes, bidirectional overrides (they make text display differently from what it says),
// zero-width spaces and the "tag" block (both can hide instructions inside ordinary-looking text).
// Zero-width joiners stay: some scripts and emoji need them. Tab, line feed and carriage return stay too.
const UNSAFE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B\u2060\uFEFF\u202A-\u202E\u2066-\u2069\u{E0000}-\u{E007F}]/gu
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/** The text with the unsafe characters above removed, lone surrogate halves replaced, and symbol-font characters turned into their symbols (see below). */
export function stripUnsafe(text: string): string {
  return mendSymbols(text).replace(UNSAFE, '').replace(LONE_SURROGATE, '\uFFFD')
}

// ---------------------------------------------------------------- symbol fonts
// A PDF or PowerPoint written in Word or PowerPoint sets its logic, maths and bullet symbols in the Symbol and Wingdings fonts. Those
// fonts have no Unicode of their own, so a reader gets the private-use character U+F000 plus the font's character code back, and no
// ordinary font draws it: it shows as a box ("the symbols [] (there exists) and [] (for all)"). The characters are mapped here to the
// symbols they stand for, using Adobe's Symbol encoding.

const GREEK_UPPER = 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ' // 0x41 to 0x5A
const GREEK_LOWER = 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ' // 0x61 to 0x7A
/** 0xA0 to 0xFE, sixteen to a row. An empty entry has no symbol. */
const SYMBOL_HIGH = [
  '€', 'ϒ', '′', '≤', '⁄', '∞', 'ƒ', '♣', '♦', '♥', '♠', '↔', '←', '↑', '→', '↓',
  '°', '±', '″', '≥', '×', '∝', '∂', '•', '÷', '≠', '≡', '≈', '…', '⏐', '⎯', '↵',
  'ℵ', 'ℑ', 'ℜ', '℘', '⊗', '⊕', '∅', '∩', '∪', '⊃', '⊇', '⊄', '⊂', '⊆', '∈', '∉',
  '∠', '∇', '®', '©', '™', '∏', '√', '⋅', '¬', '∧', '∨', '⇔', '⇐', '⇑', '⇒', '⇓',
  '◊', '⟨', '®', '©', '™', '∑', '⎛', '⎜', '⎝', '⎡', '⎢', '⎣', '⎧', '⎨', '⎩', '⎪',
  '', '⟩', '∫', '⌠', '⎮', '⌡', '⎞', '⎟', '⎠', '⎤', '⎥', '⎦', '⎫', '⎬', '⎭',
]
const SYMBOL_LOW: Record<number, string> = { 0x22: '∀', 0x24: '∃', 0x27: '∋', 0x2a: '∗', 0x2d: '−', 0x40: '≅', 0x5c: '∴', 0x5e: '⊥', 0x60: '‾', 0x7e: '∼' }
/** Characters that are bullets in Wingdings and something else in Symbol. Taken as the bullet when a space follows, as the symbol when not. */
const WINGDINGS_BULLET: Record<number, string> = { 0xa7: '▪', 0xd8: '➢', 0xfc: '✓', 0x76: '❖', 0x6c: '●', 0x6e: '■', 0x71: '❑', 0x77: '◆', 0xa8: '◻', 0x9f: '•' }

function symbolFor(code: number): string {
  if (code >= 0xa0 && code <= 0xfe) return SYMBOL_HIGH[code - 0xa0]
  if (code >= 0x41 && code <= 0x5a) return GREEK_UPPER[code - 0x41]
  if (code >= 0x61 && code <= 0x7a) return GREEK_LOWER[code - 0x61]
  if (SYMBOL_LOW[code]) return SYMBOL_LOW[code]
  // Plain letters, digits and punctuation keep their own code.
  return code >= 0x20 && code < 0x7f ? String.fromCharCode(code) : ''
}

/**
 * The text with the symbol-font characters in it replaced by the symbols they stand for. Any other private-use character has nothing a
 * reader could show, and is removed, so no box is left in its place.
 */
export function mendSymbols(text: string): string {
  if (!/[\ue000-\uf8ff]/.test(text)) return text
  return text.replace(/[\ue000-\uf8ff]/g, (ch, at: number) => {
    const code = ch.charCodeAt(0)
    if (code < 0xf020 || code > 0xf0ff) return ''
    const low = code - 0xf000
    const bullet = WINGDINGS_BULLET[low]
    if (bullet && /\s/.test(text[at + 1] ?? '')) return bullet
    return symbolFor(low)
  })
}
