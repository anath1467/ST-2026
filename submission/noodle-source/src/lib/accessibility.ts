// The reading and display aids in Settings. Each one is a data attribute on <html>, and the rules that act on them
// live in index.css, so switching one is only a matter of setting the attribute.
import type { Accessibility } from '../store/settings'

type Doc = Pick<Document, 'documentElement'>

/** Marks the page with the chosen aids. Nothing is marked for an option that is left at its default. */
export function applyAccessibility(a11y: Accessibility, doc: Doc = document) {
  const data = doc.documentElement.dataset
  const set = (key: string, value: string | null) => {
    if (value === null) delete data[key]
    else data[key] = value
  }
  set('textSize', a11y.textSize === 'normal' ? null : a11y.textSize)
  set('spacing', a11y.wideSpacing ? 'wide' : null)
  set('focus', a11y.strongFocus ? 'strong' : null)
  set('targets', a11y.largeTargets ? 'large' : null)
  set('solid', a11y.solidBackgrounds ? 'on' : null)
}

/** The page's own heading, for the title and for announcing where a screen reader user has landed. */
export function pageHeading(root: ParentNode = document): string {
  return root.querySelector('main h1')?.textContent?.trim() ?? ''
}

export function pageTitle(heading: string): string {
  return heading ? `${heading} · Noodle` : 'Noodle'
}
