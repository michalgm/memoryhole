import { defineConfig } from 'vitest/config'

import { cedarVitestPreset } from '@cedarjs/vite/api'

const nodeDefinesWebStorage =
  Object.getOwnPropertyDescriptor(globalThis, 'localStorage') !== undefined

export default defineConfig({
  plugins: [cedarVitestPreset()],
  test: {
    name: 'api',
    globals: true,
    globalSetup: ['./vitest.globalSetup.js'],
    execArgv: nodeDefinesWebStorage ? ['--no-experimental-webstorage'] : [],
  },
})
