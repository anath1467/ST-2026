/** Extract visible RTF text, omitting font tables, embedded pictures and field instructions. */
export function rtfText(input: string): string {
  if (!input.trimStart().startsWith('{\\rtf')) throw new Error('That file is not a real RTF document.')
  let skip = false, uc = 1, fallback = 0, out = ''
  const stack: { skip: boolean; uc: number }[] = []
  const hidden = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'footer', 'fldinst', 'datastore', 'themedata'])
  const emit = (s: string) => { if (fallback) fallback--; else if (!skip) out += s }
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (c === '{') { stack.push({ skip, uc }); continue }
    if (c === '}') { const state = stack.pop(); if (state) ({ skip, uc } = state); continue }
    if (c !== '\\') { if (c !== '\n' && c !== '\r') emit(c); continue }
    const next = input[++i]
    if ('{}\\'.includes(next ?? '\0')) { emit(next); continue }
    if (next === '*') { skip = true; continue }
    if (next === "'") { const hex = input.slice(i + 1, i + 3); if (/^[a-f\d]{2}$/i.test(hex)) { emit(new TextDecoder('windows-1252').decode(new Uint8Array([parseInt(hex, 16)]))); i += 2 } continue }
    if (next === '~') { emit(' '); continue }
    const token = /^([a-z]+)(-?\d+)? ?/i.exec(input.slice(i))
    if (!token) continue
    i += token[0].length - 1
    const word = token[1], n = Number(token[2])
    if (hidden.has(word)) skip = true
    else if (word === 'bin' && n > 0) i += n
    else if (word === 'uc') uc = Math.max(0, Math.min(n, 16))
    else if (word === 'u') { if (!skip) out += String.fromCharCode(n < 0 ? n + 65536 : n); fallback = uc }
    else if (word === 'par' || word === 'line') emit('\n')
    else if (word === 'tab') emit('\t')
    else if (word === 'emdash') emit('—')
    else if (word === 'endash') emit('–')
    else if (word === 'bullet') emit('•')
  }
  return out.trim()
}
