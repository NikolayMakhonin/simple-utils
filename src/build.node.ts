import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFile } from 'child_process'
import * as fs from 'fs'
import { createRequire, isBuiltin } from 'module'
import * as path from 'path'
import { pathToFileURL } from 'url'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

const PACKAGE_JSON = path.resolve('package.json')
// A project that has the built package as its dependency, so that Node.js finds the package by its name. Each process
// has a project of its own, because the build empties its folder, which this test in another process could be reading
const PROJECT_DIR = path.resolve(`-tmp/-test/build/${process.pid}`)
const PACKAGE_DIR = path.join(PROJECT_DIR, 'node_modules/@flemist/simple-utils')
const OUT_DIR = path.join(PACKAGE_DIR, 'build')
const VITE_CLI = path.resolve('node_modules/vite/bin/vite.js')
const WORKER_SCRIPT = path.resolve(
  'src/common/worker/-test/worker-message-late.ts',
)
const ENTRIES = ['common', 'node', 'browser']

/**
 * Creates and terminates a worker with createWorkerVite of the built library
 * in a new Node.js process. Returns the output of the process: 'terminated' on success.
 * importCode is an expression that returns a promise of the library module.
 * A new process, because vitest transforms the modules that a test imports
 */
async function createWorkerInNode(importCode: string): Promise<string> {
  const { stdout } = await execFileAsync(process.execPath, [
    '-e',
    `${importCode}.then(async ({ createWorkerVite }) => {
      const worker = await createWorkerVite(${JSON.stringify(WORKER_SCRIPT)})
      await worker.terminate()
      console.log('terminated')
    })`,
  ])
  return stdout.trim()
}

