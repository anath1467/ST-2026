// Dyslexia-friendly reading mode: the OpenDyslexic typeface plus looser spacing (the spacing rules live in
// index.css under [data-dyslexia='on']). The font is fetched from the jsDelivr CDN the first time the mode is
// switched on, so nobody who leaves it off downloads it. The version is pinned.
const BASE = 'https://cdn.jsdelivr.net/npm/@fontsource/opendyslexic@5.3.0'
export const DYSLEXIA_FONT_FILES = [`${BASE}/400.css`, `${BASE}/700.css`]

type Doc = Pick<Document, 'createElement' | 'head' | 'documentElement' | 'querySelector'>

/** Adds the font's stylesheets once. Safe to call again. */
export function loadDyslexiaFont(doc: Doc = document) {
  for (const href of DYSLEXIA_FONT_FILES) {
    if (doc.querySelector(`link[href="${href}"]`)) continue
    const link = doc.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    // The page reads fine in its normal font if the CDN cannot be reached, so a failure is not worth reporting.
    link.crossOrigin = 'anonymous'
    doc.head.appendChild(link)
  }
}

/** Turns the mode on or off for the whole page. */
export function applyDyslexia(on: boolean, doc: Doc = document) {
  if (on) loadDyslexiaFont(doc)
  doc.documentElement.dataset.dyslexia = on ? 'on' : 'off'
}
