// The egg costs 60 XP. Spendable XP is lifetime XP minus XP already spent.
import { afterAll, describe, expect, it } from 'vitest'
import { availableXp, buyIngredient, type Profile } from '../../src/lib/progress'
import { checkValue, makeProfile, saveCheckResults } from './scaffold'

const EGG_PRICE = 60

afterAll(() => saveCheckResults('purchases'))

// A refused purchase must show the expected error and leave the profile unchanged.
function expectRefused(player: Profile, expectedErrorMessage: string) {
  const profileBeforePurchase = structuredClone(player)
  expect(() => buyIngredient(player, 'egg')).toThrow(expectedErrorMessage)
  expect(player).toEqual(profileBeforePurchase)
}

describe('Req 3 unit: T6 buy the egg with exactly enough XP, then try again', () => {
  /**
   * Buys an egg with exactly 60 XP. Buying it again must leave the balance and ownership
   * unchanged.
   */
  it('T6: first purchase spends 60 XP once; the repeat is refused and changes nothing', () => {
    // A two-day streak is too short to earn a free egg.
    const player = makeProfile({ xp: 60, spentXp: 0, longestStreak: 2 })
    const profileBeforePurchase = structuredClone(player)

    const profileAfterPurchase = buyIngredient(player, 'egg')

    expect(player).toEqual(profileBeforePurchase)
    expect(profileAfterPurchase.ownedIngredients).toEqual(['egg'])
    expect(profileAfterPurchase.xp).toBe(60)
    checkValue(3, 'T6 XP spent', profileAfterPurchase.spentXp, EGG_PRICE)
    expectRefused(profileAfterPurchase, 'already have')
  })
})

// Try each balance twice to catch a second charge.
describe('Req 3 unit: every balance x ownership combination, each attempted twice', () => {
  /**
   * Starts one XP short of the egg price. Both attempts must explain the shortfall and
   * leave the balance alone.
   */
  it('not owned, balance below price -> refused: need 1 more', () => {
    const player = makeProfile({ xp: 59, spentXp: 0, longestStreak: 1 })

    expectRefused(player, 'You need 1 more XP')
    expectRefused(player, 'You need 1 more XP')
    checkValue(3, 'not owned / below', availableXp(player), 59)
  })

  const affordableBalances = [
    { balance: 'equal', xp: 60 },
    { balance: 'above', xp: 61 },
  ]

  for (const { balance, xp } of affordableBalances) {
    /**
     * Buys the egg with 60 or 61 XP. The first purchase costs 60 XP and the next attempt
     * must be refused.
     */
    it(`not owned, balance ${balance} price -> bought`, () => {
      const player = makeProfile({ xp, spentXp: 0, longestStreak: 1 })

      const profileAfterPurchase = buyIngredient(player, 'egg')

      expect(profileAfterPurchase.spentXp).toBe(EGG_PRICE)
      expect(profileAfterPurchase.xp).toBe(xp)
      expectRefused(profileAfterPurchase, 'already have')
      checkValue(3, `not owned / ${balance}`, availableXp(profileAfterPurchase), xp - EGG_PRICE)
    })
  }

  // A three-day streak earns the egg for free.
  const balances = [
    { balance: 'below', xp: 59 },
    { balance: 'equal', xp: 60 },
    { balance: 'above', xp: 61 },
  ]

  for (const { balance, xp } of balances) {
    /**
     * Starts with an egg bought earlier. Trying again must leave the whole profile
     * unchanged at every balance tested.
     */
    it(`bought, balance ${balance} price -> refused: already`, () => {
      // A player with 59 XP left after spending 60 earned 119 XP in total.
      const player = makeProfile({
        xp: xp + EGG_PRICE, spentXp: EGG_PRICE, longestStreak: 1, ownedIngredients: ['egg'],
      })
      expectRefused(player, 'already have')
      expectRefused(player, 'already have')
      checkValue(3, `bought / ${balance}`, availableXp(player), xp)
    })

    /**
     * Uses a three-day streak to earn the egg for free. Trying to buy it must never spend
     * any XP.
     */
    it(`earned free, balance ${balance} price -> refused: already`, () => {
      const player = makeProfile({ xp, spentXp: 0, longestStreak: 3 })
      expectRefused(player, 'already have')
      expectRefused(player, 'already have')
      checkValue(3, `earned free / ${balance}`, availableXp(player), xp)
    })
  }
})
