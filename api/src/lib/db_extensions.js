import { Prisma } from 'src/lib/db'
import { updateSettingsCache } from 'src/lib/settingsCache'

export const settingsObserver = Prisma.defineExtension((client) => {
  client.registerInit((client) => updateSettingsCache(client))
  return client
})

export const initExtension = Prisma.defineExtension((client) => {
  const initFunctions = []

  return client.$extends({
    name: 'initExtension',
    client: {
      registerInit(fn) {
        initFunctions.push(fn)
      },
      async runInitFunctions() {
        await Promise.all(initFunctions.map((fn) => fn(client)))
      },
    },
  })
})

export const applyExtensions = (client) => {
  return client.$extends(initExtension).$extends(settingsObserver)
}
