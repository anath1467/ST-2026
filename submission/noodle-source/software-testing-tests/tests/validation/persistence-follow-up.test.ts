// Reopen storage to check that note additions and purchases were saved.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LocalRepo } from '../../../src/lib/repo/localRepo'
import { makeStorage } from '../scaffold'

const QUIZ = {
  title: 'Biology quiz',
  questions: [{
    question: 'What do cells contain?',
    options: ['DNA', 'Sand', 'Glass', 'Steel', 'Clay'],
    answerIndex: 0,
    hint: 'Think about genes.',
    explanation: 'Cells contain DNA.',
  }],
}

beforeEach(() => {
  makeStorage()
})
afterEach(() => vi.unstubAllGlobals())

/**
 * Adds a second note and reopens the set. Both notes should be there, separated by a blank
 * line, with the original quiz intact.
 */
it('R1: a valid note addition and the original quiz survive reopening', async () => {
  const repository = new LocalRepo()
  const studySet = await repository.createSet({ title: 'Biology', notes: 'Cells contain DNA.' })
  await repository.saveGeneration(studySet.id, 'quiz', {}, QUIZ)

  // The app joins the old and new notes with a blank line.
  await repository.appendNotes(studySet.id, 'Genes are made of DNA.')

  const reopenedRepository = new LocalRepo()
  const savedSet = await reopenedRepository.getSet(studySet.id)
  const savedQuizzes = await reopenedRepository.listGenerations(studySet.id)

  expect(savedSet?.notes).toBe('Cells contain DNA.\n\nGenes are made of DNA.')
  expect(savedQuizzes).toHaveLength(1)
  expect(savedQuizzes[0]?.content).toEqual(QUIZ)
})

/**
 * Reopens the profile immediately after buying the egg to check the charge was saved. A
 * second attempt must leave the profile unchanged.
 */
it('R3: an egg purchase is saved immediately and a repeat does not charge again', async () => {
  // Give the player exactly the price of one egg.
  const repository = new LocalRepo()
  await repository.awardXp(60, 'quiz', '2026-11-19')

  await repository.buyIngredient('egg')

  const reopenedRepository = new LocalRepo()
  const profileAfterPurchase = await reopenedRepository.getProfile()
  expect(profileAfterPurchase.ownedIngredients).toEqual(['egg'])
  expect(profileAfterPurchase.spentXp).toBe(60)
  expect(profileAfterPurchase.xp).toBe(60) // Spending XP keeps lifetime XP unchanged.

  await expect(reopenedRepository.buyIngredient('egg')).rejects.toThrow('already have')
  // Compare the whole saved profile to catch a second charge.
  const profileAfterSecondAttempt = await new LocalRepo().getProfile()
  expect(profileAfterSecondAttempt).toEqual(profileAfterPurchase)
})
