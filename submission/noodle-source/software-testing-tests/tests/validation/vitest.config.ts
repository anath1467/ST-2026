// Run the checks for the test tools and saved data.
import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  test: {
    include: ['software-testing-tests/tests/validation/*.test.ts'],
    // These tests use simulated storage in Node.
    environment: 'node',
    // Use Vitest's normal terminal output and save the results as JSON.
    reporters: ['default', 'json'],
    outputFile: { json: 'submission/test-outputs/browser/stub-controls.json' },
  },
})
