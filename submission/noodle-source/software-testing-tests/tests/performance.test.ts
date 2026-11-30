// Measure how quickly Node reads saved notes. The T9 script times Chrome separately.
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { LocalRepo } from '../../src/lib/repo/localRepo'
import { makeStorage, saveCheckResults } from './scaffold'

afterEach(() => {
  vi.unstubAllGlobals()
})

const WARM_UP_RUNS = 5 // Warm-up opens give the code time to load.
const TIMED_RUNS = 100
const TIME_LIMIT_MS = 1000

let timingResults: Record<string, unknown> = {}
const stressResults: string[] = []

describe('Req 5: opening a study set (20 sets x 10,000 characters)', () => {
  /**
   * Reads saved notes in Node after five warm-up reads. At least 95 of the next 100 reads
   * must finish within one second and return the right notes.
   */
  it('at least 95 of 100 timed opens finish within 1 second', async () => {
    const { repository, sets } = await fillStorage(20, 10000)

    for (let warmUpIndex = 0; warmUpIndex < WARM_UP_RUNS; warmUpIndex++) {
      await repository.getSet(sets[warmUpIndex].id)
    }

    const openDurationsMs: number[] = []
    for (let openIndex = 0; openIndex < TIMED_RUNS; openIndex++) {
      // Cycle through the sets in the same order each time.
      const studySet = sets[openIndex % sets.length]

      const openStartMs = performance.now()
      const openedSet = await repository.getSet(studySet.id)
      const openEndMs = performance.now()
      const elapsedMs = openEndMs - openStartMs
      openDurationsMs.push(elapsedMs)

      expect(openedSet?.notes).toBe(studySet.notes)
    }

    const opensWithinLimit = openDurationsMs.filter((durationMs) => durationMs <= TIME_LIMIT_MS).length
    timingResults = summarizeTimes(openDurationsMs, opensWithinLimit)
    expect(opensWithinLimit).toBeGreaterThanOrEqual(95)
  })
})

// These cases compare time and storage size across different loads.
describe('Req 5 exploratory stress: how the load affects opening time and stored size', () => {
  const loadCases = [
    { setCount: 1, length: 10000 },
    { setCount: 20, length: 10000 }, // The workload from R5.
    { setCount: 100, length: 10000 },
    { setCount: 1, length: 60000 }, // Largest allowed note length.
    { setCount: 20, length: 60000 },
    { setCount: 100, length: 60000 },
  ]

  for (const { setCount, length } of loadCases) {
    /**
     * Tries different numbers and sizes of sets. Each read must return the right set and
     * notes. The report records time and storage size.
     */
    it(setCount + ' sets of ' + length + ' characters', async () => {
      const { repository, sets, storedBytes } = await fillStorage(setCount, length)

      const openedSets = []
      const openStartMs = performance.now()
      for (const studySet of sets) {
        openedSets.push(await repository.getSet(studySet.id))
      }
      const totalTimeMs = performance.now() - openStartMs
      const meanTimeMs = totalTimeMs / sets.length

      const over5MB = storedBytes > 5000000 ? 'yes' : 'no'
      stressResults.push(
        setCount + ' sets x ' + length.toLocaleString('en-GB') + ' characters: ' +
        storedBytes.toLocaleString('en-GB') + ' UTF-8 bytes, ' +
        'mean open ' + roundMs(meanTimeMs) + ' ms, ' +
        'over 5 MB: ' + over5MB,
      )

      expect(openedSets.map((set) => set && { id: set.id, notes: set.notes })).toEqual(sets)
    })
  }
})

afterAll(() => {
  saveCheckResults('performance', { ...timingResults, 'stress results': stressResults })
})

// Create the sets before starting the timer.
async function fillStorage(setCount: number, length: number) {
  const storage = makeStorage()
  const repository = new LocalRepo()
  const sets: { id: string; notes: string }[] = []

  for (let setIndex = 0; setIndex < setCount; setIndex++) {
    // Repeated digits give each set a predictable length.
    const notes = String(setIndex % 10).repeat(length)
    const studySet = await repository.createSet({ title: 'Set ' + setIndex, notes })
    sets.push({ id: studySet.id, notes })
  }

  const savedText = storage.getSaved() ?? ''
  const storedBytes = Buffer.byteLength(savedText, 'utf8')
  return { repository, sets, storedBytes }
}

function roundMs(timeMs: number) {
  return Number(timeMs.toFixed(4))
}

function summarizeTimes(openDurationsMs: number[], opensWithinLimit: number) {
  // Sort a copy so the report keeps the original order.
  const sortedDurationsMs = openDurationsMs.slice()
  sortedDurationsMs.sort((first, second) => first - second)

  const slowOpenCount = TIMED_RUNS - opensWithinLimit
  const slowOpenPercent = (100 * slowOpenCount / TIMED_RUNS).toFixed(1)

  // For 100 opens, average times 50 and 51 for the median. Time 95 is the 95th percentile.
  const medianOpenMs = (sortedDurationsMs[49] + sortedDurationsMs[50]) / 2
  const percentile95Ms = sortedDurationsMs[94]
  const slowestOpenMs = sortedDurationsMs[sortedDurationsMs.length - 1]

  return {
    'what was timed': 'LocalRepo.getSet in Node',
    'Node version': process.version,
    platform: process.platform + ' ' + process.arch,
    'opens within 1 second': opensWithinLimit + ' of ' + TIMED_RUNS,
    'failure rate per operation': slowOpenCount + ' of ' + TIMED_RUNS + ' (' + slowOpenPercent + '%)',
    'median time (ms)': roundMs(medianOpenMs),
    '95th percentile time (ms)': roundMs(percentile95Ms),
    'slowest time (ms)': roundMs(slowestOpenMs),
    'all times in run order (ms)': openDurationsMs.map(roundMs),
  }
}
