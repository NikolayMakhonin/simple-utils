import * as fs from 'fs'
import * as path from 'path'
import type { IPool } from 'src/common/async/pool/Pool'
import { poolRunWait } from 'src/common/async/pool/poolRunWait'
import { withRetry } from 'src/common/async/retry/withRetry'
import { poolFs } from 'src/node/fs/poolFs'
import { ignoreMissing } from './helpers'

/**
 * Like fs.promises.writeFile, but it writes the data into the file tmpPath first, and then puts this file in the place of
 * filePath in one step. So another program that reads the file gets the old data or the new data, never a part of it, also
 * if the process ends in the middle. After a loss of power, the file can still be damaged, because the function does not
 * wait until the disk has the data.
 * It creates the folders of both files if they are missing. Both files must be on the same device, and no other call may
 * use the same tmpPath at the same time. The new file gets the mode of the one that it replaces. If filePath is a link, the
 * function replaces the link and not its target.
 * Windows does not replace a file that a program has open, so the function waits up to 10 seconds until the program closes
 * it. The function holds one slot of the pool, which is poolFs by default
 */
export async function writeFileThroughTmp(
  filePath: string,
  tmpPath: string,
  data: Uint8Array,
  pool?: null | IPool,
): Promise<void> {
  await poolRunWait({
    pool: pool ?? poolFs,
    count: 1,
    func: async () => {
      const mode = await getMode(filePath)
      try {
        await createFile(tmpPath, data, mode)
        await withFolder(filePath, () => replaceFile(filePath, tmpPath))
      } catch (error) {
        await deleteTmpFile(tmpPath)
        throw error
      }
    },
  })
}

/** Gives undefined if the file does not exist, and always in Windows */
async function getMode(filePath: string): Promise<undefined | number> {
  // In Windows, a mode tells only whether a file is read-only, and a read-only file cannot be replaced anyway. With a look
  // at the mode, a write took 22 to 36% longer there
  if (process.platform === 'win32') {
    return undefined
  }
  const stat = await fs.promises.stat(filePath).catch(ignoreMissing)
  return stat?.mode
}

async function createFile(
  filePath: string,
  data: Uint8Array,
  mode: undefined | number,
): Promise<void> {
  // The mode comes with the creation, so that nobody can read the data in the meantime who could not read the old file
  await withFolder(filePath, () =>
    fs.promises.writeFile(filePath, data, { mode }),
  )
  if (mode != null) {
    // The umask of the process can have removed some rights from the mode of the new file
    await fs.promises.chmod(filePath, mode)
  }
}

/** Calls func, which creates a file. If the folder of the file is missing, creates the folder and calls func again */
async function withFolder(
  filePath: string,
  func: () => Promise<void>,
): Promise<void> {
  try {
    await func()
  } catch (error) {
    ignoreMissing(error)
    // Mostly, the folder is there. With a creation of both folders before each write, a write took 36 to 46% longer
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true })
    await func()
  }
}

/** Puts the file newPath in the place of the file filePath */
function replaceFile(filePath: string, newPath: string): Promise<void> {
  function rename(): Promise<void> {
    return fs.promises.rename(newPath, filePath)
  }

  // Other systems replace an open file at once
  return process.platform === 'win32' ? repeatWhileOpen(rename) : rename()
}

/** Calls func, and again as long as Windows refuses its work because a program has the file open, up to 10 seconds */
function repeatWhileOpen(func: () => Promise<void>): Promise<void> {
  const timeEnd = performance.now() + WAIT_TIME_MAX
  return withRetry({
    func,
    repeatStrategy: () => ({
      delay: ({ lastError }) =>
        isOpenError(lastError) && performance.now() < timeEnd
          ? WAIT_DELAY
          : null,
    }),
    // The caller gets the last error, so the console needs none of them
    logFuncError: () => false,
  })
}

/**
 * Windows gives EPERM if a program has the replaced file open, and EBUSY if a program has the new file open and shares it
 * with nobody
 */
function isOpenError(error: unknown): boolean {
  const code = (error as undefined | NodeJS.ErrnoException)?.code
  return code === 'EPERM' || code === 'EBUSY'
}

async function deleteTmpFile(tmpPath: string): Promise<void> {
  try {
    await fs.promises.rm(tmpPath, { force: true })
  } catch (error) {
    // The caller gets the error that has stopped the write
    console.warn(
      `[writeFileThroughTmp] the temporary file (${tmpPath}) could not be deleted`,
      error,
    )
  }
}

// Both in milliseconds. While two readers read a file again and again without a pause, 400 writes of it waited 47 on
// average and 404 at most. On a computer under a very high load, a wait of 5200 was seen
const WAIT_TIME_MAX = 10_000
const WAIT_DELAY = 10
