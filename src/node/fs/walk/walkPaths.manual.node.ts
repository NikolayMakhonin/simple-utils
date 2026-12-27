import { describe, expect, it } from 'vitest'
import * as path from 'path'
import { walkPaths } from './walkPaths'

const TIMEOUT = 24 * 60 * 60 * 1000

// Walks the drives C:, D:, and E: of this computer, which can take hours. It changes nothing
describe('walkPaths', () => {
  it(
    'walks whole drives with all their links',
    async () => {
      const timeStart = performance.now()
      const total = await walkPaths({
        paths: ['C:', 'D:', 'E:'],
        walkLinks: true,
        // Includes the items of the first two levels of each drive, without the folders node_modules and dist
        matchPath: itemPath =>
          /[\\/](?:node_modules|dist)$/u.test(itemPath)
            ? false
            : itemPath.split(path.sep).length <= 3 || null,
        log: { maxNestedLevel: 20 },
        handleError: (err: NodeJS.ErrnoException) => {
          // Windows gives nobody the list of some folders, such as C:\Users\<name>\Application Data
          console.warn(`[test][walkPaths] ${err.message}`)
          return true
        },
      })
      console.log(
        `[test][walkPaths] walked the drives; time: ${performance.now() - timeStart} ms` +
          `\ntotal: ${JSON.stringify(total, null, 2)}\n`,
      )
      expect(total.countDirs).toBeGreaterThan(0)
    },
    TIMEOUT,
  )
})
