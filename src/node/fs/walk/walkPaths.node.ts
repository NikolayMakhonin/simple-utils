import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { Pool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { priorityCreate } from 'src/common/async/priority/Priority'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { delay } from 'src/common/async/wait/delay'
import { createMatchPath } from 'src/node/fs/glob/createMatchPath'
import { poolFs } from 'src/node/fs/poolFs'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import type {
  WalkPathHandlePathArg,
  WalkPathOptions,
  WalkPathStat,
} from './types'
import { walkPaths } from './walkPaths'

const DIR_TMP = `-tmp/-test/walkPaths/${process.pid}`
const { lstat, readdir } = fs.promises

beforeEach(async () => {
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  await fs.promises.mkdir(DIR_TMP, { recursive: true })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
})

/** The absolute path of a file or folder in DIR_TMP */
function resolve(subPath: string): string {
  return path.resolve(DIR_TMP, subPath)
}

/** Creates files with these texts in DIR_TMP, and the folders of these files */
async function writeFiles(files: Record<string, string>) {
  for (const [subPath, text] of Object.entries(files)) {
    await fs.promises.mkdir(path.dirname(resolve(subPath)), { recursive: true })
    await fs.promises.writeFile(resolve(subPath), text)
  }
}

/** Creates a link in DIR_TMP to a folder in DIR_TMP. Windows lets everybody create a link of this type */
async function linkDir(targetSubPath: string, linkSubPath: string) {
  await fs.promises.symlink(
    resolve(targetSubPath),
    resolve(linkSubPath),
    'junction',
  )
}

function sort(texts: string[]): string[] {
  return [...texts].sort((a, b) => (a > b ? 1 : a < b ? -1 : 0))
}

/** Gives the totals as size/files/folders/links */
function formatStat(stat: WalkPathStat): string {
  const { totalSize, countFiles, countDirs, countLinks } = stat
  return `${totalSize}/${countFiles}/${countDirs}/${countLinks}`
}

/**
 * Walks DIR_TMP. Of each call of handlePath, it gives the level, the path from DIR_TMP, and the totals of the item, as in
 * `1 file.txt 3/1/0/0`
 */
async function walk(options?: Partial<WalkPathOptions>) {
  const items: string[] = []
  const total = await walkPaths({
    paths: [DIR_TMP],
    ...options,
    handlePath: async arg => {
      const { level, path: itemPath, itemStat } = arg
      const subPath = path.relative(DIR_TMP, itemPath).replace(/\\/gu, '/')
      items.push(`${level} ${subPath || '.'} ${formatStat(itemStat)}`)
      return options?.handlePath ? options.handlePath(arg) : true
    },
  })
  return { items, sorted: sort(items), total: formatStat(total) }
}

describe('walkPaths', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./walkPaths.ts', import.meta.url),
        new URL('./WalkSteps.ts', import.meta.url),
        new URL('./logWalkItem.ts', import.meta.url),
        new URL('./helpers.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(4444)
  })

  it('gives each file and folder with its level and totals, a folder after the items inside it', async () => {
    await writeFiles({
      'file.txt': '1',
      'a/file.txt': '12',
      'a/b/x.txt': '123',
    })
    await fs.promises.mkdir(resolve('a/empty'))
    const { items, sorted, total } = await walk()
    expect(sorted).toEqual([
      '0 . 6/3/4/0',
      '1 a 5/2/3/0',
      '1 file.txt 1/1/0/0',
      '2 a/b 3/1/1/0',
      '2 a/empty 0/0/1/0',
      '2 a/file.txt 2/1/0/0',
      '3 a/b/x.txt 3/1/0/0',
    ])
    expect(total).toBe('6/3/4/0')
    expect(items.at(-1)).toBe('0 . 6/3/4/0')
    expect(items.indexOf('2 a/b 3/1/1/0')).toBeGreaterThan(
      items.indexOf('3 a/b/x.txt 3/1/0/0'),
    )
  })

  it('takes files, absolute paths, and an empty list for paths', async () => {
    await writeFiles({ 'file.txt': '1', 'a/file.txt': '12' })
    await expect(walk({ paths: [] })).resolves.toMatchObject({
      items: [],
      total: '0/0/0/0',
    })
    const { sorted, total } = await walk({
      paths: [`${DIR_TMP}/file.txt`, resolve('a')],
    })
    expect(sorted).toEqual([
      '0 a 2/1/1/0',
      '0 file.txt 1/1/0/0',
      '1 a/file.txt 2/1/0/0',
    ])
    expect(total).toBe('3/2/1/0')
  })

  it('joins the path of a root folder and the names in it with one separator', async () => {
    const { root } = path.parse(process.cwd())
    const itemPaths: string[] = []
    const { total } = await walk({
      paths: [root],
      // Leaves out everything inside the root folder
      matchPath: itemPath => {
        itemPaths.push(itemPath)
        return itemPath === root
      },
    })
    expect(total).toBe('0/0/1/0')
    const [firstName] = path.relative(root, process.cwd()).split(path.sep)
    expect(itemPaths).toContain(root + firstName)
    expect(itemPaths).toEqual(itemPaths.map(o => path.normalize(o)))
  })

  it('takes an item only once if it is given twice or lies inside another given path', async () => {
    await writeFiles({ 'file.txt': '1', 'a/file.txt': '12' })
    const { items, total } = await walk({
      paths: [DIR_TMP, resolve('a'), `${DIR_TMP}/a/`, resolve('file.txt')],
    })
    expect(items).toHaveLength(4)
    expect(total).toBe('3/2/2/0')
  })

  it('gives the stat of the item, and the totals of the same folder so far', async () => {
    await writeFiles({ 'a.txt': '1', 'b.txt': '12' })
    const args: WalkPathHandlePathArg[] = []
    const totals: string[] = []
    await walk({
      // With one slot, the calls come one after another
      pool: new Pool(1),
      handlePath: arg => {
        args.push(arg)
        totals.push(formatStat(arg.totalStat))
        return true
      },
    })
    expect(args.map(o => [o.stat.isFile, o.stat.size])).toEqual([
      [true, 1],
      [true, 2],
      [false, (await lstat(DIR_TMP)).size],
    ])
    expect(totals).toEqual(['0/0/0/0', '1/1/0/0', '0/0/0/0'])
  })

  it('gives the latest date of the files in maxFileDateModified', async () => {
    await writeFiles({ 'a/old.txt': '', 'a/new.txt': '', 'b/old.txt': '' })
    const dateOld = new Date('2020-01-01')
    const dateNew = new Date('2021-01-01')
    for (const subPath of ['a/old.txt', 'b/old.txt']) {
      await fs.promises.utimes(resolve(subPath), dateOld, dateOld)
    }
    await fs.promises.utimes(resolve('a/new.txt'), dateNew, dateNew)
    const dates: Record<string, number> = {}
    const total = await walkPaths({
      paths: [DIR_TMP],
      handlePath: ({ path: itemPath, stat, itemStat }) => {
        if (stat.isDirectory) {
          dates[path.basename(itemPath)] = itemStat.maxFileDateModified
        }
        return true
      },
    })
    expect(dates).toMatchObject({ a: dateNew.getTime(), b: dateOld.getTime() })
    expect(total.maxFileDateModified).toBe(dateNew.getTime())
  })

  it('leaves out an item for which handlePath gives false, a folder with everything inside it', async () => {
    await writeFiles({ 'file.txt': '1', 'a/x.txt': '12', 'a/y.txt': '123' })
    const isFile = await walk({ handlePath: ({ stat }) => !stat.isFile })
    expect(isFile.total).toBe('0/0/2/0')
    const isDirA = await walk({
      handlePath: ({ path: itemPath }) => itemPath !== resolve('a'),
    })
    expect(isDirA.sorted).toEqual([
      '0 . 1/1/1/0',
      '1 a 5/2/1/0',
      '1 file.txt 1/1/0/0',
      '2 a/x.txt 2/1/0/0',
      '2 a/y.txt 3/1/0/0',
    ])
    expect(isDirA.total).toBe('1/1/1/0')
  })

  it('handles and counts each path of a file that has several hard links', async () => {
    await writeFiles({ 'a.txt': 'xyz' })
    await fs.promises.link(resolve('a.txt'), resolve('b.txt'))
    const { sorted, total } = await walk()
    expect(sorted).toEqual([
      '0 . 6/2/1/0',
      '1 a.txt 3/1/0/0',
      '1 b.txt 3/1/0/0',
    ])
    expect(total).toBe('6/2/1/0')
  })

  it('counts an item that is neither a folder nor a link as a file', async () => {
    await writeFiles({ socket: '' })
    vi.spyOn(fs.promises, 'lstat').mockImplementation(async filePath => {
      const stats = await lstat(filePath, { bigint: true })
      if (filePath === resolve('socket')) {
        stats.isFile = () => false
        stats.isSocket = () => true
      }
      return stats
    })
    expect((await walk()).total).toBe('0/1/1/0')
  })

  describe('matchPath', () => {
    it('gets each absolute path, and whether it is a folder', async () => {
      await writeFiles({ 'a/file.txt': '' })
      await linkDir('a', 'link')
      const calls: string[] = []
      await walk({
        paths: [DIR_TMP, resolve('a/file.txt')],
        matchPath: (itemPath, isDirectory) => {
          calls.push(`${itemPath} ${isDirectory}`)
          return null
        },
      })
      expect(sort(calls)).toEqual([
        `${resolve('.')} true`,
        `${resolve('a')} true`,
        `${resolve('a/file.txt')} false`,
        `${resolve('a/file.txt')} false`,
        `${resolve('link')} false`,
      ])
    })

    it('skips a folder with false, and keeps a file of the same name', async () => {
      await writeFiles({ 'out/build/x.txt': 'x', 'tools/build': 'xyz' })
      const { sorted, total } = await walk({
        matchPath: (itemPath, isDirectory) =>
          !(isDirectory && path.basename(itemPath) === 'build'),
      })
      expect(sorted).toEqual([
        '0 . 3/1/3/0',
        '1 out 0/0/1/0',
        '1 tools 3/1/1/0',
        '2 tools/build 3/1/0/0',
      ])
      expect(total).toBe('3/1/3/0')
    })

    it('includes a folder with null only together with an included item inside it', async () => {
      await writeFiles({
        'a/b/file.ts': '1',
        'a/b/file.txt': '12',
        'c/file.txt': '123',
      })
      const { sorted, total } = await walk({
        matchPath: itemPath => (itemPath.endsWith('.ts') ? true : null),
      })
      expect(sorted).toEqual([
        '0 . 1/1/3/0',
        '1 a 1/1/2/0',
        '2 a/b 1/1/1/0',
        '3 a/b/file.ts 1/1/0/0',
      ])
      expect(total).toBe('1/1/3/0')
    })

    it('includes a folder with null also if only a folder and a link inside it are included', async () => {
      await fs.promises.mkdir(resolve('a/dir'), { recursive: true })
      await linkDir('a/dir', 'a/link')
      const { size } = await lstat(resolve('a/link'))
      const { sorted } = await walk({
        matchPath: itemPath =>
          path.dirname(itemPath) === resolve('a') ? true : null,
      })
      expect(sorted).toEqual([
        `0 . ${size}/0/3/1`,
        `1 a ${size}/0/2/1`,
        '2 a/dir 0/0/1/0',
        `2 a/link ${size}/0/0/1`,
      ])
    })

    it('includes a folder with true also if nothing inside it is included', async () => {
      await writeFiles({ 'a/file.txt': '1', 'b/file.txt': '1' })
      const { sorted } = await walk({
        matchPath: itemPath => (itemPath === resolve('a') ? true : null),
      })
      expect(sorted).toEqual(['0 . 0/0/2/0', '1 a 0/0/1/0'])
    })

    it('finds what a later glob of createMatchPath includes inside an excluded folder', async () => {
      await writeFiles({
        'a.txt': '1',
        'dist/keep.txt': '12',
        'dist/b.txt': '123',
        'dist/c/keep.txt': '1234',
      })
      const { sorted } = await walk({
        matchPath: createMatchPath({
          globs: ['**', '!dist', 'dist/keep.txt'],
          rootDir: DIR_TMP,
        }),
      })
      expect(sorted).toEqual([
        '0 . 3/2/2/0',
        '1 a.txt 1/1/0/0',
        '1 dist 2/1/1/0',
        '2 dist/keep.txt 2/1/0/0',
      ])
    })

    it('applies to the given paths too', async () => {
      await writeFiles({
        'a/file.txt': '1',
        'b/file.txt': '12',
        'c.txt': '123',
      })
      const { sorted } = await walk({
        paths: [resolve('a'), resolve('b'), resolve('c.txt')],
        matchPath: itemPath =>
          itemPath === resolve('a')
            ? false
            : itemPath === resolve('c.txt')
              ? null
              : true,
      })
      expect(sorted).toEqual(['0 b 2/1/1/0', '1 b/file.txt 2/1/0/0'])
    })

    it('leaves out a file with false or null without a read of its stat', async () => {
      await writeFiles({ 'false.txt': '', 'null.txt': '', 'true.txt': '' })
      const spy = vi.spyOn(fs.promises, 'lstat')
      await walk({
        matchPath: (itemPath, isDirectory) =>
          isDirectory || itemPath.endsWith('true.txt')
            ? true
            : itemPath.endsWith('null.txt')
              ? null
              : false,
      })
      expect(spy.mock.calls.map(([filePath]) => filePath)).toEqual([
        resolve('.'),
        resolve('true.txt'),
      ])
    })
  })

  describe('links', () => {
    it('without walkLinks, a link counts by itself', async () => {
      await writeFiles({ 'a/file.txt': 'xyz' })
      await linkDir('a', 'link')
      const { size, mtimeMs } = await lstat(resolve('link'))
      const spy = vi.spyOn(fs.promises, 'realpath')
      const { sorted } = await walk({ paths: [resolve('link')] })
      expect(sorted).toEqual([`0 link ${size}/0/0/1`])
      // In Windows, realpath fails on some drives, such as RAM disks, so the walk must not need it here
      // see: https://github.com/browserify/resolve/pull/229
      expect(spy).not.toHaveBeenCalled()
      const total = await walkPaths({ paths: [resolve('link')] })
      expect(total.maxFileDateModified).toBe(Math.floor(mtimeMs))
    })

    it('follows a chain of relative links and counts its target once, under the path of the first link with its stat', async () => {
      await writeFiles({ 'b/target.txt': 'xyz' })
      await fs.promises.mkdir(resolve('a'))
      await fs.promises.symlink('target.txt', resolve('b/l2'), 'file')
      await fs.promises.symlink('../b/l2', resolve('a/l1'), 'file')
      const areLinks: boolean[] = []
      const { items, total } = await walk({
        paths: [resolve('a')],
        walkLinks: true,
        handlePath: ({ stat }) => {
          areLinks.push(stat.isSymbolicLink)
          return true
        },
      })
      expect(items).toEqual(['1 a/l1 3/1/0/1', '0 a 3/1/1/1'])
      expect(areLinks).toEqual([true, false])
      expect(total).toBe('3/1/1/1')
    })

    it('gives the items of the folder to which a link leads with paths through the link', async () => {
      await writeFiles({ 'target/b/file.txt': 'xyz' })
      await fs.promises.mkdir(resolve('a'))
      await linkDir('target', 'a/link')
      const { sorted, total } = await walk({
        paths: [resolve('a')],
        walkLinks: true,
      })
      expect(sorted).toEqual([
        '0 a 3/1/3/1',
        '1 a/link 3/1/2/1',
        '2 a/link/b 3/1/1/0',
        '3 a/link/b/file.txt 3/1/0/0',
      ])
      expect(total).toBe('3/1/3/1')
    })

    it('a link to a file that the walk counts anyway adds only its countLinks', async () => {
      await writeFiles({ 'file.txt': 'xyz' })
      await fs.promises.symlink('file.txt', resolve('link'), 'file')
      expect((await walk({ walkLinks: true })).total).toBe('3/1/1/1')
    })

    it('a link whose target does not exist adds only its countLinks', async () => {
      await linkDir('missing', 'link')
      const { sorted } = await walk({ walkLinks: true })
      expect(sorted).toEqual(['0 . 0/0/1/1', '1 link 0/0/0/1'])
    })

    it('ends for a link to a folder that holds it, also if the given path leads through another link', async () => {
      await writeFiles({ 'real/a/file.txt': 'xyz' })
      await linkDir('real', 'real/a/loop')
      await linkDir('.', 'way')
      for (const givenPath of ['real', 'way/real', 'way']) {
        const { items, total } = await walk({
          paths: [resolve(givenPath)],
          walkLinks: true,
        })
        // From the path way, the walk also counts DIR_TMP, to which this link leads. DIR_TMP holds the link too, but the
        // walk has taken it already
        const isWay = givenPath === 'way'
        expect(total).toBe(isWay ? '3/1/3/2' : '3/1/2/1')
        expect(items).toHaveLength(isWay ? 5 : 4)
      }
    })

    it('asks matchPath for the path of a link, not of its target', async () => {
      await writeFiles({ 'target/file.ts': '1', 'target/file.txt': '12' })
      await fs.promises.mkdir(resolve('a'))
      await linkDir('target', 'a/link')
      await fs.promises.symlink('../target/file.ts', resolve('a/l.ts'), 'file')
      function walkLinks(matchPath: WalkPathOptions['matchPath']) {
        return walk({ paths: [resolve('a')], walkLinks: true, matchPath })
      }
      const isTs = await walkLinks(itemPath =>
        path.basename(itemPath) === 'file.ts' ? true : null,
      )
      expect(isTs.sorted).toEqual([
        '0 a 1/1/2/1',
        '1 a/link 1/1/1/1',
        '2 a/link/file.ts 1/1/0/0',
      ])
      const spy = vi.spyOn(fs.promises, 'realpath')
      const isNotLink = await walkLinks(
        itemPath => itemPath !== resolve('a/link'),
      )
      expect(isNotLink.sorted).toEqual(['0 a 1/1/1/1', '1 a/l.ts 1/1/0/1'])
      // The target of an excluded link can lie on a drive that does not answer, so the walk leaves it alone
      const names = spy.mock.calls.map(([o]) => path.basename(o as string))
      expect(names).toContain('l.ts')
      expect(names).not.toContain('link')
      expect((await walkLinks(() => null)).items).toEqual([])
    })

    describe('asks matchPath again for a link that leads to a folder, now as a folder', () => {
      beforeEach(async () => {
        await writeFiles({ 'b/c/target/file.txt': 'xyz', 'b/file.txt': '1' })
        await fs.promises.mkdir(resolve('a'))
        await linkDir('b/c/target', 'a/link')
        await fs.promises.symlink(
          '../b/file.txt',
          resolve('a/linkFile'),
          'file',
        )
      })

      /** Walks DIR_TMP. With one slot, the walk always follows a/link before it comes to b/c/target, which lies deeper */
      function walkLinks(matchPath: WalkPathOptions['matchPath']) {
        return walk({ walkLinks: true, pool: new Pool(1), matchPath })
      }

      it('and follows it with true and null', async () => {
        const calls: string[] = []
        const { sorted } = await walkLinks((itemPath, isDirectory) => {
          if (path.dirname(itemPath) === resolve('a')) {
            calls.push(`${path.basename(itemPath)} ${isDirectory}`)
          }
          return itemPath.endsWith('file.txt') ? true : null
        })
        expect(calls).toEqual(['link false', 'linkFile false', 'link true'])
        expect(sorted).toEqual([
          '0 . 4/2/4/1',
          '1 a 3/1/2/1',
          '1 b 1/1/1/0',
          '2 a/link 3/1/1/1',
          '2 b/file.txt 1/1/0/0',
          '3 a/link/file.txt 3/1/0/0',
        ])
      })

      it('and includes it with true, also if the first answer was null and the folder is empty', async () => {
        await fs.promises.unlink(resolve('b/c/target/file.txt'))
        const { sorted } = await walkLinks((itemPath, isDirectory) =>
          isDirectory && itemPath === resolve('a/link') ? true : null,
        )
        expect(sorted).toEqual([
          '0 . 0/0/3/1',
          '1 a 0/0/2/1',
          '2 a/link 0/0/1/1',
        ])
      })

      it('and skips it with false, and takes the folder on its own path', async () => {
        for (const isIncluded of [true, null]) {
          const { sorted } = await walkLinks((itemPath, isDirectory) =>
            itemPath === resolve('a/link')
              ? isDirectory
                ? false
                : isIncluded
              : itemPath.endsWith('file.txt') || null,
          )
          expect(sorted).toEqual([
            '0 . 4/2/4/0',
            '1 b 4/2/3/0',
            '2 b/c 3/1/2/0',
            '2 b/file.txt 1/1/0/0',
            '3 b/c/target 3/1/1/0',
            '4 b/c/target/file.txt 3/1/0/0',
          ])
        }
      })

      it('also after false, so the walk includes the link to a folder, and not the one to a file', async () => {
        const { sorted } = await walkLinks(
          (itemPath, isDirectory) =>
            !!isDirectory || path.basename(itemPath) === 'file.txt',
        )
        expect(sorted).toEqual([
          '0 . 4/2/5/1',
          '1 a 3/1/2/1',
          '1 b 1/1/2/0',
          '2 a/link 3/1/1/1',
          '2 b/c 0/0/1/0',
          '2 b/file.txt 1/1/0/0',
          '3 a/link/file.txt 3/1/0/0',
        ])
      })

      it('also after false, so a later glob of createMatchPath includes something inside an excluded link', async () => {
        const matchPath = createMatchPath({
          globs: ['**', '!a/link*', 'a/link/file.txt', 'a/linkFile/file.txt'],
          rootDir: DIR_TMP,
        })
        for (const givenPath of ['a', 'a/link']) {
          const { sorted } = await walk({
            paths: [resolve(givenPath)],
            walkLinks: true,
            matchPath,
          })
          const level = givenPath === 'a' ? 1 : 0
          expect(sorted).toEqual([
            ...(level ? ['0 a 3/1/2/1'] : []),
            `${level} a/link 3/1/1/1`,
            `${level + 1} a/link/file.txt 3/1/0/0`,
          ])
        }
      })

      it('so a glob of createMatchPath finds the folder that it names', async () => {
        const { sorted } = await walkLinks(
          createMatchPath({ globs: ['*/c/target/*'], rootDir: DIR_TMP }),
        )
        expect(sorted).toEqual([
          '0 . 3/1/4/0',
          '1 b 3/1/3/0',
          '2 b/c 3/1/2/0',
          '3 b/c/target 3/1/1/0',
          '4 b/c/target/file.txt 3/1/0/0',
        ])
      })
    })
  })

  describe('pool', () => {
    it('handlePath and handleError can wait for a slot of the pool of the walk', async () => {
      await writeFiles({ 'file.txt': '' })
      const pool = new Pool(1)
      async function waitPool() {
        expect(pool.heldCount).toBe(0)
        await poolRunWait({ pool, count: 1, func: () => {} })
        return true
      }
      const { total } = await walk({
        paths: [DIR_TMP, resolve('missing')],
        pool,
        handlePath: waitPool,
        handleError: waitPool,
      })
      expect(total).toBe('0/1/1/0')
    })

    it('takes a slot of the pool for each read, by default of poolFs', async () => {
      await writeFiles({ 'a/file.txt': '' })
      await linkDir('a', 'link')
      for (const poolGiven of [null, new Pool(2)]) {
        const pool = poolGiven ?? poolFs
        const heldCounts: number[] = []
        for (const name of ['lstat', 'readdir', 'realpath'] as const) {
          const original = fs.promises[name] as (...args: unknown[]) => unknown
          vi.spyOn(fs.promises, name).mockImplementation(((
            ...args: unknown[]
          ) => {
            heldCounts.push(pool.heldCount)
            return original(...args)
          }) as never)
        }
        await walk({
          paths: [resolve('link')],
          pool: poolGiven,
          walkLinks: true,
        })
        vi.restoreAllMocks()
        // The stats of the link, its folder, and the file, two real paths, and the read of the folder
        expect(heldCounts).toEqual([1, 1, 1, 1, 1, 1])
        expect(pool.heldCount).toBe(0)
      }
    })

    it('runs as many calls of handlePath at the same time as the pool has slots', async () => {
      await writeFiles({ a: '', b: '', c: '', d: '', e: '' })
      let runningCount = 0
      let runningMax = 0
      await walk({
        pool: new Pool(2),
        handlePath: async () => {
          runningCount++
          runningMax = Math.max(runningMax, runningCount)
          await delay(5)
          runningCount--
          return true
        },
      })
      expect(runningMax).toBe(2)
    })

    it('waits in the queue of the pool with its priority', async () => {
      /** Tells which call gets a slot of the pool first, the walk or a call without a priority that asks after the walk */
      async function getFirst(priority: WalkPathOptions['priority']) {
        const pool = new Pool(1)
        const order: string[] = []
        vi.spyOn(fs.promises, 'lstat').mockImplementation(filePath => {
          order.push('walk')
          return lstat(filePath, { bigint: true })
        })
        const blocker = new ManualPromise()
        const promises: Promise<unknown>[] = [
          poolRunWait({ pool, count: 1, func: () => blocker.promise }),
          // The queue lets this call wait for the slot at once. So the calls after it stay in the queue together
          poolRunWait({ pool, count: 1, func: () => {} }),
          walk({ pool, priority }),
        ]
        await delay(5)
        promises.push(
          poolRunWait({ pool, count: 1, func: () => order.push('other') }),
        )
        await delay(5)
        blocker.resolve()
        await Promise.all(promises)
        return order[0]
      }
      await expect(getFirst(null)).resolves.toBe('walk')
      await expect(getFirst(priorityCreate(1))).resolves.toBe('other')
    })

    it('handles the files of the folders that it has read before it reads more folders', async () => {
      await writeFiles({ 'a/file.txt': '', 'b/file.txt': '', 'c/file.txt': '' })
      const spy = vi.spyOn(fs.promises, 'readdir')
      const foldersReadCounts: number[] = []
      await walk({
        pool: new Pool(1),
        handlePath: ({ stat }) => {
          if (stat.isFile) {
            foldersReadCounts.push(spy.mock.calls.length)
          }
          return true
        },
      })
      // Each number tells how many folders the walk had read when it handled a file. It handles the files of a and b
      // before it reads c. It reads b before it handles the file of a, because the pool chooses its next operation while
      // it still reads a, and only the reads of b and c wait at that moment
      expect(foldersReadCounts).toEqual([3, 3, 4])
    })

    it('reads the deepest of the found folders first', async () => {
      await writeFiles({
        'a/a1/file.txt': '',
        'b/file.txt': '',
        'c/file.txt': '',
      })
      const spy = vi.spyOn(fs.promises, 'readdir')
      await walk({ pool: new Pool(1) })
      expect(
        spy.mock.calls.map(([dirPath]) =>
          path.relative(DIR_TMP, dirPath as string).replace(/\\/gu, '/'),
        ),
      ).toEqual(['', 'a', 'b', 'a/a1', 'c'])
    })
  })

  describe('errors', () => {
    it('rejects for a given path that does not exist, unless handleError handles it', async () => {
      const paths = [resolve('missing')]
      for (const walkLinks of [false, true]) {
        await expect(walk({ paths, walkLinks })).rejects.toMatchObject({
          code: 'ENOENT',
        })
        for (const handleError of [() => false, () => {}, () => null]) {
          await expect(
            walk({ paths, walkLinks, handleError }),
          ).rejects.toMatchObject({ code: 'ENOENT' })
        }
        const { items, total } = await walk({
          paths,
          walkLinks,
          handleError: (err: NodeJS.ErrnoException) =>
            Promise.resolve(err.code === 'ENOENT'),
        })
        expect(items).toEqual([])
        expect(total).toBe('0/0/0/0')
      }
    })

    /** Lets a function of fs.promises fail with an error of this code for one path */
    function mockError(
      name: 'lstat' | 'readdir',
      subPath: string,
      code: string,
    ) {
      const error: NodeJS.ErrnoException = new Error(`[test] ${code}`)
      error.code = code
      const original = (name === 'lstat' ? lstat : readdir) as (
        ...args: unknown[]
      ) => unknown
      vi.spyOn(fs.promises, name).mockImplementation(((...args: unknown[]) =>
        args[0] === resolve(subPath)
          ? Promise.reject(error)
          : original(...args)) as never)
      return error
    }

    it('goes on without an item that has disappeared from its folder', async () => {
      await writeFiles({ 'a.txt': '1', 'b.txt': '12' })
      mockError('lstat', 'a.txt', 'ENOENT')
      expect((await walk()).total).toBe('2/1/1/0')
    })

    it('rejects for another error of a read, unless handleError handles it', async () => {
      await writeFiles({ 'a.txt': '1', 'b.txt': '12' })
      const error = mockError('lstat', 'a.txt', 'EACCES')
      await expect(walk()).rejects.toBe(error)
      const errors: unknown[] = []
      const { total } = await walk({ handleError: err => !!errors.push(err) })
      expect(errors).toEqual([error])
      expect(total).toBe('2/1/1/0')
    })

    it('a folder whose read fails with a handled error adds no size of its own', async () => {
      await writeFiles({ 'dir/file.txt': '1' })
      // A folder entry has the size 4096 on most file systems of Linux and 0 on NTFS
      vi.spyOn(fs.promises, 'lstat').mockImplementation(async filePath => {
        const stats = await lstat(filePath, { bigint: true })
        if (filePath === resolve('dir')) {
          stats.size = BigInt(4096)
        }
        return stats
      })
      for (const code of ['EACCES', 'ENOENT']) {
        const error = mockError('readdir', 'dir', code)
        const { total } = await walk({
          paths: [resolve('dir')],
          // The walk needs no answer for ENOENT, which tells that the folder has disappeared during the walk
          handleError: err => code === 'EACCES' && err === error,
        })
        expect(total).toBe('0/0/1/0')
      }
    })

    it('an error of handlePath rejects the walk, unless handleError handles it', async () => {
      await writeFiles({ 'a.txt': '1', 'b.txt': '12' })
      async function testError(error: Error | undefined) {
        function handlePath({ path: itemPath }: WalkPathHandlePathArg) {
          if (itemPath === resolve('a.txt')) {
            throw error
          }
          return true
        }
        await expect(walk({ handlePath })).rejects.toBe(error)
        const { total } = await walk({
          handlePath,
          handleError: err => err === error,
        })
        expect(total).toBe('2/1/1/0')
      }
      await testError(new Error('[test] error'))
      await testError(undefined)
    })

    it('an ENOENT of handlePath leaves the item out if the item has disappeared, and rejects the walk otherwise', async () => {
      await writeFiles({ 'file.txt': '' })
      await expect(
        walk({
          handlePath: async () => {
            await fs.promises.readFile(resolve('missing'))
            return true
          },
        }),
      ).rejects.toMatchObject({ code: 'ENOENT' })

      const { total } = await walk({
        handlePath: async ({ path: itemPath }) => {
          if (itemPath === resolve('file.txt')) {
            await fs.promises.unlink(resolve('file.txt'))
            await fs.promises.readFile(resolve('file.txt'))
          }
          return true
        },
      })
      expect(total).toBe('0/0/1/0')
    })

    it('an ENOENT of handlePath rejects the walk if a look at the item fails', async () => {
      await writeFiles({ 'file.txt': '' })
      let error: unknown
      const promise = walk({
        handlePath: async () => {
          mockError('lstat', 'file.txt', 'EACCES')
          error = await fs.promises
            .readFile(resolve('missing'))
            .catch((o: unknown) => o)
          throw error
        },
      })
      await expect(promise).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(promise).rejects.toBe(error)
    })
  })

  describe('abortSignal', () => {
    it('rejects at once with the reason, also if handlePath goes on, and asks handleError no more', async () => {
      await writeFiles({ 'file.txt': '' })
      const abortController = new AbortControllerFast()
      const reason = new Error('[test] abort')
      const started = new ManualPromise<IAbortSignalFast>()
      const stopped = new ManualPromise<boolean>()
      const handleError = vi.fn(() => true)
      const promise = walk({
        abortSignal: abortController.signal,
        handleError,
        handlePath: ({ abortSignal }) => {
          started.resolve(abortSignal)
          return stopped.promise
        },
      })
      const abortSignal = await started.promise
      expect(abortSignal.aborted).toBe(false)
      abortController.abort(reason)
      await expect(promise).rejects.toBe(reason)
      expect(abortSignal.reason).toBe(reason)
      stopped.reject(reason)
      await delay(5)
      expect(handleError).not.toHaveBeenCalled()
    })

    it('rejects for a signal that is aborted already, also without paths', async () => {
      const abortController = new AbortControllerFast()
      abortController.abort(new Error('[test] abort'))
      const { signal } = abortController
      for (const paths of [[], [DIR_TMP]]) {
        const items: unknown[] = []
        await expect(
          walkPaths({
            paths,
            abortSignal: signal,
            handlePath: arg => !!items.push(arg),
          }),
        ).rejects.toBe(signal.reason)
        expect(items).toEqual([])
      }
    })

    it('the signal of handlePath aborts when the walk has ended', async () => {
      await writeFiles({ 'a.txt': '', 'b.txt': '' })
      for (const error of [null, new Error('[test] error')]) {
        const signals: IAbortSignalFast[] = []
        const areAborted: boolean[] = []
        const promise = walk({
          handlePath: ({ abortSignal, stat }) => {
            signals.push(abortSignal)
            areAborted.push(abortSignal.aborted)
            if (error && stat.isDirectory) {
              throw error
            }
            return true
          },
        })
        await (error ? expect(promise).rejects.toBe(error) : promise)
        expect(areAborted).toEqual([false, false, false])
        expect(signals.map(o => o.aborted)).toEqual([true, true, true])
      }
    })
  })

  describe('log', () => {
    /** Walks DIR_TMP, and gives the lines of the log */
    async function getLines(options?: Partial<WalkPathOptions>) {
      const lines: string[] = []
      await walkPaths({
        paths: [DIR_TMP],
        ...options,
        log: {
          ...options?.log,
          handleLog: message => {
            lines.push(message)
          },
        },
      })
      return sort(lines)
    }

    it('has a line with the size and the path for each counted item', async () => {
      await writeFiles({
        'a/large.txt': '1'.repeat(1234567),
        'small.txt': '12',
      })
      await expect(getLines()).resolves.toEqual([
        `                  2: ${resolve('small.txt')}`,
        `          1 234 567: ${resolve('a')}`,
        `          1 234 567: ${resolve('a/large.txt')}`,
        `          1 234 569: ${resolve('.')}`,
      ])
      const linesWithoutA = await getLines({
        handlePath: ({ path: itemPath }) => itemPath !== resolve('a'),
      })
      expect(linesWithoutA).toEqual([
        `                  2: ${resolve('.')}`,
        `                  2: ${resolve('small.txt')}`,
        `          1 234 567: ${resolve('a/large.txt')}`,
      ])
    })

    it('leaves out the items by maxNestedLevel and minTotalContentSize', async () => {
      await writeFiles({ 'a/file.txt': '123', 'file.txt': '12' })
      const linesByLevel = await getLines({ log: { maxNestedLevel: 1 } })
      expect(linesByLevel.map(o => o.trim())).toEqual([
        `2: ${resolve('file.txt')}`,
        `3: ${resolve('a')}`,
        `5: ${resolve('.')}`,
      ])
      const linesBySize = await getLines({ log: { minTotalContentSize: 3 } })
      expect(linesBySize.map(o => o.trim())).toEqual([
        `3: ${resolve('a')}`,
        `3: ${resolve('a/file.txt')}`,
        `5: ${resolve('.')}`,
      ])
    })

    it('goes to console.log without handleLog', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      await walkPaths({ paths: [DIR_TMP], log: {} })
      await walkPaths({ paths: [DIR_TMP] })
      expect(log.mock.calls).toEqual([[`                  0: ${resolve('.')}`]])
    })

    it('a handleLog that rejects rejects the walk', async () => {
      await writeFiles({ 'file.txt': 'x' })
      const error = new Error('log error')
      await expect(
        walkPaths({
          paths: [DIR_TMP],
          log: { handleLog: () => Promise.reject(error) },
        }),
      ).rejects.toBe(error)
    })
  })
})
