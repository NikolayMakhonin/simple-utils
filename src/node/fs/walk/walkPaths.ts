import * as fs from 'fs'
import * as path from 'path'
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { combineAbortSignals } from 'src/common/async/abort/combineAbortSignals'
import { promiseToAbortable } from 'src/common/async/abort/promiseToAbortable'
import { useAbortController } from 'src/common/async/abort/useAbortController'
import { fsStats, type FsStats } from 'src/node/fs/fsStats'
import type { MatchPath } from 'src/node/fs/glob/types'
import { pathResolve } from './helpers'
import { logWalkItem } from './logWalkItem'
import type { WalkPathOptions, WalkPathStat } from './types'
import { WalkSteps } from './WalkSteps'

/** What the functions of one walk share */
type Walk = {
  options: WalkPathOptions
  /** The option matchPath. Without this option, it includes every item */
  matchPath: MatchPath
  /** Aborts together with the signal of the options, and when the walk ends */
  abortSignal: IAbortSignalFast
  steps: WalkSteps
  /**
   * The realPath of each item that the walk has taken, so that it takes none of them twice. It is null for a single
   * given path without walkLinks, because then only one way leads to each item
   */
  walkedPaths: Set<string> | null
}

/** A file, folder, or link that the walk has found */
type Item = {
  /** The path that matchPath and handlePath get. With walkLinks, it can lead through links */
  path: string
  /** The path that the walk reads. With walkLinks, it leads through no link, so all ways to the item give the same one */
  realPath: string
  level: number
  /**
   * False if matchPath gave null, so that the item counts only together with an item inside it. When the walk follows a
   * link to a folder, matchPath is asked again, and countLinkTarget puts the new answer here
   */
  isMatched: boolean
}

function createStat(): WalkPathStat {
  return {
    totalSize: 0,
    countFiles: 0,
    countDirs: 0,
    countLinks: 0,
    maxFileDateModified: 0,
  }
}

function addStat(totalStat: WalkPathStat, itemStat: WalkPathStat): void {
  totalStat.totalSize += itemStat.totalSize
  totalStat.countFiles += itemStat.countFiles
  totalStat.countDirs += itemStat.countDirs
  totalStat.countLinks += itemStat.countLinks
  totalStat.maxFileDateModified = Math.max(
    totalStat.maxFileDateModified,
    itemStat.maxFileDateModified,
  )
}

/**
 * Walks the given files and folders with everything inside them. It calls handlePath for each file, folder, and link,
 * and gives their totals
 */
export function walkPaths(options: WalkPathOptions): Promise<WalkPathStat> {
  const promise = useAbortController(async _abortSignal => {
    const abortSignal = combineAbortSignals(options.abortSignal, _abortSignal)
    const walk: Walk = {
      options,
      matchPath: options.matchPath ?? (() => true),
      abortSignal,
      steps: new WalkSteps(options, abortSignal),
      walkedPaths:
        options.walkLinks || options.paths.length > 1 ? new Set() : null,
    }
    const totalStat = createStat()
    await Promise.all(options.paths.map(o => walkGivenPath(walk, o, totalStat)))
    return totalStat
  })
  // After an abort, the promise above can still wait for the calls of handlePath that run at this moment
  return promiseToAbortable(options.abortSignal, promise)
}

/** Walks one of the given paths, and adds its totals to totalStat */
async function walkGivenPath(
  walk: Walk,
  givenPath: string,
  totalStat: WalkPathStat,
): Promise<void> {
  const itemPath = pathResolve(givenPath)
  const found = await walk.steps.readStat(async () => {
    // The last name of the path is not resolved, because the given path can be a link, which is an item itself
    const realPath = walk.options.walkLinks
      ? path.join(
          await fs.promises.realpath(path.dirname(itemPath)),
          path.basename(itemPath),
        )
      : itemPath
    return { realPath, stat: await fsStats(realPath) }
  }, true)
  if (!found) {
    return
  }
  const { realPath, stat } = found
  const { isDirectory, isSymbolicLink } = stat
  const matchResult = matchItem(walk, itemPath, isDirectory, isSymbolicLink)
  if (matchResult !== false) {
    await walkItem(
      walk,
      { path: itemPath, realPath, level: 0, isMatched: !!matchResult },
      stat,
      totalStat,
    )
  }
}

/**
 * Asks matchPath for the item. For a link that the walk can follow, it gives null in place of false if matchPath does
 * not exclude the link as a folder. So the walk follows it, and countLinkTarget asks again if it leads to a folder
 */
function matchItem(
  { options, matchPath }: Walk,
  itemPath: string,
  isDirectory: boolean,
  isSymbolicLink: boolean,
): boolean | null {
  const matchResult = matchPath(itemPath, isDirectory)
  const isFollowedAsFolder =
    matchResult === false &&
    isSymbolicLink &&
    options.walkLinks &&
    matchPath(itemPath, true) !== false
  return isFollowedAsFolder ? null : matchResult
}

