// Shared helpers create test players, simulate storage and record results.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, vi } from 'vitest'
import { DEFAULT_PROFILE, type Profile } from '../../src/lib/progress'

// Full storage rejects writes. Blocked storage rejects reads and writes.
type StorageMode = 'normal' | 'full' | 'blocked'

export function makeStorage(alreadySaved: Record<string, string> = {}) {
  // Copy the starting data so each test has its own storage.
  const storedValues = { ...alreadySaved }
  let storageMode: StorageMode = 'normal'

  // Give the app this test storage in place of browser storage.
  vi.stubGlobal('localStorage', {
    getItem(key: string) {
      if (storageMode === 'blocked') {
        throw new DOMException('Storage is blocked', 'SecurityError')
      }
      // Browser storage returns null for a missing key.
      return storedValues[key] ?? null
    },

    setItem(key: string, value: string) {
      if (storageMode === 'blocked') {
        throw new DOMException('Storage is blocked', 'SecurityError')
      }
      if (storageMode === 'full') {
        throw new DOMException('Storage is full', 'QuotaExceededError')
      }
      storedValues[key] = value
    },

    removeItem(key: string) {
      delete storedValues[key]
    },
  })

  return {
    // Read the stored value directly to check what was saved.
    getSaved(key = 'noodle:v1') {
      return storedValues[key] ?? null
    },

    setMode(newMode: StorageMode) {
      storageMode = newMode
    },
  }
}

// Start with the default player and change only the fields needed for the test.
export function makeProfile(changes: Partial<Profile> = {}): Profile {
  return { id: 'test-player', ...DEFAULT_PROFILE, ...changes }
}

// Each row records one check and whether it passed.
type Check = {
  test: string
  requirement: number
  input: unknown
  expected: unknown
  actual: unknown
  pass: boolean
  note?: string // Names the known fault, if one applies.
}

let checks: Check[] = []

// Record checks that need a rule other than equality, such as a time limit.
export function recordCheck(check: Check) {
  checks.push(check)
}

// Save the row before comparing values so a failed check still appears in the report.
export function checkValue(
  requirement: number,
  test: string,
  actual: unknown,
  expected: unknown,
  details: { input?: unknown; note?: string } = {},
) {
  const checkResult: Check = {
    requirement,
    test,
    input: details.input ?? test,
    actual: shorten(actual),
    expected: shorten(expected),
    pass: false,
    note: details.note,
  }
  recordCheck(checkResult)

  expect(actual).toEqual(expected)
  checkResult.pass = true
}

// Shorten long text in the report. Compare the full text in the test.
function shorten(value: unknown) {
  if (typeof value === 'string' && value.length > 100) {
    return value.slice(0, 50) + '… (' + value.length + ' characters)'
  }
  // Use null so missing values appear in the report.
  return value ?? null
}

// Write a short check list and keep the full measurements in JSON.
export function saveCheckResults(fileName: string, summary: Record<string, unknown> = {}) {
  const recordedAt = new Date().toISOString()
  const lines = ['# ' + fileName, '']
  let passed = 0
  let expectedFailures = 0
  for (const check of checks) {
    if (check.pass) passed++
    else if (check.note) expectedFailures++
    const mark = check.pass || check.note ? '✓' : '×'
    const note = !check.pass && check.note ? ' (expected failure: ' + check.note + ')' : ''
    lines.push('    ' + mark + ' ' + check.test + note)
    if (!check.pass) {
      lines.push('      Expected ' + JSON.stringify(check.expected), '      Received ' + JSON.stringify(check.actual))
    }
  }

  if (checks.length) {
    const totals = [passed + ' passed']
    if (expectedFailures) totals.push(expectedFailures + ' expected fail')
    const failed = checks.length - passed - expectedFailures
    if (failed) totals.push(failed + ' failed')
    lines.push('', '    Checks  ' + totals.join(' | ') + ' (' + checks.length + ')')
  }
  for (const [label, value] of Object.entries(summary)) {
    if (Array.isArray(value)) {
      // Individual timing samples are available in the JSON report.
      for (const row of value) {
        if (typeof row === 'string') lines.push('    ' + row)
      }
    } else {
      lines.push('    ' + label + '  ' + value)
    }
  }
  lines.push('', '[Recorded values](' + fileName + '.json)')

  const resultsFolder = process.env.LO3_RESULTS_DIR || join(process.cwd(), '.tmp/lo3-results')
  mkdirSync(resultsFolder, { recursive: true })
  writeFileSync(join(resultsFolder, fileName + '.md'), lines.join('\n') + '\n')
  writeFileSync(join(resultsFolder, fileName + '.json'), JSON.stringify({ recordedAt, ...summary, entries: checks }, null, 2))

  // Clear the rows before recording the next test file.
  checks = []
}
