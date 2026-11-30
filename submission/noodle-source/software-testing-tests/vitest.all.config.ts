import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: {
    include: ['software-testing-tests/tests/**/*.test.ts'],
    reporters: ['default', 'json'],
    outputFile: { json: 'submission/test-outputs/all-vitest.json' },
  },
})