describe('build', { timeout: 2 * 60 * 1000 }, () => {
  beforeAll(
    async () => {
      await execFileAsync(
        process.execPath,
        [VITE_CLI, 'build', '--outDir', OUT_DIR, '--logLevel', 'silent'],
        { env: { ...process.env, NODE_ENV: 'production' } },
      )
      await fs.promises.copyFile(
        PACKAGE_JSON,
        path.join(PACKAGE_DIR, 'package.json'),
      )
      // Without a package.json of its own, the project would belong to the package of this library, and the name of the
      // library would lead Node.js to the build folder of the library itself
      await fs.promises.writeFile(
        path.join(PROJECT_DIR, 'package.json'),
        JSON.stringify({ name: 'build-test' }),
      )
    },
    2 * 60 * 1000,
  )

  afterAll(async () => {
    await fs.promises.rm(PROJECT_DIR, { recursive: true, force: true })
  })

  it('cjs and esm entries export the same names', async () => {
    const require = createRequire(import.meta.url)
    for (let i = 0; i < ENTRIES.length; i++) {
      const entry = path.join(OUT_DIR, ENTRIES[i])
      const namesCjs = Object.keys(
        require(path.join(entry, 'index.cjs')) as object,
      )
      const { stdout } = await execFileAsync(process.execPath, [
        '-e',
        `import(${JSON.stringify(pathToFileURL(path.join(entry, 'index.mjs')).href)})
          .then(o => console.log(JSON.stringify(Object.keys(o))))`,
      ])
      expect(namesCjs.length).toBeGreaterThan(0)
      expect(new Set(namesCjs)).toEqual(new Set(JSON.parse(stdout) as string[]))
    }
  })

  // If import and require got different files, each of the two would run the code of the library. Whatever the library
  // has once for a process, such as its clock of dates, would then exist twice
  it('import and require of each entry of the package give the same objects in Node.js', async () => {
    const { name, exports } = await readPackageJson()
    const specifiers = getEntries(exports).map(o => name + o.substring(1))
    const modulesLoaded = await loadByImportAndRequire(
      specifiers.map(o => ({ importSpecifier: o, requireId: o })),
    )
    expect(modulesLoaded).toHaveLength(ENTRIES.length)
    expectSameObjects(modulesLoaded)
  })

  // A Node.js before 20.19 and 22.12 does not know the condition module-sync, so it loads the cjs file of an entry for
  // import too
  it('import of each cjs entry file gives every name of it, as the object that require gives', async () => {
    const files = ENTRIES.map(o => path.join(OUT_DIR, o, 'index.cjs'))
    const modulesLoaded = await loadByImportAndRequire(
      files.map(o => ({
        importSpecifier: pathToFileURL(o).href,
        requireId: o,
      })),
    )
    expect(modulesLoaded).toHaveLength(ENTRIES.length)
    expectSameObjects(modulesLoaded)
  })

  // A tool that can load both formats chooses the file of an entry by its conditions. Node.js takes one file for import
  // and require where module-sync stands first, and a bundler where module does
  it('no entry of package.json leads import and require to different files', async () => {
    const { exports } = await readPackageJson()
    const tools: Record<string, string[]> = {
      'Node.js that loads an ES module by require': ['node', 'module-sync'],
      'Node.js before that': ['node'],
      'a bundler for the web': ['browser', 'module'],
      'a bundler for Node.js': ['node', 'module'],
      'a bundler for another environment': ['module'],
    }
    const filesDifferent: string[] = []
    for (const entry of getEntries(exports)) {
      for (const [tool, conditions] of Object.entries(tools)) {
        const fileImport = resolveConditions(exports[entry], [
          ...conditions,
          'import',
        ])
        const fileRequire = resolveConditions(exports[entry], [
          ...conditions,
          'require',
        ])
        expect(fileImport).not.toBeNull()
        if (fileImport !== fileRequire) {
          filesDifferent.push(
            `${entry}, ${tool}: ${fileImport}, ${fileRequire}`,
          )
        }
      }
    }
    expect(filesDifferent).toEqual([])
  })

  it('every cjs file runs in strict mode, as the ES modules of its source do', async () => {
    const files = await fs.promises.readdir(OUT_DIR, { recursive: true })
    const cjsFiles = files.filter(o => /\.c?js$/u.test(o))
    expect(cjsFiles.length).toBeGreaterThanOrEqual(ENTRIES.length)
    const sloppyFiles: string[] = []
    for (let i = 0; i < cjsFiles.length; i++) {
      const file = path.join(OUT_DIR, cjsFiles[i])
      const code = await fs.promises.readFile(file, 'utf8')
      if (!code.startsWith('"use strict";')) {
        sloppyFiles.push(cjsFiles[i])
      }
    }
    expect(sloppyFiles).toEqual([])
  })

  it('cjs bundle creates and terminates a vite worker', async () => {
    const file = path.join(OUT_DIR, 'common/index.cjs')
    const result = await createWorkerInNode(
      `Promise.resolve(require(${JSON.stringify(file)}))`,
    )
    expect(result).toBe('terminated')
  })

  it('esm bundle creates and terminates a vite worker', async () => {
    const url = pathToFileURL(path.join(OUT_DIR, 'common/index.mjs')).href
    const result = await createWorkerInNode(`import(${JSON.stringify(url)})`)
    expect(result).toBe('terminated')
  })

  it('contains no test files', async () => {
    const files = await fs.promises.readdir(OUT_DIR, { recursive: true })
    const testFiles = files.filter(o =>
      /\.(?:test|node|browser|chrome)\.|\.e2e\.(?:slow|long|manual)\.|[\\/]-test[\\/]/u.test(
        o,
      ),
    )
    expect(testFiles).toEqual([])
  })

  // A package manager can hide any other package from the declarations of the library. TypeScript then takes every type
  // from it for any
  it('the declarations import only packages that package.json names for the users of the library', async () => {
    const { dependencies, peerDependencies } = await readPackageJson()
    const files = await fs.promises.readdir(OUT_DIR, { recursive: true })
    const packages = new Set<string>()
    for (const file of files.filter(o => o.endsWith('.d.ts'))) {
      const code = await fs.promises.readFile(path.join(OUT_DIR, file), 'utf8')
      for (const { groups } of code.matchAll(
        /\b(?:from |import\()['"](?<name>(?:@[^'"/]+\/)?[^.'"/][^'"/]*)/gu,
      )) {
        packages.add(groups!.name)
      }
    }
    expect(packages).toContain('@flemist/abort-controller-fast')
    const declared = { ...dependencies, ...peerDependencies }
    expect(
      [...packages].filter(o => !isBuiltin(o) && !(o in declared)),
    ).toEqual([])
  })
})

/** A value of `exports` of package.json: a file, or the files by the conditions under which a tool takes each of them */
type ExportsTarget = string | { [condition: string]: ExportsTarget }

type PackageJson = {
  name: string
  exports: Record<string, ExportsTarget>
  dependencies: Record<string, string>
  peerDependencies: Record<string, string>
}

async function readPackageJson(): Promise<PackageJson> {
  return JSON.parse(
    await fs.promises.readFile(PACKAGE_JSON, 'utf8'),
  ) as PackageJson
}

/** The entries of `exports` that lead to code */
function getEntries(exports: PackageJson['exports']): string[] {
  return Object.keys(exports).filter(o => o !== './package.json')
}

type ModuleToLoad = {
  /** What import gets */
  importSpecifier: string
  /** What require gets */
  requireId: string
}

type ModuleLoaded = {
  /** How many names require has given */
  namesCount: number
  /** The names that import has not given as the same object */
  namesDifferent: string[]
}

/**
 * Loads each module by import and by require in one new Node.js process, which runs in the project that has the built
 * package. A new process, because vitest transforms the modules that a test imports
 */
async function loadByImportAndRequire(
  modules: ModuleToLoad[],
): Promise<ModuleLoaded[]> {
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { createRequire } from 'module'
      const require = createRequire(import.meta.url)
      const modulesLoaded = []
      for (const { importSpecifier, requireId } of ${JSON.stringify(modules)}) {
        const imported = await import(importSpecifier)
        const required = require(requireId)
        const names = Object.keys(required)
        modulesLoaded.push({
          namesCount: names.length,
          namesDifferent: names.filter(name => imported[name] !== required[name]),
        })
      }
      console.log(JSON.stringify(modulesLoaded))`,
    ],
    { cwd: PROJECT_DIR },
  )
  return JSON.parse(stdout) as ModuleLoaded[]
}

function expectSameObjects(modulesLoaded: ModuleLoaded[]): void {
  for (const { namesCount, namesDifferent } of modulesLoaded) {
    expect(namesCount).toBeGreaterThan(0)
    // With two copies of the code, hundreds of names differ, and the first ones tell enough
    expect(namesDifferent.slice(0, 5)).toEqual([])
  }
}

/**
 * Gives the file that a value of `exports` leads to for a tool with the given conditions, or null if none of them fits.
 * As in Node.js, the first key that is one of the conditions or `default` counts, and a nested value in which no key
 * fits lets the search go on with the next key
 */
function resolveConditions(
  target: ExportsTarget,
  conditions: readonly string[],
): string | null {
  if (typeof target === 'string') {
    return target
  }
  for (const [condition, targetNested] of Object.entries(target)) {
    if (condition === 'default' || conditions.includes(condition)) {
      const file = resolveConditions(targetNested, conditions)
      if (file != null) {
        return file
      }
    }
  }
  return null
}
