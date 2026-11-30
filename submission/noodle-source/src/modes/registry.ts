import { Article, Cards, Crosshair, Graph, HourglassHigh, Lightning, LinkSimpleHorizontal, MagnifyingGlass, PuzzlePiece, Question, Radio, Stack, Timer, Intersect, type Icon } from '@phosphor-icons/react'
import type { GenerateOptions, ModeId } from '../../shared/types'

export type ModeGroup = 'learn' | 'ramen-run' | 'cram'

export interface ModeMeta {
  id: ModeId
  name: string
  blurb: string
  group: ModeGroup
  icon: Icon
  /** Tile colour, from the token palette. */
  tint: string
  counts?: number[]
  difficulty?: boolean
  detail?: boolean
  defaults: GenerateOptions
  countLabel?: string
}

export const MODES: Record<ModeId, ModeMeta> = {
  summary: {
    id: 'summary',
    name: 'Summary',
    blurb: 'The key ideas, ready in two minutes of reading.',
    group: 'learn',
    icon: Article,
    tint: 'bg-surface',
    detail: true,
    defaults: { detail: 'standard' },
  },
  flashcards: {
    id: 'flashcards',
    name: 'Flashcards',
    blurb: 'Flip, recall, and repeat the ones you miss.',
    group: 'learn',
    icon: Cards,
    tint: 'bg-sky',
    counts: [5, 10, 15, 25],
    countLabel: 'Cards',
    difficulty: true,
    defaults: { count: 10, difficulty: 'medium' },
  },
  layered: {
    id: 'layered',
    name: 'Layered Cards',
    blurb: 'Pull the chopsticks for a hint, then the answer.',
    group: 'learn',
    icon: Stack,
    tint: 'bg-surface',
    counts: [5, 8, 12],
    countLabel: 'Cards',
    difficulty: true,
    defaults: { count: 8, difficulty: 'medium' },
  },
  podcast: {
    id: 'podcast',
    name: 'Noodle Radio',
    blurb: 'A 60-second chat between two hosts about your notes.',
    group: 'learn',
    icon: Radio,
    tint: 'bg-sakura',
    defaults: {},
  },
  mindmap: {
    id: 'mindmap',
    name: 'Untangle Canvas',
    blurb: 'Master each concept to straighten the tangled web.',
    group: 'learn',
    icon: Graph,
    tint: 'bg-surface',
    defaults: {},
  },
  match: {
    id: 'match',
    name: 'Match the Strands',
    blurb: 'Pair every term with its meaning against the clock.',
    group: 'ramen-run',
    icon: LinkSimpleHorizontal,
    tint: 'bg-sky',
    counts: [4, 6, 8, 10],
    countLabel: 'Pairs',
    defaults: { count: 6 },
  },
  fillblanks: {
    id: 'fillblanks',
    name: 'Fill in the Gaps',
    blurb: 'Type the missing key terms back into the summary.',
    group: 'ramen-run',
    icon: PuzzlePiece,
    tint: 'bg-surface',
    difficulty: true,
    defaults: { difficulty: 'medium' },
  },
  speed: {
    id: 'speed',
    name: 'Speed Slurp',
    blurb: '60 seconds. Answer as many as you can.',
    group: 'ramen-run',
    icon: Lightning,
    tint: 'bg-broth',
    difficulty: true,
    defaults: { count: 20, difficulty: 'easy' },
  },
  aim: {
    id: 'aim',
    name: 'Target Practice',
    blurb: 'Shoot the right answer out of moving targets. Hit a wrong one and you lose points.',
    group: 'ramen-run',
    icon: Crosshair,
    tint: 'bg-sakura',
    difficulty: true,
    defaults: { count: 20, difficulty: 'easy' },
  },
  quiz: {
    id: 'quiz',
    name: 'Timed Quiz',
    blurb: 'Beat the clock on every question. Faster means more XP.',
    group: 'ramen-run',
    icon: Timer,
    tint: 'bg-surface',
    counts: [5, 10, 15, 25],
    countLabel: 'Questions',
    difficulty: true,
    defaults: { count: 10, difficulty: 'medium' },
  },
  errors: {
    id: 'errors',
    name: 'Error Check',
    blurb: 'Three sentences are lying. Find them.',
    group: 'ramen-run',
    icon: MagnifyingGlass,
    tint: 'bg-surface',
    defaults: {},
  },
  jeopardy: {
    id: 'jeopardy',
    name: 'Jeopardy',
    blurb: 'Read the clue, then type the question. Hints and analogies cost XP.',
    group: 'ramen-run',
    icon: Question,
    tint: 'bg-sakura',
    counts: [2, 3, 4],
    countLabel: 'Categories',
    difficulty: true,
    defaults: { count: 3, difficulty: 'medium' },
  },
  fusion: {
    id: 'fusion',
    name: 'Fusion',
    blurb: 'Questions that need ideas from several of your topics at once.',
    group: 'learn',
    icon: Intersect,
    tint: 'bg-sky',
    counts: [6, 10, 15],
    countLabel: 'Questions',
    difficulty: true,
    defaults: { count: 10, difficulty: 'medium' },
  },
  cram: {
    id: 'cram',
    name: 'Instant Ramen',
    blurb: 'A 3-minute cram on the highest-yield ideas, with music and double XP.',
    group: 'cram',
    icon: HourglassHigh,
    tint: 'bg-lantern',
    defaults: { count: 25 },
  },
}

export const GROUPS: { id: ModeGroup; name: string; modes: ModeId[] }[] = [
  { id: 'learn', name: 'Learn it', modes: ['summary', 'flashcards', 'layered', 'podcast', 'mindmap'] },
  { id: 'ramen-run', name: 'Ramen Run', modes: ['match', 'fillblanks', 'speed', 'aim', 'quiz', 'errors', 'jeopardy'] },
]
