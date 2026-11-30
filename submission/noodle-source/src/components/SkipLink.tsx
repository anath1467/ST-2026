/** The first thing a keyboard or screen reader user reaches: a way past the navigation to the page itself. */
export function SkipLink() {
  return (
    <a
      href="#main"
      onClick={(e) => {
        // A plain #main link would change the address and the router would treat it as a new page.
        e.preventDefault()
        const main = document.getElementById('main')
        main?.focus()
        main?.scrollIntoView({ block: 'start' })
      }}
      className="fixed left-3 top-3 z-[100] -translate-y-24 rounded-full border-(length:--bw) border-line bg-broth px-5 py-3 font-extrabold text-on-accent shadow-(--sh-offset-s) focus:translate-y-0"
    >
      Skip to main content
    </a>
  )
}
