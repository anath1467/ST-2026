// Run the main saving, purchase and XP tests.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: {
    include: ['software-testing-tests/tests/saving.test.ts', 'software-testing-tests/tests/xp-levels.test.ts', 'software-testing-tests/tests/purchases.test.ts'],
    exclude: ['software-testing-tests/tests/validation/**'],
    environment: 'node',
    reporters: ['default', 'json'],
    outputFile: { json: process.env.LO3_RESULTS_DIR ? `${process.env.LO3_RESULTS_DIR}/vitest-results.json` : '.tmp/lo3-results/vitest-results.json' },
    coverage: {
      provider: 'v8',
      // Measure coverage in the four files named in the plan.
      include: ['src/lib/progress.ts', 'src/lib/extraNotes.ts', 'src/lib/repo/localRepo.ts', 'src/store/app.ts'],
      reporter: ['text', 'json'],
      reportsDirectory: 'submission/test-outputs/coverage',
    },
  },
})
