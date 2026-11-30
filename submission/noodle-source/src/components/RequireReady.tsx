import { useApp } from '../store/app'
import { Noodly } from './Noodly'
import { SignInGate } from './SignInGate'

function Booting() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status">
      <div className="flex flex-col items-center gap-3">
        <Noodly mood="think" size={72} />
        <p className="font-bold text-soft">Warming up the broth</p>
      </div>
    </div>
  )
}

export function RequireReady({ children }: { children: React.ReactNode }) {
  const status = useApp((s) => s.status)
  if (status === 'signin') return <SignInGate link={false} />
  return status === 'ready' ? children : <Booting />
}

