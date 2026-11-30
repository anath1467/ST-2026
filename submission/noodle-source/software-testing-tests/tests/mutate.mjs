// Run from the project root. Change one rule, run the tests, then restore the file.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const COMPARISON = 'change comparison'
const NUMBER = 'change number'
const MATHS = 'change maths'
const VARIABLE = 'change variable'
const DELETE = 'delete line'

// Each pair gives the original and replacement code.
const MUTANTS = [
  // Level rules (R2).
  /**
   * Makes a level start one XP late to see whether the exact boundary is checked.
   */
  { id: 'M1', change: COMPARISON, file: 'src/lib/progress.ts', from: 'while (xpForLevel(level + 1) <= xp)', to: 'while (xpForLevel(level + 1) < xp)' },
  /**
   * Lowers the XP needed for each level by changing the level formula.
   */
  { id: 'M2', change: NUMBER, file: 'src/lib/progress.ts', from: 'return 50 * level * (level - 1)', to: 'return 50 * level * (level - 2)' },
  /**
   * Raises the XP needed for each level by changing the level formula.
   */
  { id: 'M3', change: MATHS, file: 'src/lib/progress.ts', from: 'return 50 * level * (level - 1)', to: 'return 50 * level * (level + 1)' },
  /**
   * Triples game XP where the rule calls for doubling it.
   */
  { id: 'M4', change: NUMBER, file: 'src/lib/progress.ts', from: 'export const XP_BOOST = 2', to: 'export const XP_BOOST = 3' },
  /**
   * Adds the same XP award twice to the lifetime total.
   */
  { id: 'M5', change: MATHS, file: 'src/lib/progress.ts', from: 'xp: profile.xp + amount,', to: 'xp: profile.xp + amount * 2,' },
  // Purchase rules (R3).
  /**
   * Refuses a purchase even when the balance exactly matches the price.
   */
  { id: 'M6', change: COMPARISON, file: 'src/lib/progress.ts', from: 'if (availableXp(profile) < item.price)', to: 'if (availableXp(profile) <= item.price)' },
  /**
   * Checks only whether an item was bought, overlooking items already earned for free.
   */
  { id: 'M7', change: VARIABLE, file: 'src/lib/progress.ts', from: 'if (item.unlocked) throw', to: 'if (item.owned) throw' },
  /**
   * Subtracts the price from XP already spent, making the purchase reduce past spending.
   */
  { id: 'M8', change: MATHS, file: 'src/lib/progress.ts', from: 'spentXp: (profile.spentXp ?? 0) + item.price', to: 'spentXp: (profile.spentXp ?? 0) - item.price' },
  /**
   * Adds past spending back into the available balance.
   */
  { id: 'M9', change: MATHS, file: 'src/lib/progress.ts', from: 'Math.max(0, profile.xp - (profile.spentXp ?? 0))', to: 'Math.max(0, profile.xp + (profile.spentXp ?? 0))' },
  /**
   * Changes the egg price from 60 XP to 50 XP.
   */
  { id: 'M10', change: NUMBER, file: 'src/lib/progress.ts', from: '  egg: 60,', to: '  egg: 50,' },
  /**
   * Delays the free egg from a three-day streak to a four-day streak.
   */
  { id: 'M11', change: NUMBER, file: 'src/lib/progress.ts', from: "requirement: 'Reach a 3-day streak', test: (p) => p.longestStreak >= 3", to: "requirement: 'Reach a 3-day streak', test: (p) => p.longestStreak >= 4" },
  /**
   * Delays a level-three reward until the next level.
   */
  { id: 'M12', change: COMPARISON, file: 'src/lib/progress.ts', from: "requirement: 'Reach level 3', test: (p) => levelFromXp(p.xp) >= 3", to: "requirement: 'Reach level 3', test: (p) => levelFromXp(p.xp) > 3" },
  // XP award cap (R2).
  /**
   * Lets a single award add 401 XP instead of the usual limit of 400.
   */
  { id: 'M13', change: NUMBER, file: 'src/store/app.ts', from: 'repo.awardXp(Math.min(xp, 400)', to: 'repo.awardXp(Math.min(xp, 401)' },
  /**
   * Lets a zero-XP award reach the rest of the award code.
   */
  { id: 'M14', change: COMPARISON, file: 'src/store/app.ts', from: 'if (!profile || xp <= 0) return null', to: 'if (!profile || xp < 0) return null' },
  // Note length limit (R1).
  /**
   * Refuses a note addition that ends exactly at the limit.
   */
  { id: 'M15', change: COMPARISON, file: 'src/lib/extraNotes.ts', from: 'if (combined.length > NOTES_LIMIT)', to: 'if (combined.length >= NOTES_LIMIT)' },
  /**
   * Lowers the note limit by one character.
   */
  { id: 'M16', change: NUMBER, file: 'src/lib/extraNotes.ts', from: 'export const NOTES_LIMIT = 60_000', to: 'export const NOTES_LIMIT = 59_999' },
  /**
   * Keeps one extra character when preparing notes for a new activity.
   */
  { id: 'M17', change: NUMBER, file: 'src/lib/cook.ts', from: 'notes: notes.slice(0, 60_000)', to: 'notes: notes.slice(0, 60_001)' },
  // Saved data (R1 and R3).
  /**
   * Skips the storage write so a change can appear in memory and disappear on reopening.
   */
  { id: 'M18', change: DELETE, file: 'src/lib/repo/localRepo.ts', from: '    localStorage.setItem(KEY, JSON.stringify(next))\n', to: '\n' },
  /**
   * Replaces the daily XP total with the latest award, losing any earlier award that day.
   */
  { id: 'M19', change: MATHS, file: 'src/lib/repo/localRepo.ts', from: 'this.store.xpByDate[date] = before + amount', to: 'this.store.xpByDate[date] = amount' },
  /**
   * Updates the purchased item in memory but skips saving the new profile.
   */
  { id: 'M20', change: DELETE, file: 'src/lib/repo/localRepo.ts', from: '    this.store.profile = buyIngredient(this.store.profile, id)\n    this.save()\n', to: '    this.store.profile = buyIngredient(this.store.profile, id)\n' },
]

