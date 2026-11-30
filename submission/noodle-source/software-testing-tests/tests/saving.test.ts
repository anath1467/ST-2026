// Check what survives reopening, including when storage is full or damaged.
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { LocalRepo } from '../../src/lib/repo/localRepo'
import { useApp } from '../../src/store/app'
import { checkValue, makeStorage, recordCheck, saveCheckResults } from './scaffold'

// A fixed quiz lets us compare every saved question and answer.
const questions = []
for (let questionNumber = 1; questionNumber <= 5; questionNumber++) {
  questions.push({
    question: 'Question ' + questionNumber + '?',
    options: ['A', 'B', 'C', 'D', 'E'],
    answerIndex: questionNumber - 1,
    hint: 'Think about it.',
    explanation: 'This is a test question.',
  })
}
const FIXED_QUIZ = { title: 'Fixed quiz', questions }

afterEach(() => vi.unstubAllGlobals())
afterAll(() => saveCheckResults('saving'))

describe('Req 1 integration: notes and quiz survive reopening (local storage)', () => {
  /**
   * Opens a fresh copy of the saved set and compares its title, notes and quiz with the
   * originals.
   */
  it('T1: 50 characters and a fixed quiz are read back unchanged by a new repository', async () => {
    makeStorage()
    const notes = 'A'.repeat(50)

    const repository = new LocalRepo()
    const studySet = await repository.createSet({ title: 'Biology', notes })
    await repository.saveGeneration(studySet.id, 'quiz', {}, FIXED_QUIZ)

    // A new repository reads from storage again.
    const reopenedRepository = new LocalRepo()
    const savedSet = await reopenedRepository.getSet(studySet.id)
    const savedQuizzes = await reopenedRepository.listGenerations(studySet.id)

    expect(savedSet?.title).toBe('Biology')
    checkValue(1, 'T1 notes', savedSet?.notes, notes)
    expect(savedQuizzes[0]?.content).toEqual(FIXED_QUIZ)
  })

  // Try notes at the length limit and notes with different characters.
  const noteExamples = [
    { label: '60,000 ASCII characters (upper boundary)', notes: 'x'.repeat(60000) },
    { label: 'non-English text', notes: 'Photosynthèse: la lumière → énergie. 光合作用は葉緑体で起こる。Фотосинтез.' },
    { label: 'emoji', notes: 'Cells 🧫 divide 🔬 by mitosis ➗ and meiosis 🧬.' },
  ]

  for (const { label, notes } of noteExamples) {
    /**
     * Checks that reopening keeps every character, including emoji, non-English text and
     * notes at the length limit.
     */
    it(label + ' are kept exactly', async () => {
      makeStorage()

      const studySet = await new LocalRepo().createSet({ title: 'Notes', notes })
      const savedSet = await new LocalRepo().getSet(studySet.id)

      checkValue(1, label, savedSet?.notes, notes)
    })
  }

  /**
   * Tries to add one character to a full set. The saved notes and quiz must stay exactly
   * as they were.
   */
  it('T3: adding one character to a full 60,000-character set is refused and nothing changes', async () => {
    const storage = makeStorage()
    const repository = new LocalRepo()
    const studySet = await repository.createSet({ title: 'Full', notes: 'x'.repeat(60000) })
    await repository.saveGeneration(studySet.id, 'quiz', {}, FIXED_QUIZ)

    // Save a copy so we can spot changes to either the notes or the quiz.
    const storedDataBeforeAppend = storage.getSaved()

    await expect(repository.appendNotes(studySet.id, 'y')).rejects.toThrow('60,000 characters')

    const reopenedSet = await new LocalRepo().getSet(studySet.id)
    expect(reopenedSet?.notes.length).toBe(60000)
    checkValue(1, 'T3 stored data', storage.getSaved(), storedDataBeforeAppend, { input: '60,000 + 1 characters' })
  })
})

describe('Req 4 integration: T7 storage becomes full during a save', () => {
  /**
   * Fills storage after the first save. The next save attempt must finish within ten
   * seconds, and the first set must still open.
   */
  it('T7a: the repository returns within 10 seconds and the earlier set survives reopening', async () => {
    const storage = makeStorage()
    const repository = new LocalRepo()

    // Save one set before switching storage to full.
    await repository.createSet({ title: 'Kept', notes: 'Saved before the failure.' })
    storage.setMode('full')

    const saveStartMs = performance.now()
    try {
      await repository.createSet({ title: 'Lost', notes: 'Saved during the failure.' })
    } catch {
      // Continue after a rejected save so we can check the earlier set.
    }
    const saveDurationMs = performance.now() - saveStartMs

    expect((await repository.listSets()).some((set) => set.title === 'Kept')).toBe(true)

    const savedSets = await new LocalRepo().listSets()
    const savedTitles = savedSets.map((studySet) => studySet.title)

    recordCheck({
      test: 'T7a time',
      requirement: 4,
      input: 'full storage',
      expected: 'at most 10,000 ms',
      actual: saveDurationMs,
      pass: saveDurationMs <= 10000,
    })
    expect(saveDurationMs).toBeLessThanOrEqual(10000)

    checkValue(4, 'T7a earlier set', savedTitles, ['Kept'])
  })

  /**
   * Checks that a failed write tells the caller it failed. E1 is open because the save
   * currently returns as if it worked.
   */
  it.fails('T7b [E1]: a save that fails must not be reported as saved', async () => {
    makeStorage().setMode('full')
    const repository = new LocalRepo()

    let reportedAsSaved = false
    try {
      await repository.createSet({ title: 'Lost', notes: 'Saved during the failure.' })
      reportedAsSaved = true
    } catch {
      // A rejected save tells the caller that the write failed.
    }

    checkValue(4, 'T7b reported as saved', reportedAsSaved, false, { note: 'known error E1' })
  })
})

// Load the profile and set list, as the app does at startup.
async function openStorage() {
  const repository = new LocalRepo()
  try {
    await repository.getProfile()
    await repository.listSets()
    return 'opened'
  } catch (error) {
    return (error as Error).message
  }
}

describe('Req 9 integration: start-up with damaged, blocked or wrongly shaped storage', () => {
  /**
   * Starts with a saved record cut off halfway through. Opening the list should still
   * work.
   */
  it('damaged JSON: the app opens and the study-set list loads', async () => {
    makeStorage({ 'noodle:v1': '{"profile": {"xp": 12' })
    checkValue(9, 'damaged JSON', await openStorage(), 'opened')
  })

  /**
   * Blocks access to storage and checks that opening the profile and set list still works.
   */
  it('blocked storage: the app opens and the study-set list loads', async () => {
    makeStorage().setMode('blocked')
    checkValue(9, 'blocked storage', await openStorage(), 'opened')
  })

  /**
   * Starts with a readable record that has no set list. This is an expected failure until
   * the app can open it safely (E3).
   */
  it.fails('[E3] valid JSON of the wrong shape: the app opens and the study-set list loads', async () => {
    makeStorage({ 'noodle:v1': '{}' })
    checkValue(9, 'wrong-shaped saved data', await openStorage(), 'opened', { note: 'known error E3' })
  })

  /**
   * Looks for a warning when damaged data is found at start-up. The missing warning is the
   * known fault E4.
   */
  it.fails('[E4] damaged storage: the app warns that progress will not be kept', async () => {
    makeStorage({ 'noodle:v1': 'not json at all' })

    await useApp.getState().boot()

    const { status, notice } = useApp.getState()
    expect(status).toBe('ready')
    checkValue(9, 'start-up warning shown', Boolean(notice), true, { note: 'known error E4' })
  })
})
