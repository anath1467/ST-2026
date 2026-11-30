// Fits a cheat sheet onto one or two pages by laying it out for real, in columns, and measuring how far it
// runs. The largest type that fits wins; if even the smallest readable type runs over, the least important
// points are left out until it fits. The LaTeX file is written with the same sizes.
import { itemCount, LEADING, PAGE, sheetHtml, trim, type Layout, type Sheet } from './cheatsheet'

/** Smallest and largest body text tried, in points. The example sheet uses 5.5. */
export const MIN_FONT = 5
export const MAX_FONT = 8
/** A little of each column is left empty so LaTeX, whose line breaking differs slightly, still fits. */
export const SLACK = 0.97

const MM = 96 / 25.4
export const contentWidth = PAGE.width - 2 * PAGE.margin
export const contentHeight = (PAGE.height - 2 * PAGE.margin) * SLACK

/** Inline styles for the column strip. One strip holds the whole sheet; each page shows a window onto it. */
export function stripStyle(layout: Pick<Layout, 'columns' | 'fontPt'>): Partial<CSSStyleDeclaration> & Record<string, string> {
  return {
    width: `${contentWidth}mm`,
    height: `${contentHeight}mm`,
    columnCount: String(layout.columns),
    columnGap: `${PAGE.gap}mm`,
    columnFill: 'auto',
    fontSize: `${layout.fontPt}pt`,
    lineHeight: String(LEADING),
  }
}

/** How far the next page's window moves along the strip. */
export const pageShift = contentWidth + PAGE.gap

/** Pages the sheet needs at the strip's current size: the columns it filled, divided by columns per page. */
function pagesUsed(strip: HTMLElement, columns: number): number {
  const pitch = ((contentWidth + PAGE.gap) / columns) * MM
  const used = Math.max(1, Math.round((strip.scrollWidth + PAGE.gap * MM) / pitch))
  return Math.ceil(used / columns)
}

export interface Fit {
  sheet: Sheet
  fontPt: number
  pages: number
  /** Points left out to make it fit. */
  trimmed: number
}

/**
 * Finds the best fit for the sheet. `host` must be in the document (it can be off screen) and is used as
 * scratch space. Runs synchronously: a few dozen layouts of one element.
 */
export function fitSheet(host: HTMLElement, sheet: Sheet, layout: Pick<Layout, 'pages' | 'columns'>): Fit {
  host.innerHTML = ''
  const strip = document.createElement('div')
  strip.className = 'cs-strip'
  host.appendChild(strip)

  let html = ''
  const show = (s: Sheet) => {
    html = sheetHtml(s)
    strip.innerHTML = html
  }
  const pagesAt = (font: number) => {
    Object.assign(strip.style, stripStyle({ columns: layout.columns, fontPt: font }))
    return pagesUsed(strip, layout.columns)
  }
  // The largest font, to a twentieth of a point, at which the current content fits.
  const largest = () => {
    let lo = MIN_FONT
    let hi = MAX_FONT
    if (pagesAt(hi) <= layout.pages) return hi
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2
      if (pagesAt(mid) <= layout.pages) lo = mid
      else hi = mid
    }
    return Math.floor(lo * 20) / 20
  }

  show(sheet)
  if (pagesAt(MIN_FONT) <= layout.pages) {
    const fontPt = largest()
    host.innerHTML = ''
    return { sheet, fontPt, pages: pagesAt(fontPt), trimmed: 0 }
  }

  // Too much for the page even at the smallest type: find the fewest points to leave out.
  const total = itemCount(sheet.sections)
  let lo = 1
  let hi = Math.max(1, total - 1)
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    show({ ...sheet, sections: trim(sheet.sections, mid) })
    if (pagesAt(MIN_FONT) <= layout.pages) hi = mid
    else lo = mid + 1
  }
  const fitted = { ...sheet, sections: trim(sheet.sections, lo) }
  show(fitted)
  const fontPt = largest()
  const pages = pagesAt(fontPt)
  host.innerHTML = ''
  return { sheet: fitted, fontPt, pages, trimmed: total - itemCount(fitted.sections) }
}