/** Walks the item with everything inside it, calls handlePath for it, and adds its totals to totalStat if it counts */
async function walkItem(
  walk: Walk,
  item: Item,
  stat: FsStats,
  totalStat: WalkPathStat,
): Promise<void> {
  const itemStat = await countItem(walk, item, stat)
  if (!itemStat) {
    return
  }
  const { options, steps, abortSignal } = walk
  const { handlePath, log } = options
  const { path: itemPath, realPath, level } = item
  const isCounted =
    !handlePath ||
    (await steps.handle(realPath, () =>
      handlePath({
        level,
        path: itemPath,
        stat,
        itemStat,
        totalStat,
        abortSignal,
      }),
    ))
  if (isCounted) {
    addStat(totalStat, itemStat)
    if (log) {
      await logWalkItem(log, itemPath, level, itemStat.totalSize)
    }
  }
}

/**
 * Walks everything inside the item, and gives the totals of both together. It gives null if the walk does not include
 * the item, or has taken it already
 */
async function countItem(
  walk: Walk,
  item: Item,
  stat: FsStats,
): Promise<WalkPathStat | null> {
  const isFollowedLink = stat.isSymbolicLink && !!walk.options.walkLinks
  const isContainer = stat.isDirectory || isFollowedLink
  if ((!item.isMatched && !isContainer) || !takeItem(walk, item)) {
    return null
  }

  const itemStat = stat.isDirectory
    ? await countDirItems(walk, item)
    : isFollowedLink
      ? await countLinkTarget(walk, item)
      : {
          ...createStat(),
          totalSize: stat.size,
          maxFileDateModified: stat.mtimeMs,
        }
  const { countFiles, countDirs, countLinks } = itemStat
  // While the walk followed a link, isMatched can have changed
  if (!item.isMatched && countFiles + countDirs + countLinks === 0) {
    return null
  }
  itemStat[getCountName(stat)]++
  return itemStat
}

/** Tells whether the walk comes to the item for the first time, and remembers the item */
function takeItem({ walkedPaths }: Walk, { realPath }: Item): boolean {
  if (walkedPaths?.has(realPath)) {
    return false
  }
  walkedPaths?.add(realPath)
  return true
}

function getCountName({ isDirectory, isSymbolicLink }: FsStats) {
  return isDirectory
    ? 'countDirs'
    : isSymbolicLink
      ? 'countLinks'
      : 'countFiles'
}

/** Walks the items inside the folder, and gives their totals */
async function countDirItems(walk: Walk, dir: Item): Promise<WalkPathStat> {
  const totalStat = createStat()
  const entries = await walk.steps.readDir(dir.realPath, dir.level)
  if (!entries) {
    return totalStat
  }

  // The names are only appended, because path.join normalizes the whole path for each entry. With path.join, the walk took
  // twice as much time in Node.js 22, not counting the time of its reads
  const pathPrefix = addSeparator(dir.path)
  const realPathPrefix = addSeparator(dir.realPath)
  const promises: Promise<void>[] = []
  for (let i = 0, len = entries.length; i < len; i++) {
    const entry = entries[i]
    const itemPath = pathPrefix + entry.name
    const isLink = entry.isSymbolicLink()
    const matchResult = matchItem(walk, itemPath, entry.isDirectory(), isLink)
    // A file that matchPath does not include has nothing inside it, so the walk need not read its stat
    if (matchResult || (matchResult == null && !entry.isFile())) {
      const item: Item = {
        path: itemPath,
        realPath: realPathPrefix + entry.name,
        level: dir.level + 1,
        isMatched: !!matchResult,
      }
      promises.push(walkEntry(walk, item, totalStat))
    }
  }
  await Promise.all(promises)
  return totalStat
}

/** Walks an item inside a folder, and adds its totals to totalStat */
async function walkEntry(
  walk: Walk,
  item: Item,
  totalStat: WalkPathStat,
): Promise<void> {
  const stat = await walk.steps.readStat(() => fsStats(item.realPath))
  if (stat) {
    await walkItem(walk, item, stat, totalStat)
  }
}

function addSeparator(dirPath: string): string {
  // Only a root folder, such as / or C:\, ends with a separator
  return dirPath.endsWith(path.sep) ? dirPath : dirPath + path.sep
}

/**
 * Walks the file or folder to which the link leads, and gives its totals. The totals are zeros if it does not exist, if
 * the walk has taken it already, or if it is a folder that matchPath excludes
 */
async function countLinkTarget(walk: Walk, link: Item): Promise<WalkPathStat> {
  const found = await walk.steps.readStat(async () => {
    // It follows a chain of links, and finds the target of a relative link from the real folder of this link
    const realPath = await fs.promises.realpath(link.realPath)
    return { realPath, stat: await fsStats(realPath) }
  })
  if (found?.stat.isDirectory) {
    // The first answer of matchPath was for an item that is no folder. With false, the link does not count at all,
    // because it is not matched and its totals are zeros
    const matchResult = walk.matchPath(link.path, true)
    link.isMatched = !!matchResult
    if (matchResult === false) {
      return createStat()
    }
  }
  const itemStat =
    found &&
    (await countItem(walk, { ...link, realPath: found.realPath }, found.stat))
  return itemStat ?? createStat()
}
