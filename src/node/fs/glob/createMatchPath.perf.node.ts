import { inspect } from 'util'
import * as path from 'path'
import { describe, it } from 'vitest'
import { calcPerformance } from 'rdtsc/node'
import { createMatchPath } from './createMatchPath'

describe('createMatchPath perf', () => {
  // The files that a caller looks for, and the ignored paths of a project
  const options = {
    globs: [
      'src/**/*.ts',
      '!**/*.test.ts',
      '^.git',
      '^**/node_modules',
      '^dist',
      '^build/',
      '^coverage',
      '^**/*.log',
      '^**/.DS_Store',
      '^**/{temp,tmp}',
      '^!tmp',
      '^.env.local',
    ],
    rootDir: path.resolve('/projects/app'),
  }
  const matchPath = createMatchPath(options)
  // Each call gets another path, as in a walk of a folder
  const PATHS_COUNT = 16
  // The time is measured in steps of a counter. Each measured function makes many calls, so that it lasts many steps
  const CALLS_COUNT = 100

  function createRepeatedCall(
    getSubPath: (index: number) => string,
    isDirectory: boolean,
  ) {
    const paths: string[] = []
    for (let i = 0; i < PATHS_COUNT; i++) {
      paths.push(path.join(options.rootDir, getSubPath(i)))
    }
    return () => {
      let count = 0
      for (let i = 0; i < CALLS_COUNT; i++) {
        if (matchPath(paths[i % PATHS_COUNT], isDirectory)) {
          count++
        }
      }
      return count
    }
  }

  it('matchPath for each kind of path in a walk, and one call of createMatchPath', () => {
    const result = calcPerformance({
      time: 5000,
      timeGc: 1000,
      funcs: [
        () => {},
        // An included file, a file that no glob matches, and an ignored file
        createRepeatedCall(i => `src/folder${i}/object/file${i}.ts`, false),
        createRepeatedCall(i => `src/folder${i}/object/file${i}.md`, false),
        createRepeatedCall(i => `src/folder${i}/object/file${i}.log`, false),
        // An ignored folder, a folder that can hold an included file, and a folder that cannot
        createRepeatedCall(i => `src/folder${i}/node_modules`, true),
        createRepeatedCall(i => `src/folder${i}/object`, true),
        createRepeatedCall(i => `docs/folder${i}/object`, true),
        // A single call, because it takes about as long as 100 calls of matchPath
        () => createMatchPath(options),
      ],
    })
    console.log(
      '[test][createMatchPath] measured every path' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [474739 +/- 78629, 469330 +/- 72696, 484360 +/- 79355, 456647 +/- 71832, 513860 +/- 83650,
    // 462335 +/- 63376, 419292 +/- 96726]
    // gc.allocatedBytes.absoluteDiff: [61088 +/- 0, 61088 +/- 0, 61600 +/- 0, 52288 +/- 0, 60800 +/- 0, 60800 +/- 0,
    // 126312 +/- 0]
  })
})
