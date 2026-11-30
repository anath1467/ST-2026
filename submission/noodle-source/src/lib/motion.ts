import type { Transition } from 'motion/react'

export const arrival: Transition = { duration: 0.3, ease: [0.16, 1, 0.3, 1] }
export const tactile: Transition = { type: 'spring', stiffness: 460, damping: 30, mass: 0.7 }
export const dismiss: Transition = { duration: 0.14, ease: 'easeOut' }
