import { Pool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { type ILockerWithId, LockerWithId } from 'src/common/async/Locker'
import type { PromiseLikeOrValue } from 'src/common/types/common'
import * as path from 'path'
import { poolFs } from './poolFs'

const fileLocker: ILockerWithId<string> = new LockerWithId<string>()

// Limits how many functions run at the same time, because each of them can keep files open. It is not poolFs, because a
// function can wait for a slot of poolFs itself, for example in readDirRecursive. If such functions held all slots of
// poolFs, they would wait for each other forever
const poolFileLock = new Pool(poolFs.heldCountMax)

export type FileLockOptions<Result> = {
  filePath: string
  func: () => PromiseLikeOrValue<Result>
}

/**
 * Runs `func` while no `func` of another call for the same file runs. The calls for one file run one after another, in
 * the order in which they were made. Calls for other files run at the same time, up to a limit.
 * `func` must not wait for another call of fileLock, because the two can then wait for each other forever.
 * The files are compared by their paths after path.resolve. So a relative and an absolute path of one file share the
 * lock. Paths that differ in letter case do not, also where the file system ignores case.
 * Other processes, and code that does not call fileLock, are not locked out
 */
export function fileLock<Result>({
  filePath,
  func,
}: FileLockOptions<Result>): Promise<Result> {
  return fileLocker.lock(path.resolve(filePath), () =>
    poolRunWait({ pool: poolFileLock, count: 1, func }),
  )
}
