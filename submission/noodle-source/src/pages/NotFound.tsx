import { ButtonLink } from '../components/Button'
import { Noodly } from '../components/Noodly'

export function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="flex flex-col items-center gap-4 text-center">
        <Noodly mood="sad" size={96} />
        <h1 className="font-display text-5xl">This page slipped off the chopsticks</h1>
        <p className="text-soft">The link may be old or mistyped.</p>
        <ButtonLink to="/app">Go to your study sets</ButtonLink>
      </div>
    </main>
  )
}
