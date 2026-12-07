import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'
import type { Plugin } from 'vite'
import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from './calcMinifiedSize'

describe('calcMinifiedSize', () => {
  it('base', async () => {
    const importerSize = await calcMinifiedSize([
      new URL('./-test/calc-minified-size/importer.ts', import.meta.url),
    ])
    const importedSize = await calcMinifiedSize([
      new URL('./-test/calc-minified-size/imported.ts', import.meta.url),
    ])
    const styledSize = await calcMinifiedSize([
      new URL('./-test/calc-minified-size/styled.js', import.meta.url),
    ])
    // The folder stands for its three code files without its stylesheet and its -dev folder. The sizes of the files
    // add up to the size of the folder exclusively when each size leaves out what the file imports, because the build
    // of the folder holds once what several files share: the code that the files import from each other, and the
    // preload helper that Vite adds to importer.ts and styled.js for their dynamic imports
    expect(
      await calcMinifiedSize([
        new URL('./-test/calc-minified-size', import.meta.url),
      ]),
    ).toBe(importerSize + importedSize + styledSize)
  })

  it('css', async () => {
    const stylesheetSize = await calcMinifiedSize([STYLESHEET_URL])
    // A stylesheet counts minified, with the line break that ends minified output
    expect(stylesheetSize).toBe(
      Buffer.byteLength('.calc-minified-size{color:red}\n'),
    )
    // A part of a file that a plugin compiles into a module of its own counts with the file, as the style of a Svelte
    // component counts with the component: the plugin of this test gives styled.js a style with the rule of the
    // stylesheet
    expect(
      await calcMinifiedSize(
        [new URL('./-test/calc-minified-size/styled.js', import.meta.url)],
        { viteConfig: { plugins: [STYLE_PART_PLUGIN] } },
      ),
    ).toBe(
      (await calcMinifiedSize([
        new URL('./-test/calc-minified-size/styled.js', import.meta.url),
      ])) + stylesheetSize,
    )
  })

  it('plugins that resolve imports', async () => {
    // The imports stay out of the size also when a plugin of the project resolves them
    expect(
      await calcMinifiedSize(
        [new URL('./-test/calc-minified-size/importer.ts', import.meta.url)],
        { viteConfig: { plugins: [RESOLVING_PLUGIN] } },
      ),
    ).toBe(
      await calcMinifiedSize([
        new URL('./-test/calc-minified-size/importer.ts', import.meta.url),
      ]),
    )
  })

  it('viteConfig of the files', async () => {
    const filesList: string[][] = []
    // A function gets the files that the build takes, the code files of a folder among them, and its settings count as
    // the same settings given as an object
    expect(
      await calcMinifiedSize(
        [new URL('./-test/calc-minified-size', import.meta.url)],
        {
          viteConfig: async files => {
            filesList.push([...files].sort())
            return { plugins: [STYLE_PART_PLUGIN] }
          },
        },
      ),
    ).toBe(
      await calcMinifiedSize(
        [new URL('./-test/calc-minified-size', import.meta.url)],
        { viteConfig: { plugins: [STYLE_PART_PLUGIN] } },
      ),
    )
    expect(filesList).toEqual([
      [
        fileURLToPath(
          new URL('./-test/calc-minified-size/imported.ts', import.meta.url),
        ),
        fileURLToPath(
          new URL('./-test/calc-minified-size/importer.ts', import.meta.url),
        ),
        fileURLToPath(
          new URL('./-test/calc-minified-size/styled.js', import.meta.url),
        ),
      ],
    ])
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./calcMinifiedSize.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1511)
  })

  it('errors', async () => {
    await expect(
      calcMinifiedSize([
        // fallow-ignore-next-line unresolved-import -- missing on purpose: the test checks the error of a missing file
        new URL('./-test/calc-minified-size/missing.ts', import.meta.url),
      ]),
    ).rejects.toThrow('ENOENT')
    await expect(
      calcMinifiedSize([
        new URL('./-test/calc-minified-size/dev-only', import.meta.url),
      ]),
    ).rejects.toThrow('has no code files')
  })
})

const STYLESHEET_URL = new URL(
  './-test/calc-minified-size/style.css',
  import.meta.url,
)
const STYLE_PART_QUERY = '?style&lang.css'

// Imitates a plugin that compiles one file into several modules, as the Svelte plugin compiles the <style> of a
// component into a module of its own: styled.js imports its style by its own path with a query, and the style holds
// the rule of the stylesheet. The file is a JS file, because Vite compiles as TypeScript every module whose path
// without the query ends with .ts, a style part of a .ts file among them, and that compilation fails on CSS
const STYLE_PART_PLUGIN: Plugin = {
  name: 'style-part',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/styled.js')) {
      return null
    }
    return code + `\nimport ${JSON.stringify(id + STYLE_PART_QUERY)}`
  },
  load(id) {
    if (!id.endsWith(STYLE_PART_QUERY)) {
      return null
    }
    return fs.promises.readFile(STYLESHEET_URL, 'utf8')
  },
}

// Imitates a plugin of a project that resolves imports itself, as a plugin of the aliases of tsconfig.json does: it
// resolves every relative import to a .ts file beside the importer
const RESOLVING_PLUGIN: Plugin = {
  name: 'resolving',
  enforce: 'pre',
  resolveId(id, importer) {
    if (importer == null || !id.startsWith('./')) {
      return null
    }
    return path.join(path.dirname(importer), id + '.ts')
  },
}
