import * as fs from 'fs'
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { type IPool, Pool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import {
  type Priority,
  priorityCreate,
} from 'src/common/async/priority/Priority'
import type { PromiseLikeOrValue } from 'src/common/types/common'
import { poolFs } from 'src/node/fs/poolFs'
import { walkPathHandleErrorDefault } from './helpers'
import type { WalkPathOptions } from './types'

// Of the steps that wait for their turn, the one with the smallest priority starts first. So the walk finishes the items
// that it has found before it reads the next folder, and only the items of a few folders are in memory at the same time
const PRIORITY_HANDLE = priorityCreate(-1)
const PRIORITY_STAT = priorityCreate(0)
const PRIORITY_READ_DIR = priorityCreate(1)

/** Runs the steps of one walk. A step is a read of the file system or a call of handlePath */
export class WalkSteps {
  readonly #options: WalkPathOptions
  readonly #abortSignal: IAbortSignalFast
  // The pool of the options. Each read holds a slot of it
  readonly #pool: IPool
  // Each step holds a slot of it, so it limits how many calls of handlePath run at the same time. It is not the pool of
  // the options, because handlePath can wait for a slot of that pool itself. If such calls held all slots there, they
  // would wait for each other forever
  readonly #poolSteps: IPool

  constructor(options: WalkPathOptions, abortSignal: IAbortSignalFast) {
    this.#options = options
    this.#abortSignal = abortSignal
    this.#pool = options.pool ?? poolFs
    this.#poolSteps = new Pool(this.#pool.heldCountMax)
  }

  /**
   * Runs func, which reads the stat of an item. It gives null if func fails and the walk goes on without the item. For a
   * given path, an ENOENT error is a mistake of the caller. Any other item can disappear during the walk
   */
  readStat<Result>(
    func: () => Promise<Result>,
    isGivenPath?: null | boolean,
  ): Promise<Result | null> {
    return this.#read(PRIORITY_STAT, func, isGivenPath)
  }

  /** Reads the entries of a folder. It gives null if the read fails and the walk goes on without them */
  readDir(dirPath: string, level: number): Promise<fs.Dirent[] | null> {
    // The deepest folder goes first. So the walk ends the folders that it has begun before it begins others, and fewer
    // items wait in memory
    const priority = priorityCreate(-level, PRIORITY_READ_DIR)
    return this.#read(priority, () =>
      fs.promises.readdir(dirPath, { withFileTypes: true }),
    )
  }

  /**
   * Runs func, which calls handlePath for the item, and gives its result. It gives false if func fails and the walk goes
   * on without the item
   */
  handle(
    itemPath: string,
    func: () => PromiseLikeOrValue<boolean>,
  ): Promise<boolean> {
    return this.#run(PRIORITY_HANDLE, async () => {
      try {
        return await func()
      } catch (error) {
        // While the item exists, an ENOENT error tells about another file that handlePath has not found
        if (
          (await this.#isHandled(error)) ||
          (walkPathHandleErrorDefault(error) &&
            (await this.#isMissing(itemPath)))
        ) {
          return false
        }
        throw error
      }
    })
  }

  #run<Result>(
    priority: Priority,
    func: () => PromiseLikeOrValue<Result>,
  ): Promise<Result> {
    return poolRunWait({
      pool: this.#poolSteps,
      count: 1,
      priority,
      func,
      abortSignal: this.#abortSignal,
    })
  }

  #read<Result>(
    priority: Priority,
    func: () => Promise<Result>,
    isGivenPath?: null | boolean,
  ): Promise<Result | null> {
    return this.#run(priority, async () => {
      try {
        return await this.#runWithPool(func)
      } catch (error) {
        if (
          (await this.#isHandled(error)) ||
          (!isGivenPath && walkPathHandleErrorDefault(error))
        ) {
          return null
        }
        throw error
      }
    })
  }

  #runWithPool<Result>(func: () => Promise<Result>): Promise<Result> {
    return poolRunWait({
      pool: this.#pool,
      count: 1,
      priority: this.#options.priority,
      func,
      abortSignal: this.#abortSignal,
    })
  }

  /** Tells whether the option handleError has handled the error */
  async #isHandled(error: unknown): Promise<boolean> {
    // After an abort, the work in progress fails only because of this abort
    return (
      !this.#abortSignal.aborted && !!(await this.#options.handleError?.(error))
    )
  }

  async #isMissing(itemPath: string): Promise<boolean> {
    try {
      await this.#runWithPool(() => fs.promises.lstat(itemPath))
      return false
    } catch (error) {
      return walkPathHandleErrorDefault(error)
    }
  }
}
