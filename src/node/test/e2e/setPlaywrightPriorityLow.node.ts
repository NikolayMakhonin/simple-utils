import { afterEach, describe, expect, it, vi } from 'vitest'
import { exec, ExecError } from 'src/node/process/exec'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { setPlaywrightPriorityLow } from './setPlaywrightPriorityLow'

// With spy, a test can replace a call of exec, while ExecError stays the class that setPlaywrightPriorityLow looks for
vi.mock('src/node/process/exec', { spy: true })

describe('setPlaywrightPriorityLow', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.mocked(exec).mockReset()
  })

  it('prints no warning when a process of a browser ends while the command runs', async () => {
    const stderr =
      'Invoke-CimMethod : Not found \n' +
      '    + FullyQualifiedErrorId : HRESULT 0x80041002,Microsoft.Management.Infrastructure.CimCmdlets.InvokeCimMethodCommand\n'
    const error = new ExecError('powershell', 1, null, '', stderr)
    expect(await getWarnings(error)).toEqual([])
  })

  it('prints a warning with the error of a command that failed for another reason', async () => {
    const error = new ExecError('powershell', 1, null, '', 'stderr text')
    expect(await getWarnings(error)).toEqual([[expect.any(String), error]])
  })

  it('prints a warning with the error of a command that did not start', async () => {
    const error = new Error('spawn EMFILE')
    expect(await getWarnings(error)).toEqual([[expect.any(String), error]])
  })

  it('runs no command in Linux', async () => {
    setPlatform('linux')
    await setPlaywrightPriorityLow()
    expect(exec).not.toHaveBeenCalled()
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./setPlaywrightPriorityLow.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(508)
  })

  async function getWarnings(error: Error) {
    setPlatform('win32')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(exec).mockRejectedValueOnce(error)
    await setPlaywrightPriorityLow()
    return warn.mock.calls
  }

  function setPlatform(platform: NodeJS.Platform) {
    vi.stubGlobal(
      'process',
      Object.create(process, { platform: { value: platform } }),
    )
  }
})
