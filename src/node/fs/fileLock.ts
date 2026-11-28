import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { LockerWithId } from 'src/common/async/Locker'
import { poolFs } from './pools'
import { pathNormalize } from './pathNormalize'
import * as path from 'path'
import type { PromiseLikeOrValue } from 'src/common/types/common'

const fileLocker = new LockerWithId<string>()

export type FileLockOptions<Result> = {
  filePath: string
  func: () => PromiseLikeOrValue<Result>
}

/**
 * Runs func after every earlier call of fileLock for the same path
 * in this process has finished, and holds one slot of poolFs while func runs.
 * Paths are compared after path.resolve.
 * So a relative and an absolute path of one file share the lock.
 * Paths that differ in letter case do not, also where the file system ignores case.
 * Other processes, and code that does not call fileLock, are not locked out
 */
export function fileLock<Result>(
  options: FileLockOptions<Result>,
): Promise<Result> {
  const { filePath, func } = options

  return fileLocker.lock(
    pathNormalize(path.resolve(filePath)),
    () =>
      poolRunWait({
        pool: poolFs,
        count: 1,
        func,
      }) as any,
  ) as Promise<Result>
}
