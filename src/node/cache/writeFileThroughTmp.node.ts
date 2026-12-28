import * as fs from 'fs'
import * as path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { delay } from 'src/common/async/wait/delay'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { writeFileThroughTmp } from './writeFileThroughTmp'

const DIR_TMP = `-tmp/-test/writeFileThroughTmp/${process.pid}`
const FILE_PATH = `${DIR_TMP}/dir/file`
const TMP_PATH = `${DIR_TMP}/tmp/file.tmp`

async function write(bytes: number[]): Promise<void> {
  await writeFileThroughTmp(FILE_PATH, TMP_PATH, new Uint8Array(bytes))
}

/** Checks the content of the file, and that the temporary file is gone */
async function testContent(bytes: number[]): Promise<void> {
  expect([...(await fs.promises.readFile(FILE_PATH))]).toEqual(bytes)
  expect(await fs.promises.readdir(path.dirname(TMP_PATH))).toEqual([])
}

function createError(code: string): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new Error(`the error ${code}`)
  error.code = code
  return error
}

function setPlatform(platform: NodeJS.Platform): void {
  vi.stubGlobal(
    'process',
    Object.create(process, { platform: { value: platform } }),
  )
}

describe('writeFileThroughTmp', () => {
  afterEach(async () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    await fs.promises.rm(DIR_TMP, { recursive: true, force: true })
  })

  it('creates the missing folders and the file, and later replaces the file', async () => {
    await write([1])
    await testContent([1])
    await write([2, 3])
    await testContent([2, 3])
  })

  it('waits until another program has closed the file', async () => {
    await write([1])
    const handle = await fs.promises.open(FILE_PATH, 'r')
    const promise = write([2])
    await delay(100)
    await handle.close()
    await promise
    await testContent([2])
  })

  it.each(['EPERM', 'EBUSY'])(
    'in Windows, repeats a rename after %s',
    async code => {
      setPlatform('win32')
      vi.spyOn(fs.promises, 'rename')
        .mockRejectedValueOnce(createError(code))
        .mockRejectedValueOnce(createError(code))
      const consoleError = vi.spyOn(console, 'error')
      const consoleLog = vi.spyOn(console, 'log')
      await write([1])
      await testContent([1])
      expect(consoleError).not.toHaveBeenCalled()
      expect(consoleLog).not.toHaveBeenCalled()
    },
  )

  it('outside of Windows, does not repeat a rename', async () => {
    setPlatform('linux')
    const error = createError('EPERM')
    vi.spyOn(fs.promises, 'rename').mockRejectedValueOnce(error)
    await expect(write([1])).rejects.toBe(error)
  })

  it('in Windows, gives up after 10 seconds and deletes the temporary file', async () => {
    setPlatform('win32')
    const error = createError('EPERM')
    vi.spyOn(fs.promises, 'writeFile').mockResolvedValue()
    const rename = vi.spyOn(fs.promises, 'rename').mockImplementation(() => {
      // The first attempt takes 5 ms, so that no later one comes exactly at the end of the 10 seconds
      if (rename.mock.calls.length === 1) {
        vi.advanceTimersByTime(5)
      }
      return Promise.reject(error)
    })
    const rm = vi.spyOn(fs.promises, 'rm').mockResolvedValue()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const onError = vi.fn()
    void write([1]).catch(onError)
    await vi.advanceTimersByTimeAsync(9900)
    expect(onError).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(onError.mock.calls).toEqual([[error]])
    expect(rm.mock.calls).toEqual([[TMP_PATH, { force: true }]])
  })

  it('outside of Windows, the new file gets the mode of the file that it replaces', async () => {
    setPlatform('linux')
    await write([1])
    await fs.promises.chmod(FILE_PATH, 0o620)
    const { mode } = await fs.promises.stat(FILE_PATH)
    const writeFile = vi.spyOn(fs.promises, 'writeFile')
    const chmod = vi.spyOn(fs.promises, 'chmod')
    await write([2])
    expect((await fs.promises.stat(FILE_PATH)).mode).toBe(mode)
    // The test can also run in Windows, where all files that can be written have the same mode. So it checks the calls too
    expect(writeFile.mock.calls).toEqual([
      [TMP_PATH, new Uint8Array([2]), { mode }],
    ])
    expect(chmod.mock.calls).toEqual([[TMP_PATH, mode]])
  })

  it('a write that fails after it created the temporary file deletes that file', async () => {
    await write([1])
    const error = createError('ENOSPC')
    const { writeFile } = fs.promises
    vi.spyOn(fs.promises, 'writeFile').mockImplementation(async file => {
      await writeFile(file, 'part')
      throw error
    })
    await expect(write([2, 3])).rejects.toBe(error)
    await testContent([1])
  })

  it('a temporary file that cannot be deleted is reported by console.warn', async () => {
    const error = createError('EXDEV')
    const errorRm = createError('EPERM')
    vi.spyOn(fs.promises, 'rename').mockRejectedValue(error)
    vi.spyOn(fs.promises, 'rm').mockRejectedValue(errorRm)
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    await expect(write([1])).rejects.toBe(error)
    expect(consoleWarn.mock.calls).toEqual([
      [
        `[writeFileThroughTmp] the temporary file (${TMP_PATH}) could not be deleted`,
        errorRm,
      ],
    ])
  })

  it('a write that fails before it created the temporary file logs nothing', async () => {
    const error = createError('EACCES')
    vi.spyOn(fs.promises, 'writeFile').mockRejectedValue(error)
    const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
    await expect(write([1])).rejects.toBe(error)
    expect(consoleWarn).not.toHaveBeenCalled()
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./writeFileThroughTmp.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(1166)
  })
})
