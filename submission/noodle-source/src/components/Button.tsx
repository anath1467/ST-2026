import type { ButtonHTMLAttributes, ComponentPropsWithRef, ReactNode } from 'react'
import { motion } from 'motion/react'
import { Link } from 'react-router'
import { useReduceMotion } from '../lib/motionPref'
import { tactile } from '../lib/motion'
import { sfx } from '../lib/sound'

type Variant = 'primary' | 'sky' | 'plain' | 'sakura' | 'good' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-broth text-on-accent',
  sky: 'bg-sky text-on-accent',
  plain: 'bg-surface text-text hover:bg-surface-2',
  sakura: 'bg-sakura text-on-accent',
  good: 'bg-good text-on-accent',
  danger: 'bg-bad text-on-accent',
}

const SIZES: Record<Size, string> = {
  sm: 'min-h-10 px-3.5 text-sm',
  md: 'min-h-12 px-5 text-base',
  lg: 'min-h-14 px-7 text-lg',
}

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', extra = '', animated = false) {
  return [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control border-(length:--bw) border-line font-extrabold select-none',
    'shadow-(--sh-lift-l) transition-[box-shadow,background-color] duration-100 ease-out active:shadow-(--sh-press)',
    animated ? '' : 'motion-safe:transition-[transform,box-shadow,background-color] motion-safe:hover:-translate-y-px motion-safe:active:translate-y-[calc(var(--depth)*0.8)]',
    'disabled:pointer-events-none disabled:opacity-45',
    VARIANTS[variant],
    SIZES[size],
    extra,
  ].join(' ')
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: ReactNode
  silent?: boolean
}

export function Button({ variant = 'primary', size = 'md', icon, className = '', children, onClick, silent, type = 'button', onAnimationStart, onDrag, onDragStart, onDragEnd, ...rest }: Props) {
  const reduce = useReduceMotion()
  return (
    <AnimatedButton
      type={type}
      className={buttonClass(variant, size, className, true)}
      whileHover={reduce || rest.disabled ? undefined : { y: -2 }}
      whileTap={reduce || rest.disabled ? undefined : { y: 3, scale: 0.98 }}
      transition={tactile}
      onClick={(e) => {
        if (!silent) sfx.tap()
        onClick?.(e)
      }}
      nativeProps={{ onAnimationStart, onDrag, onDragStart, onDragEnd }}
      {...rest}
    >
      {icon}
      {children}
    </AnimatedButton>
  )
}

export function ButtonLink({ to, variant = 'primary', size = 'md', icon, className = '', children }: { to: string; variant?: Variant; size?: Size; icon?: ReactNode; className?: string; children: ReactNode }) {
  const reduce = useReduceMotion()
  return (
    <AnimatedLink to={to} className={buttonClass(variant, size, className, true)} onClick={() => sfx.tap()} whileHover={reduce ? undefined : { y: -2 }} whileTap={reduce ? undefined : { y: 3, scale: 0.98 }} transition={tactile}>
      {icon}
      {children}
    </AnimatedLink>
  )
}

const AnimatedButton = motion.create(function NativeButton({ nativeProps, ...props }: Omit<ComponentPropsWithRef<'button'>, 'onAnimationStart' | 'onDrag' | 'onDragStart' | 'onDragEnd'> & { nativeProps: ButtonHTMLAttributes<HTMLButtonElement> }) {
  return <button {...props} {...nativeProps} />
})
const AnimatedLink = motion.create(Link)
