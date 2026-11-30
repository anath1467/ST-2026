import { useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * Text that shrinks until it fits its box, for answers with long unbroken words like
 * "SerializationFeature.WRITE_DATES_AS_TIMESTAMPS". If even the smallest size is too wide,
 * the word breaks rather than spilling out.
 */
export function FitText({ children, min = 0.6, className = '' }: { children: ReactNode; min?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let width = -1
    const fit = () => {
      // Only refit when the available width changes, not when our own font size does.
      if (el.clientWidth === width) return
      width = el.clientWidth
      el.style.fontSize = ''
      el.style.overflowWrap = 'normal'
      let scale = 1
      while (scale > min && el.scrollWidth > el.clientWidth + 1) {
        scale = Math.max(min, scale - 0.05)
        el.style.fontSize = `${scale}em`
      }
      if (el.scrollWidth > el.clientWidth + 1) el.style.overflowWrap = 'anywhere'
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [children, min])

  return (
    <span ref={ref} className={`block min-w-0 leading-snug ${className}`}>
      {children}
    </span>
  )
}
