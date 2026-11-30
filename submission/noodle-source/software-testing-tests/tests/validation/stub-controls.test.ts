// Check that simulated storage, comparisons and the test clock behave as expected.
import { afterEach, expect, it, vi } from 'vitest'
import { LocalRepo } from '../../../src/lib/repo/localRepo'
import { checkValue, makeStorage } from '../scaffold'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/**
 * Writes a known word to the test storage and reads it back through both ways the tests
 * check saved data.
 */
it('normal stub: original string survives readback', () => {
  const storage = makeStorage()
  localStorage.setItem('noodle:v1', 'original')

  expect(storage.getSaved()).toBe('original')
  expect(localStorage.getItem('noodle:v1')).toBe('original')
})

/**
 * Tries to replace a saved word when the test storage is full. The write must report a
 * space error and keep the old word.
 */
it('full stub: QuotaExceededError and old record retained', () => {
  const storage = makeStorage({ 'noodle:v1': 'original' })
  storage.setMode('full')

  // Check the error name because browsers can use different messages.
  expect(() => localStorage.setItem('noodle:v1', 'changed'))
    .toThrow(expect.objectContaining({ name: 'QuotaExceededError' }))
  expect(storage.getSaved()).toBe('original')
})

/**
 * Blocks the test storage and checks that both reading and writing report an access error.
 */
it('blocked stub: read and write raise SecurityError', () => {
  makeStorage().setMode('blocked')
  const expectedStorageError = expect.objectContaining({ name: 'SecurityError' })

  expect(() => localStorage.getItem('noodle:v1')).toThrow(expectedStorageError)
  expect(() => localStorage.setItem('noodle:v1', 'x')).toThrow(expectedStorageError)
})

/**
 * Starts with text that cannot be read as a saved record. The list should open empty.
 */
it('damaged JSON stub: empty repository fallback', async () => {
  makeStorage({ 'noodle:v1': 'not json at all' })
  expect(await new LocalRepo().listSets()).toEqual([])
})

/**
 * Uses an empty saved object to reproduce E3. Without a set list, the read currently
 * raises a TypeError.
 */
it('wrong-shaped JSON stub: listSets rejects TypeError', async () => {
  makeStorage({ 'noodle:v1': '{}' })
  await expect(new LocalRepo().listSets()).rejects.toBeInstanceOf(TypeError)
})

/**
 * Saves one set before storage fills up and another afterwards. Only the first should be
 * present after reopening.
 */
it('quota stub reproduces E1: new set only in memory', async () => {
  const storage = makeStorage()
  const repository = new LocalRepo()
  await repository.createSet({ title: 'Kept', notes: 'Before quota failure' })

  storage.setMode('full')
  await repository.createSet({ title: 'Lost', notes: 'After quota failure' })

  const setsInMemory = await repository.listSets()
  // Reopening reads only the sets that reached storage.
  const setsAfterReopening = await new LocalRepo().listSets()

  expect(setsInMemory.map((set) => set.title)).toContain('Lost')
  expect(setsAfterReopening.map((set) => set.title)).toEqual(['Kept'])
})

/**
 * Gives the comparison helper matching notes and XP to check that it accepts a correct
 * result.
 */
it('positive assertion control accepts exact notes and XP', () => {
  const expected = { notes: 'Cells contain DNA.', xp: 400 }
  const actual = { notes: 'Cells contain DNA.', xp: 400 }
  checkValue(1, 'correct notes and XP', actual, expected)
})

/**
 * Changes only the notes to make sure the comparison catches the wrong text.
 */
it('negative assertion control rejects wrong notes', () => {
  expect(() => checkValue(1, 'wrong notes', 'WRONG', 'Cells contain DNA.')).toThrow()
})

/**
 * Compares 400 XP with an expected 500 XP to make sure the comparison catches a wrong
 * award.
 */
it('negative assertion control rejects wrong XP', () => {
  expect(() => checkValue(2, 'wrong XP', 400, 500)).toThrow()
})

/**
 * Moves the test clock to just before ten seconds, then forward one millisecond. The timer
 * should fire only at ten seconds.
 */
it('fake-clock control observes the 10-second boundary', async () => {
  vi.useFakeTimers()
  let timerFired = false
  setTimeout(() => { timerFired = true }, 10000)

  await vi.advanceTimersByTimeAsync(9999)
  expect(timerFired).toBe(false)

  await vi.advanceTimersByTimeAsync(1)
  expect(timerFired).toBe(true)
})

/**
 * Leaves a request waiting and moves the clock forward ten seconds. The completion check
 * should catch the missing reply.
 */
it('negative timeout control detects an unfinished request', async () => {
  vi.useFakeTimers()
  let requestFinished = false

  // This request never receives a reply.
  const unfinishedRequest = new Promise<void>(() => {})
  void unfinishedRequest.then(() => { requestFinished = true })

  await vi.advanceTimersByTimeAsync(10000)

  // The check must reject a request that is still waiting.
  function checkRequestFinished() {
    expect(requestFinished).toBe(true)
  }
  expect(checkRequestFinished).toThrow()
})
