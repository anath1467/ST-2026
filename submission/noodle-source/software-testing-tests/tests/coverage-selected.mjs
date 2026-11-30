// Run after npm run coverage:lo3 to count the functions in the test plan.
import { readFileSync, writeFileSync } from 'node:fs'

const SELECTED_FUNCTIONS = {
  'src/lib/progress.ts': ['availableXp', 'xpForLevel', 'levelFromXp', 'applyXp', 'ingredients', 'buyIngredient'],
  'src/lib/extraNotes.ts': ['appendNotes'],
  'src/lib/repo/localRepo.ts': ['load', 'save', 'getProfile', 'updateProfile', 'awardXp', 'buyIngredient', 'getSet', 'listSets', 'createSet', 'appendNotes', 'listGenerations', 'saveGeneration'],
  'src/store/app.ts': ['award'],
}

const coverage = JSON.parse(readFileSync('submission/test-outputs/coverage/coverage-final.json', 'utf8'))

function getFileCoverage(filePath) {
  const coverageFilePath = Object.keys(coverage).find((path) => path.replaceAll('\\', '/').endsWith(filePath))
  return coverage[coverageFilePath]
}

// If coverage omits a function name, look for it on its source line.
function findFunction(fileCoverage, sourceLines, functionName) {
  const functions = Object.values(fileCoverage.fnMap)
  const namedFunction = functions.find((functionCoverage) => functionCoverage.name === functionName)
  if (namedFunction) return namedFunction

  for (const functionCoverage of functions) {
    const declaration = sourceLines[functionCoverage.decl.start.line - 1]
    if (declaration?.includes('const ' + functionName + ' =')) return functionCoverage
  }
  return null
}

function isInside(location, functionCoverage) {
  return location.start.line >= functionCoverage.loc.start.line && location.end.line <= functionCoverage.loc.end.line
}

const toPercent = (coveredCount, totalCount) => ((100 * coveredCount) / totalCount).toFixed(1)

const coverageRows = []
// The coverage file uses s for statements and b for branches.
const totals = { statements: 0, statementsRun: 0, branchOutcomes: 0, branchOutcomesReached: 0 }

for (const [filePath, functionNames] of Object.entries(SELECTED_FUNCTIONS)) {
  const fileCoverage = getFileCoverage(filePath)
  const sourceLines = readFileSync(filePath, 'utf8').split('\n')

  for (const functionName of functionNames) {
    const functionCoverage = findFunction(fileCoverage, sourceLines, functionName)
    if (functionCoverage === null) {
      throw new Error('Missing coverage for ' + filePath + ' / ' + functionName)
    }

    // Count a statement once, even if several tests run it.
    let statements = 0
    let statementsRun = 0
    for (const [statementId, location] of Object.entries(fileCoverage.statementMap)) {
      if (!isInside(location, functionCoverage)) continue
      statements++
      if (fileCoverage.s[statementId] > 0) statementsRun++
    }

    // Count each possible branch outcome separately.
    let branchOutcomeCount = 0
    let outcomesReached = 0
    const missedLines = new Set()
    for (const [branchId, branch] of Object.entries(fileCoverage.branchMap)) {
      if (!isInside(branch.loc, functionCoverage)) continue
      for (const [outcomeIndex, runCount] of fileCoverage.b[branchId].entries()) {
        branchOutcomeCount++
        if (runCount > 0) {
          outcomesReached++
          continue
        }
        const missedLine = branch.locations[outcomeIndex]?.start.line || branch.loc.start.line
        missedLines.add(missedLine)
      }
    }

    coverageRows.push({
      file: filePath,
      name: functionName,
      statements: `${statementsRun}/${statements}`,
      branches: `${outcomesReached}/${branchOutcomeCount}`,
      missedBranchLines: [...missedLines],
    })
    totals.statements += statements
    totals.statementsRun += statementsRun
    totals.branchOutcomes += branchOutcomeCount
    totals.branchOutcomesReached += outcomesReached
  }
}

const statementsLine = totals.statementsRun + ' of ' + totals.statements + ' (' + toPercent(totals.statementsRun, totals.statements) + '%)'
const branchesLine = totals.branchOutcomesReached + ' of ' + totals.branchOutcomes + ' (' + toPercent(totals.branchOutcomesReached, totals.branchOutcomes) + '%)'

console.log(' Statements  ' + statementsLine)
console.log('   Branches  ' + branchesLine)

const targets = { statements: 70, branches: 55 }
const measured = { statements: 100 * totals.statementsRun / totals.statements, branches: 100 * totals.branchOutcomesReached / totals.branchOutcomes }
const targetsMet = measured.statements >= targets.statements && measured.branches >= targets.branches


const recordedTotals = { s: totals.statements, sHit: totals.statementsRun, b: totals.branchOutcomes, bHit: totals.branchOutcomesReached }
const report = { recordedAt: new Date().toISOString(), targets, measured, targetsMet, total: recordedTotals, rows: coverageRows }
writeFileSync('submission/test-outputs/coverage-selected.json', JSON.stringify(report, null, 2))
console.log('Targets: 70% statements, 55% branch outcomes. ' + (targetsMet ? 'Met.' : 'Not met.'))
if (!targetsMet) process.exitCode = 1

