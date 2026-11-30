// Check level changes and the 400 XP limit on a single award.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { levelFromXp, XP_BOOST } from '../../src/lib/progress'
import { LocalRepo } from '../../src/lib/repo/localRepo'
import { useApp } from '../../src/store/app'
import { checkValue, makeProfile, makeStorage, saveCheckResults } from './scaffold'

afterAll(() => saveCheckResults('xp-levels'))

// Test just below, at and above each level boundary.
describe('Req 2 unit: level from lifetime XP (boundary values)', () => {
  const levelExamples = [
    [0, 1],
    [99, 1], [100, 2], [101, 2],
    [299, 2], [300, 3], [301, 3],
    [1499, 5], [1500, 6], [1501, 6],
  ]

  for (const [xp, expectedLevel] of levelExamples) {
    /**
     * Checks the level for each XP total. A value right on a level boundary should earn
     * the new level immediately.
     */
    it(`T4/boundary: ${xp} XP is level ${expectedLevel}`, () => {
      const actualLevel = levelFromXp(xp)
      checkValue(2, `level at ${xp} XP`, actualLevel, expectedLevel, { input: xp })
    })
  }
})

describe('Req 2 integration: awards through the app store apply the 400 XP cap', () => {
  // Start each award test with empty storage and a player on zero XP.
  beforeEach(() => {
    makeStorage()
    useApp.setState({ repo: new LocalRepo(), profile: makeProfile(), activity: {}, status: 'ready' })
  })

  afterEach(() => vi.unstubAllGlobals())

  const awardExamples = [
    [399, 399],
    [400, 400],
    [401, 400],
  ]

  for (const [awardXp, expectedXp] of awardExamples) {
    /**
     * Requests 399, 400 or 401 XP and checks how much was added. One award can add at most
     * 400 XP.
     */
    it(`an award of ${awardXp} XP adds ${expectedXp} to lifetime XP`, async () => {
      const awardResult = await useApp.getState().award(awardXp, 'quiz')
      if (!awardResult) throw new Error('Expected the award to return the player before and after the change')
      const xpGained = awardResult.after.xp - awardResult.before.xp

      checkValue(2, `award ${awardXp}`, xpGained, expectedXp, { input: awardXp })
    })
  }

  /**
   * Doubles 150 XP, then reopens the profile to check that all 300 XP were saved.
   */
  it('a doubled 150 XP award stays below the cap', async () => {
    await useApp.getState().award(150 * XP_BOOST, 'quiz')

    expect((await new LocalRepo().getProfile()).xp).toBe(300)
  })

  /**
   * Sends an already doubled award of 500 XP and reopens the profile. Only 400 XP should
   * be saved.
   */
  it('T5: 250 XP earned in a session is doubled to 500, then capped so lifetime XP rises by 400', async () => {
    expect(XP_BOOST).toBe(2)

    // This test supplies the doubled award that the quiz page normally sends.
    await useApp.getState().award(250 * XP_BOOST, 'quiz')

    // Read the saved profile to check that the XP survives reopening.
    const savedProfile = await new LocalRepo().getProfile()
    checkValue(2, 'T5 saved XP', savedProfile.xp, 400)
    expect(levelFromXp(savedProfile.xp)).toBe(3)
  })
})
