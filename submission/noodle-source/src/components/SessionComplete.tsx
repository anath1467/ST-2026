import { Fire } from '@phosphor-icons/react'
import { animate, motion, useMotionValue, useReducedMotionConfig, useTransform } from 'motion/react'
import { useEffect, useState } from 'react'
import { ingredients, levelFromXp, liveStreak, newlyUnlocked } from '../lib/progress'
import { sfx } from '../lib/sound'
import type { AwardResult } from '../store/app'
import { Bowl } from './Bowl'
import { Button } from './Button'
import { Noodly } from './Noodly'

function CountUp({ to, delay = 0 }: { to: number; delay?: number }) {
  const value = useMotionValue(0)
  const rounded = useTransform(value, (v) => Math.round(v))
  const [text, setText] = useState('0')
  useEffect(() => rounded.on('change', (v) => setText(String(v))), [rounded])
  useEffect(() => {
    const controls = animate(value, to, { duration: 1.1, delay, ease: [0.16, 1, 0.3, 1] })
    return () => controls.stop()
  }, [to, delay, value])
  return <span className="tabular">{text}</span>
}

interface Props {
  headline: string
  detail?: string
  xp: number
  result: AwardResult | null
  onAgain: () => void
  onDone: () => void
}

export function SessionComplete({ headline, detail, xp, result, onAgain, onDone }: Props) {
  const reduce = useReducedMotionConfig()
  const goal = result?.after.dailyGoal ?? 50
  const before = Math.min(1, (result?.todayBefore ?? 0) / goal)
  const after = Math.min(1, (result?.todayAfter ?? 0) / goal)
  const leveledUp = result ? levelFromXp(result.after.xp) > levelFromXp(result.before.xp) : false
  const unlocked = result ? newlyUnlocked(result.before, result.after) : []
  const streakStarted = result ? result.before.lastStudyDate !== result.after.lastStudyDate : false
  const goalHit = before < 1 && after >= 1
  const toppings = result ? ingredients(result.after).filter((i) => i.unlocked).map((i) => i.id) : []

  useEffect(() => {
    const timers = [window.setTimeout(() => sfx.correct(), 300)]
    if (streakStarted) timers.push(window.setTimeout(() => sfx.streak(), 1300))
    if (leveledUp || unlocked.length) timers.push(window.setTimeout(() => sfx.levelUp(), 1900))
    return () => timers.forEach(window.clearTimeout)
  }, [streakStarted, leveledUp, unlocked.length])

  return (
    <motion.section
      initial={{ opacity: 0, y: reduce ? 0 : 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="panel mx-auto max-w-2xl overflow-hidden"
      aria-labelledby="done-title"
    >
      <div className="grid gap-6 px-6 pb-6 pt-8 sm:grid-cols-[auto_1fr] sm:items-center sm:px-10">
        <Noodly mood="cheer" size={92} className="mx-auto" />
        <div className="text-center sm:text-left">
          <h2 id="done-title" className="font-display text-4xl leading-tight">
            {headline}
          </h2>
          {detail && <p className="mt-1 text-soft">{detail}</p>}
        </div>
      </div>

      <div className="grid gap-4 border-t-(length:--bw) border-line bg-bg-deep/40 px-6 py-6 sm:grid-cols-[1fr_auto] sm:px-10">
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-sm font-bold text-soft">XP earned</p>
            <p className="font-display text-6xl text-accent-text">
              +<CountUp to={xp} />
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between text-sm font-bold">
              <span className="text-soft">Today's goal</span>
              <span className="tabular">
                <CountUp to={result?.todayAfter ?? 0} delay={0.3} /> / {goal} XP
              </span>
            </div>
            <div className="mt-2 h-5 overflow-hidden rounded-full border-(length:--bw) border-line bg-surface-2">
              <motion.div
                className="h-full rounded-full bg-broth"
                initial={{ width: `${before * 100}%` }}
                animate={{ width: `${after * 100}%` }}
                transition={{ duration: 1.1, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
            {goalHit && <p className="mt-2 font-bold text-good">Daily goal done.</p>}
          </div>

          {result && (
            <motion.p
              className="flex items-center gap-2 font-bold"
              initial={{ opacity: 0, scale: reduce ? 1 : 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 1.2, type: 'spring', stiffness: 300, damping: 15 }}
            >
              <Fire weight="fill" size={28} className="text-lantern" aria-hidden />
              {streakStarted ? `Streak: ${liveStreak(result.after)} ${liveStreak(result.after) === 1 ? 'day' : 'days'}. See you tomorrow.` : `Streak safe at ${liveStreak(result.after)} days.`}
            </motion.p>
          )}

          {(leveledUp || unlocked.length > 0) && (
            <motion.div initial={{ opacity: 0, y: reduce ? 0 : 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.8 }} className="rounded-control border-(length:--bw) border-line bg-sakura px-4 py-3 font-bold text-on-accent">
              {leveledUp && <p>Level {levelFromXp(result!.after.xp)} reached.</p>}
              {unlocked.map((i) => (
                <p key={i.id}>New topping: {i.name}.</p>
              ))}
            </motion.div>
          )}
          {!result && xp > 0 && <p className="text-sm text-soft">Your XP could not be saved. Check your connection.</p>}
        </div>
        <Bowl level={after} toppings={toppings} size={180} steaming={after >= 1} className="mx-auto self-center" />
      </div>

      <div className="flex flex-wrap justify-end gap-3 border-t-(length:--bw) border-line px-6 py-5 sm:px-10">
        <Button variant="plain" onClick={onAgain}>
          Play again
        </Button>
        <Button onClick={onDone}>Continue</Button>
      </div>
    </motion.section>
  )
}
