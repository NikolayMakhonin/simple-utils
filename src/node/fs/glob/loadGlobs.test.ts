import { describe, it, expect, vi, afterEach } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { delay } from 'src/common/async/wait/delay'
import { poolFs } from 'src/node/fs/poolFs'
import { type GlobSource, loadGlobs, loadGlobsFromFile } from './loadGlobs'

const DIR_FILES = '-test/-res/loadGlobs'

afterEach(() => {
  vi.restoreAllMocks()
})

function pattern(value: string, exclude: boolean): GlobSource {
  return { value, valueType: 'pattern', exclude }
}

/** A file in DIR_FILES */
function file(name: string, exclude: boolean): GlobSource {
  return {
    value: `${DIR_FILES}/${name}`,
    valueType: 'file-contains-patterns',
    exclude,
  }
}

describe('loadGlobs', () => {
  it('gives an empty list without globs, and for a file without patterns', async () => {
    const globs = [
      pattern('', false),
      { ...file('', true), value: '' },
      file('empty.txt', false),
      file('comments-only.txt', true),
    ]
    for (const options of [{}, { globs: null }, { globs: [] }, { globs }]) {
      await expect(
        loadGlobs({ rootDir: __dirname, ...options }),
      ).resolves.toEqual([])
    }
  })

  it('gives a pattern as it is, with the mark ^ in front for exclude', async () => {
    const globs = [
      pattern('*.js', false),
      pattern('!a.js', false),
      pattern('*.ts', true),
      pattern('!a.ts', true),
    ]
    await expect(loadGlobs({ globs })).resolves.toEqual([
      '*.js',
      '!a.js',
      '^*.ts',
      '^!a.ts',
    ])
  })

  it('gives the patterns of a file as globs that count from rootDir', async () => {
    const globsOfFile = [
      `${DIR_FILES}/**/*.js`,
      `${DIR_FILES}/**/*.ts`,
      `!${DIR_FILES}/**/node_modules`,
      `${DIR_FILES}/**/dist/`,
      `${DIR_FILES}/**/build/`,
      `${DIR_FILES}/src/**/*.test.js`,
    ]
    for (const exclude of [false, true]) {
      await expect(
        loadGlobs({ rootDir: __dirname, globs: [file('globs.txt', exclude)] }),
      ).resolves.toEqual(globsOfFile.map(o => (exclude ? `^${o}` : o)))
    }
    await expect(
      loadGlobs({
        rootDir: __dirname,
        globs: [file('subdir/anchored.txt', false)],
      }),
    ).resolves.toEqual([
      `${DIR_FILES}/subdir/build`,
      `${DIR_FILES}/subdir/doc/frotz`,
    ])
  })

  it('gives no glob for a line that names no file', async () => {
    vi.spyOn(fs.promises, 'readFile').mockResolvedValue('/\n!\nsrc/\n.\n!/')
    const globs = [file('globs.txt', true)]
    await expect(loadGlobs({ rootDir: __dirname, globs })).resolves.toEqual([
      `^${DIR_FILES}/**/src/`,
    ])
  })

  it('takes the current folder without rootDir, and an absolute path of a file as it is', async () => {
    const { value } = file('subdir/anchored.txt', false)
    const filePath = path.resolve(__dirname, value)
    for (const globs of [
      [{ ...file('', false), value: path.relative('.', filePath) }],
      [{ ...file('', false), value: filePath }],
    ]) {
      for (const rootDir of [undefined, null, '.']) {
        const result = await loadGlobs({ rootDir, globs })
        expect(result.map(o => path.resolve(o))).toEqual([
          path.resolve(__dirname, DIR_FILES, 'subdir/build'),
          path.resolve(__dirname, DIR_FILES, 'subdir/doc/frotz'),
        ])
      }
    }
  })

  it('keeps the order of the list, whichever file is read first', async () => {
    const { readFile } = fs.promises
    vi.spyOn(fs.promises, 'readFile').mockImplementation(
      async (filePath, options) => {
        if ((filePath as string).endsWith('whitespace.txt')) {
          await delay(50)
        }
        return readFile(filePath, options)
      },
    )
    const globs = [
      pattern('a', false),
      file('whitespace.txt', false),
      pattern('b', true),
      file('subdir/nested.txt', true),
      pattern('c', false),
    ]
    await expect(loadGlobs({ rootDir: __dirname, globs })).resolves.toEqual([
      'a',
      `${DIR_FILES}/**/*.js`,
      `${DIR_FILES}/**/*.ts`,
      `!${DIR_FILES}/**/node_modules`,
      '^b',
      `^${DIR_FILES}/subdir/**/*.test.js`,
      `^${DIR_FILES}/subdir/**/coverage/`,
      'c',
    ])
  })

  it('reads a file with a slot of poolFs', async () => {
    const heldCounts: number[] = []
    vi.spyOn(fs.promises, 'readFile').mockImplementation(() => {
      heldCounts.push(poolFs.heldCount)
      return Promise.resolve('a')
    })
    await loadGlobs({ globs: [file('globs.txt', false)] })
    expect(heldCounts).toEqual([1])
    expect(poolFs.heldCount).toBe(0)
  })

  it('errors', async () => {
    const globs = [
      { ...pattern('*.js', false), valueType: 'patterns' as 'pattern' },
    ]
    await expect(loadGlobs({ globs })).rejects.toThrow(
      "[loadGlobs] valueType (patterns) of glob (*.js) should be 'file-contains-patterns' or 'pattern'",
    )
    await expect(
      loadGlobs({ globs: [pattern('a', false), file('missing', false)] }),
    ).rejects.toThrow('ENOENT')
  })
})

describe('loadGlobsFromFile', () => {
  describe('lines of a file', () => {
    it('gives the patterns of the file as they are', async () => {
      function load(name: string) {
        return loadGlobsFromFile(path.join(__dirname, DIR_FILES, name))
      }
      await expect(load('empty.txt')).resolves.toEqual([])
      await expect(load('globs.txt')).resolves.toEqual([
        '*.js',
        '*.ts',
        '!node_modules',
        'dist/',
        'build/',
        'src/**/*.test.js',
      ])
      await expect(load('missing')).rejects.toThrow('ENOENT')
    })

    it('leaves out comments, empty lines, and the spaces around a pattern, but no escaped space', async () => {
      const lines = [
        // The mark of the byte order, with which some editors of Windows begin a file
        '\uFEFF a ',
        '',
        '  ',
        '# comment',
        ' # comment',
        '\\#b',
        'c\\ ',
        'd\\   ',
        '\t!e\t',
        'f g',
      ]
      const spy = vi.spyOn(fs.promises, 'readFile')
      for (const lineEnd of ['\n', '\r\n']) {
        spy.mockResolvedValue(lines.join(lineEnd))
        await expect(loadGlobsFromFile('file')).resolves.toEqual([
          'a',
          '\\#b',
          'c\\ ',
          'd\\ ',
          '!e',
          'f g',
        ])
      }
    })
  })
})
