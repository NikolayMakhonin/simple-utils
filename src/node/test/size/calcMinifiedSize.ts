import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'
import type * as Vite from 'vite'
import type { PromiseLikeOrValue } from 'src/common/types/common'

// The module name is in a variable, so that bundlers cannot follow the import. A bundler that follows the import would
// put Vite into the build of this library, while Vite must be loaded from the node_modules of the project that calls
// calcMinifiedSize
const VITE_MODULE_NAME = 'vite'

// The code files of a folder, and the files among them that never get into the bundle: type declarations, tests, and
// the files of test, development and temporary folders
const CODE_FILE = /\.(ts|js|svelte)$/
const NOT_BUNDLED_FILE =
  /\.d\.ts$|\.(test|node|browser|chrome)\.[jt]s$|\.e2e\.(slow|long|manual)\.[jt]s$|(^|[\\/])-(test|dev|tmp)[\\/]/

// Every import stays out of the size, the virtual modules of Vite and of plugins among them, such as the preload helper
// of dynamic imports, which the external option of Rollup never excludes. An import of a part of the importing file
// stays in, because the bundle holds the part as code of that file. A plugin that compiles one file into several
// modules imports each part by the path of the file with a query, as the Svelte plugin imports the style that it
// compiles from the <style> of a component
const EXTERNAL_IMPORTS_PLUGIN: Vite.Plugin = {
  name: 'external-imports',
  enforce: 'pre',
  resolveId: {
    // The hook runs before the resolveId hooks of the plugins of the project, because a plugin that resolved an import
    // first would put the code of that import into the size
    order: 'pre',
    handler(id, importer) {
      if (importer != null && !id.startsWith(importer + '?')) {
        return { id, external: true }
      }
      return null
    },
  },
}

// The builds running at the moment, which share NODE_ENV of the process, and the NODE_ENV that the last of them
// restores
let buildsCount = 0
let nodeEnvBeforeBuilds: undefined | string

/**
 * Calculates how many bytes the JS and the CSS of the files take in a production bundle that Vite builds, the parts of
 * a file that a plugin compiles into modules of their own among them, without the code and the stylesheets that the
 * files import: builds every file on its own with the Vite of the calling project and minifies it; a folder stands for
 * its code files (`.ts`, `.js`, `.svelte`) without type declarations, tests, and the files of `-test`, `-dev` and
 * `-tmp` folders. Works exclusively in Node, so the tests that use it go to `*.node.ts` files
 * @param urls files and folders as file URLs, such as `new URL('./file.ts', import.meta.url)` in the calling test
 */
export async function calcMinifiedSize(
  urls: URL[],
  options?: null | CalcMinifiedSizeOptions,
): Promise<number> {
  const files: string[] = []
  for (let i = 0, len = urls.length; i < len; i++) {
    const inputPath = fileURLToPath(urls[i])
    const stat = await fs.promises.stat(inputPath)
    if (!stat.isDirectory()) {
      files.push(inputPath)
      continue
    }
    const folderFiles = await fs.promises.readdir(inputPath, {
      recursive: true,
    })
    const filesCount = files.length
    for (let j = 0, filesLen = folderFiles.length; j < filesLen; j++) {
      const folderFile = folderFiles[j]
      if (CODE_FILE.test(folderFile) && !NOT_BUNDLED_FILE.test(folderFile)) {
        files.push(path.join(inputPath, folderFile))
      }
    }
    if (files.length === filesCount) {
      throw new Error(
        `[test][calcMinifiedSize] folder (${inputPath}) has no code files`,
      )
    }
  }

  const viteConfig =
    typeof options?.viteConfig === 'function'
      ? await options.viteConfig(files)
      : options?.viteConfig

  const vite: typeof Vite = await import(/* @vite-ignore */ VITE_MODULE_NAME)

  // Vite builds production code exclusively under NODE_ENV=production; under the NODE_ENV=test of vitest it keeps
  // the development code: import.meta.env.DEV branches, the development mode of Svelte components, etc
  if (buildsCount === 0) {
    nodeEnvBeforeBuilds = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
  }
  buildsCount++
  try {
    const output = await vite.build(
      // The settings of the measurement override those of the project, so that the project cannot change which code
      // the size counts
      vite.mergeConfig<Vite.InlineConfig, Vite.InlineConfig>(viteConfig ?? {}, {
        configFile: false,
        logLevel: 'silent',
        plugins: [EXTERNAL_IMPORTS_PLUGIN],
        build: {
          write: false,
          rollupOptions: {
            input: files,
            preserveEntrySignatures: 'strict',
            // Every import gets the same one-character path, because the bundle has no import paths, and the real
            // paths, absolute ones among them, would make the size depend on the location of the project
            output: {
              paths: () => '_',
            },
          },
        },
      }),
    )
    if (!('output' in output)) {
      throw new Error('[test][calcMinifiedSize] the build returned no output')
    }
    return calcOutputSize(output)
  } finally {
    buildsCount--
    if (buildsCount === 0) {
      if (nodeEnvBeforeBuilds == null) {
        delete process.env.NODE_ENV
      } else {
        process.env.NODE_ENV = nodeEnvBeforeBuilds
      }
    }
  }
}

export type CalcMinifiedSizeOptions = {
  /**
   * Settings of the production build of the project, such as its plugins, aliases, and browser target, with which Vite
   * builds the files, so that the size counts the code that the production bundle of the project holds. A function
   * gives settings for the files that the build takes, so that a plugin that exclusively some files need loads for
   * them alone
   */
  viteConfig?: null | Vite.InlineConfig | CalcMinifiedSizeCreateViteConfig
}

/**
 * Gives the settings of the production build for the files that calcMinifiedSize builds, which it passes as absolute
 * paths, the code files of a folder among them
 */
export type CalcMinifiedSizeCreateViteConfig = (
  files: readonly string[],
) => PromiseLikeOrValue<Vite.InlineConfig>

/**
 * Calculates how many bytes the JS and the CSS of the output of a build take in the production bundle
 */
function calcOutputSize(output: Vite.Rolldown.RolldownOutput): number {
  let size = 0
  const items = output.output
  for (let i = 0, len = items.length; i < len; i++) {
    const item = items[i]
    if (item.type === 'chunk') {
      size += Buffer.byteLength(item.code)
    } else if (item.fileName.endsWith('.css')) {
      size += Buffer.byteLength(item.source)
    }
  }
  return size
}
