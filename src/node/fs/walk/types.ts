import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { IPool } from 'src/common/async/pool/Pool'
import type { Priority } from 'src/common/async/priority/Priority'
import type { PromiseLikeOrValue } from 'src/common/types/common'
import type { FsStats } from 'src/node/fs/fsStats'
import type { MatchPath } from 'src/node/fs/glob/types'

export type WalkPathOptions = {
  /**
   * The files and folders to walk. They are paths, not globs, and a relative path starts from the current folder. If one
   * of them does not exist, walkPaths rejects with an ENOENT error, unless handleError handles this error.
   * If one of the paths lies inside another one, the walk still takes each item only once
   */
  paths: string[]
  /**
   * Walks also the files and folders to which symbolic links lead. The items inside such a folder get paths through the
   * link, such as `link/file.txt`. A link and its target are one item: handlePath gets the path and the stat of the link,
   * and itemStat holds the totals of the target, with the link in countLinks.
   * If several ways lead to a file or folder, for example two links, the walk takes only the way that it finds first, and
   * matchPath and handlePath get only the paths on this way. If you need the paths on another way, let matchPath give
   * false for the first way, or let the walk begin on the other way, by the option paths.
   * A link whose target is already taken, or does not exist, only adds 1 to countLinks.
   * Without walkLinks, a link is an item with nothing inside it
   */
  walkLinks?: null | boolean
  /** When it aborts, the promise rejects at once with the reason of the abort */
  abortSignal?: null | IAbortSignalFast
  /**
   * Each operation of the walk on the file system holds a slot of this pool, which is poolFs by default. One walk runs at
   * most as many calls of handlePath at the same time as the pool has slots. But these calls hold no slot of it, so
   * handlePath can wait for a slot of the same pool itself
   */
  pool?: null | IPool
  /** The priority with which the operations of the walk on the file system wait for a slot of the pool */
  priority?: null | Priority
  log?: null | WalkPathLogOptions
  handlePath?: null | WalkPathHandlePath
  handleError?: null | WalkPathHandleError
  /**
   * Decides which items the walk includes. It gets the absolute path of the item, and whether the item is a folder. A
   * link is no folder here. But if the walk follows the link and finds a folder, the answer for the path of the link as
   * a folder counts. So the walk can ask several times for a link, as a folder and as no folder. It does not follow the
   * link if both answers are false.
   * With true, the walk includes the item. With false, it skips the item with everything inside it. With null, it
   * includes a folder, or a link that it follows, only if something inside this folder or link counts in the totals, and
   * it skips any other item.
   * The result for a folder says nothing about the items inside it. The walk asks for each of them, unless the result is
   * false. Without matchPath, it includes every item
   */
  matchPath?: null | MatchPath
}

/**
 * Gets each file, folder, and link that the walk includes. A file with several hard links comes once for each of its
 * paths. A folder comes after the items inside it, so itemStat holds their totals. Apart from this, the order is not
 * fixed, and several calls run at the same time.
 * @returns true to count the item in the totals of the walk. With false, neither the item nor anything inside it counts.
 * To skip the items inside a folder completely, use matchPath, because handlePath gets these items before the folder
 */
export type WalkPathHandlePath = (
  arg: WalkPathHandlePathArg,
) => PromiseLikeOrValue<boolean>

export type WalkPathHandlePathArg = {
  /** 0 for the given paths, 1 for the items inside a given folder, and so on */
  level: number
  /** The absolute path */
  path: string
  /** For a link, it describes the link itself, not its target */
  stat: FsStats
  /** The totals of the item together with everything inside it that counts */
  itemStat: WalkPathStat
  /**
   * The totals of the items of the same folder that the walk has counted so far. For a given path, they are the totals
   * of the given paths. The object changes with each further item that counts
   */
  totalStat: WalkPathStat
  /** It aborts when the walk is aborted, and when the walk has ended, also with an error */
  abortSignal: IAbortSignalFast
}

/** The totals of files, folders, and links */
export type WalkPathStat = {
  /** The size of the files in bytes. A folder has no size of its own. A link has one only if the walk does not follow it */
  totalSize: number
  /** Everything that is neither a folder nor a link counts as a file, for example a socket */
  countFiles: number
  countDirs: number
  countLinks: number
  /**
   * The latest mtimeMs of the files, and of the links that the walk does not follow, or 0 if there are none. The date of
   * a folder does not count
   */
  maxFileDateModified: number
}

/**
 * Gets each error of an operation of the walk on the file system, and each error that handlePath throws.
 * @returns true if the walk should go on without the item. If the walk could not read which items a folder holds, it goes
 * on as if the folder were empty. Without true, walkPaths rejects with the error.
 * There are two exceptions, both with an ENOENT error: an item has disappeared during the walk, or the target of a link
 * does not exist. The walk then goes on, whatever the function returns
 */
export type WalkPathHandleError = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- An error can be any value, and handlers read its `code` without a cast
  err: any,
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- Without void, a function that returns nothing, such as console.error, would not fit
) => PromiseLikeOrValue<boolean | null | undefined | void>

/** The log has a line with the total size and the path for each item that counts in the totals of the walk */
export type WalkPathLogOptions = {
  /** Leaves out the items with a greater level than this */
  maxNestedLevel?: null | number
  /** Leaves out the items with a smaller totalSize than this */
  minTotalContentSize?: null | number
  /** Gets each line. Without it, the lines go to console.log */
  handleLog?: null | WalkPathLogFunc
}

export type WalkPathLogFunc = (message: string) => PromiseLikeOrValue<void>