const vitestScript = fileURLToPath(new URL('./vitest.mjs', import.meta.resolve('vitest/package.json')))

function allTestsPass() {
  const testProcess = spawnSync(process.execPath, [vitestScript, 'run', '--config', 'software-testing-tests/vitest.lo3.config.ts', '--reporter=default'])
  if (testProcess.error) throw testProcess.error
  if (testProcess.status === null) throw new Error('Vitest stopped before returning a result')
  return testProcess.status === 0
}

process.on('SIGINT', () => process.exit(130))

// Start with passing tests so a new failure can reveal the change.
if (!allTestsPass()) {
  console.error('The unmutated program fails the tests. Fix that first.')
  process.exit(1)
}

const results = []
let detectedCount = 0
for (const mutant of MUTANTS) {
  const originalSource = readFileSync(mutant.file, 'utf8')

  // Skip a change if the original text is missing or appears twice.
  if (originalSource.split(mutant.from).length !== 2) {
    console.log(mutant.id + '  SKIPPED: code not found exactly once in ' + mutant.file)
    continue
  }

  let wasDetected
  try {
    writeFileSync(mutant.file, originalSource.replace(mutant.from, mutant.to))
    wasDetected = !allTestsPass()
  } finally {
    writeFileSync(mutant.file, originalSource)
  }

  if (wasDetected) detectedCount++
  const detectionStatus = wasDetected ? 'detected' : 'NOT detected'
  results.push({ ...mutant, result: detectionStatus })
  console.log(' ' + (wasDetected ? '✓' : '×') + ' ' + mutant.id + ' ' + detectionStatus + '  ' + mutant.change + ' (' + mutant.file + ')')
}

const mutationScorePercent = ((100 * detectedCount) / results.length).toFixed(1)
const summary = 'Mutation score: ' + detectedCount + ' of ' + results.length + ' mutants detected (' + mutationScorePercent + '%), before removing equivalent mutants.'
console.log('\n' + summary)

mkdirSync('submission/test-outputs', { recursive: true })
writeFileSync('submission/test-outputs/mutation.json', JSON.stringify({ recordedAt: new Date().toISOString(), detected: detectedCount, total: results.length, results }, null, 2))

