export function Wordmark({ size = 'md' }: { size?: 'md' | 'xl' }) {
  const cls = size === 'xl' ? 'text-[clamp(3.5rem,11vw,7rem)] [text-shadow:5px_5px_0_var(--wordmark-shadow)]' : 'text-[1.9rem] [text-shadow:3px_3px_0_var(--wordmark-shadow)]'
  return (
    <span className={`font-(family-name:--font-brand) leading-none tracking-wide text-text ${cls}`} aria-label="Noodle">
      N<span className="text-sky">O</span>ODLE
    </span>
  )
}

export const SITE_URL = 'https://noodle-react.vercel.app/'

export function LogoLink({ href = SITE_URL }: { href?: string }) {
  return (
    <a href={href} className="rounded-xl transition-transform duration-200 hover:-rotate-2" aria-label="Noodle home">
      <Wordmark />
    </a>
  )
}
