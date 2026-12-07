import { defineConfig } from 'vitest/config'

const nodeDefinesWebStorage =
  Object.getOwnPropertyDescriptor(globalThis, 'localStorage') !== undefined

// `yarn cedar test [web|api]` runs vitest from here with --project <side>
export default defineConfig({
  test: {
    execArgv: nodeDefinesWebStorage ? ['--no-experimental-webstorage'] : [],
    projects: ['web/vite.config.js', 'api/vitest.config.js'],
  },
})
