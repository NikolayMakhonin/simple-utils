import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { delay } from 'src/common/async/wait/delay'
import { LogLevel } from 'src/common/debug'
import {
  DateSyncRangeWidthError,
  dateSyncStart,
  type DateSyncStartOptions,
  type DateSyncStored,
} from './dateSyncStart'
import { DATE_JUMP_MINIMUM, ClockDateReal } from './clock-date'

describe('dateSyncStart', () => {
  // Real time, which exclusively the server reports
  let date = 0
  // How far the device clock is ahead of real time
  let dateOffset = 0
  // The elapsed time of the device, which stands still while the device sleeps
  let performanceNow = 0
  // How long each request takes
  let requestTime = 0
  let isOffline = false
  let fetchCount = 0

  beforeEach(() => {
    date = 1_700_000_000_000
    dateOffset = 0
    performanceNow = 1000
    requestTime = 0
    isOffline = false
    fetchCount = 0
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    })
    vi.spyOn(Date, 'now').mockImplementation(() => date + dateOffset)
    vi.spyOn(performance, 'now').mockImplementation(() => performanceNow)
    // The server stamps its Date header with whole seconds of real time
    vi.stubGlobal('fetch', () => {
      fetchCount++
      if (isOffline) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      const headers = { date: new Date(date).toUTCString() }
      date += requestTime
      performanceNow += requestTime
      return Promise.resolve(new Response(null, { headers }))
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  // Real time passes while the device is awake
  async function wait(time: number) {
    date += time
    performanceNow += time
    await vi.advanceTimersByTimeAsync(time)
  }

  // Real time passes as in wait(), but the timers run without a yield to promises after each of them.
  // So a measurement that starts in this time ends only during the next wait().
  // An hour of the once-a-second check would take thousands of yields
  function waitSynchronously(time: number) {
    date += time
    performanceNow += time
    vi.advanceTimersByTime(time)
  }

  // Starts the sync of a new ClockDateReal and collects what it gives to save, to onMeasure, and to logFuncError
  function start(options?: Partial<DateSyncStartOptions>) {
    const clockDateReal = new ClockDateReal()
    const savedList: DateSyncStored[] = []
    const measureErrorList: unknown[] = []
    const loggedErrors: unknown[] = []
    const stop = dateSyncStart({
      rangeWidthMaximum: 2500,
      save: o => {
        savedList.push(o)
      },
      onMeasure: error => {
        measureErrorList.push(error)
      },
      logFuncError: error => {
        loggedErrors.push(error)
        return false
      },
      clockDateReal,
      ...options,
    })
    return { clockDateReal, savedList, measureErrorList, loggedErrors, stop }
  }

  it('base', async () => {
    // A right device clock: the measurement keeps clockDateReal.value()
    let sync = start()
    // The sync calls onMeasure exclusively after measurements, never at start
    expect(sync.measureErrorList).toEqual([])
    await wait(0)
    expect(fetchCount).toBe(1)
    expect(sync.clockDateReal.offset).toBe(0)
    expect(sync.savedList).toEqual([{ offset: 0, dateMinimum: date }])
    expect(sync.measureErrorList).toEqual([null])
    sync.stop()

    // A device clock ahead or behind: clockDateReal.value() moves to the middle of the range of real time
    dateOffset = 60 * 60 * 1000
    sync = start()
    await wait(0)
    expect(sync.clockDateReal.value()).toBe(date + 500)
    sync.stop()
    dateOffset = -60 * 60 * 1000
    sync = start()
    await wait(0)
    expect(sync.clockDateReal.value()).toBe(date + 500)
    sync.stop()
  })

  it('repeated measurements', async () => {
    // A failed measurement repeats after waits doubling from 1 second up to 10 seconds
    isOffline = true
    const sync = start()
    await wait(0)
    expect(fetchCount).toBe(1)
    expect(sync.measureErrorList[0]).toBeInstanceOf(TypeError)
    await wait(999)
    expect(fetchCount).toBe(1)
    await wait(1)
    expect(fetchCount).toBe(2)
    await wait(2000)
    expect(fetchCount).toBe(3)
    await wait(4000)
    expect(fetchCount).toBe(4)
    await wait(8000)
    expect(fetchCount).toBe(5)
    await wait(10_000)
    expect(fetchCount).toBe(6)
    await wait(10_000)
    expect(fetchCount).toBe(7)

    // After a success, the next measurement comes after an hour
    isOffline = false
    await wait(10_000)
    expect(fetchCount).toBe(8)
    expect(sync.measureErrorList).toHaveLength(8)
    expect(sync.measureErrorList[7]).toBeNull()
    waitSynchronously(60 * 60 * 1000 - 1)
    expect(fetchCount).toBe(8)
    await wait(1)
    expect(fetchCount).toBe(9)
    sync.stop()

    // A range wider than rangeWidthMaximum updates clockDateReal and repeats after the same waits,
    // also while clockDateReal.value() stands above dateMinimum by more than rangeWidthMaximum
    requestTime = 2000
    date += 900
    const syncSlow = start()
    await wait(0)
    expect(fetchCount).toBe(10)
    expect(syncSlow.clockDateReal.value() - date).toBe(0)
    expect(
      syncSlow.clockDateReal.value() - syncSlow.clockDateReal.dateMinimum!,
    ).toBe(2900)
    // The option onMeasure gets the error of a range that is too wide, after this range has corrected the clock
    expect(syncSlow.measureErrorList[0]).toBeInstanceOf(DateSyncRangeWidthError)
    expect(String(syncSlow.measureErrorList[0])).toContain(
      'range of internet time (3000 ms) is wider than rangeWidthMaximum (2500 ms)',
    )
    await wait(999)
    expect(fetchCount).toBe(10)
    await wait(1)
    expect(fetchCount).toBe(11)
    await wait(1999)
    expect(fetchCount).toBe(11)
    await wait(1)
    expect(fetchCount).toBe(12)
    syncSlow.stop()
  })

  it('jumps of Date.now()', async () => {
    const sync = start()
    await wait(0)
    expect(fetchCount).toBe(1)

    // A jump of Date.now() up to DATE_JUMP_MINIMUM leaves clockDateReal.value(), so no measurement starts
    dateOffset += DATE_JUMP_MINIMUM
    await wait(1000)
    expect(fetchCount).toBe(1)

    // The clock follows a longer jump, but it is not ahead of the last range yet. This range is 1000 wide, and the rounding
    // can add 1
    dateOffset += 1001
    await wait(1000)
    expect(fetchCount).toBe(1)

    // A device clock set forward moves clockDateReal.value() forward, and within a second a measurement takes it back
    dateOffset += 60 * 60 * 1000
    await wait(1000)
    expect(fetchCount).toBe(2)
    expect(sync.clockDateReal.value()).toBe(date + 500)

    // A sleep stops performance.now().
    // After the wake clockDateReal.value() adds the sleep, and a measurement checks clockDateReal.value()
    date += 10 * 60 * 1000
    await wait(1000)
    expect(fetchCount).toBe(3)

    // A call of updateOffset() with offset 0 moves clockDateReal.value() to the device clock, which is still ahead,
    // and within a second a measurement takes clockDateReal.value() back
    sync.clockDateReal.updateOffset(0, sync.clockDateReal.dateMinimum)
    await wait(1000)
    expect(fetchCount).toBe(4)
    expect(sync.clockDateReal.value()).toBe(date + 500)

    // While measurements fail after a jump, they repeat after the growing delays of the task, not every second
    isOffline = true
    dateOffset += 60 * 60 * 1000
    await wait(1000)
    expect(fetchCount).toBe(5)
    await wait(1000)
    expect(fetchCount).toBe(6)
    await wait(1000)
    expect(fetchCount).toBe(6)
    await wait(1000)
    expect(fetchCount).toBe(7)
    sync.stop()
  })

  it('a jump of Date.now() starts one measurement, also when the request takes longer than a second', async () => {
    const sync = start()
    await wait(0)
    expect(fetchCount).toBe(1)

    // From here on, each request lasts 1.2 seconds by a timer, so other timers run during it.
    // A request with requestTime moves the clocks and ends at once, so no timer could run during it
    const fetchAtOnce = globalThis.fetch
    vi.stubGlobal('fetch', async () => {
      try {
        return await fetchAtOnce('')
      } finally {
        await delay(1200)
      }
    })

    async function sleepAndMeasure() {
      date += 10 * 60 * 1000
      // The first check after the sleep starts a measurement
      await wait(1000)
      // The second check comes during this measurement
      await wait(1000)
      // The measurement ends
      await wait(200)
    }

    await sleepAndMeasure()
    expect(sync.measureErrorList).toEqual([null, null])
    // No other measurement follows the successful one
    await wait(800)
    expect(fetchCount).toBe(2)

    // A failed measurement repeats a second after its end
    isOffline = true
    await sleepAndMeasure()
    expect(sync.measureErrorList).toHaveLength(3)
    await wait(999)
    expect(fetchCount).toBe(3)
    await wait(1)
    expect(fetchCount).toBe(4)
    sync.stop()
  })

  it('measures when the page becomes visible or online, and saves when it gets hidden', async () => {
    if (typeof document === 'undefined') {
      stubPage()
    }
    const hidden = vi.spyOn(document, 'hidden', 'get')
    async function changeVisibility(isHidden: boolean): Promise<void> {
      hidden.mockReturnValue(isHidden)
      document.dispatchEvent(new Event('visibilitychange'))
      await wait(0)
    }
    async function returnOnline(): Promise<void> {
      globalThis.dispatchEvent(new Event('online'))
      await wait(0)
    }

    const sync = start()
    await wait(0)
    function getCounts() {
      return { measured: fetchCount, saved: sync.savedList.length }
    }
    // Each measurement saves too
    expect(getCounts()).toEqual({ measured: 1, saved: 1 })
    await changeVisibility(true)
    expect(getCounts()).toEqual({ measured: 1, saved: 2 })
    await changeVisibility(false)
    expect(getCounts()).toEqual({ measured: 2, saved: 3 })
    await returnOnline()
    expect(getCounts()).toEqual({ measured: 3, saved: 4 })

    sync.stop()
    await changeVisibility(true)
    await changeVisibility(false)
    await returnOnline()
    expect(getCounts()).toEqual({ measured: 3, saved: 4 })
  })

  it('a range not wider than rangeWidthMaximum is a success', async () => {
    // Each range here is exactly 1000 wide
    for (const rangeWidthMaximum of [1000, Infinity]) {
      const sync = start({ rangeWidthMaximum })
      await wait(0)
      expect(sync.measureErrorList).toEqual([null])
      sync.stop()
    }
  })

  it('a rangeWidthMaximum that no range can reach throws at the start', () => {
    for (const rangeWidthMaximum of [999, 0, -Infinity, NaN]) {
      expect(() => start({ rangeWidthMaximum })).toThrow(
        `[dateSyncStart] rangeWidthMaximum (${rangeWidthMaximum}) should be >= 1000`,
      )
    }
    expect(fetchCount).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('works in the same way without onMeasure', async () => {
    const sync = start({ onMeasure: null })
    await wait(0)
    expect(sync.savedList).toHaveLength(1)
    // After a success, no other measurement follows soon
    await wait(10_000)
    expect(fetchCount).toBe(1)
    expect(sync.loggedErrors).toEqual([])
    sync.stop()

    requestTime = 2000
    const syncWide = start({ onMeasure: null })
    await wait(0)
    syncWide.stop()
    expect(syncWide.loggedErrors.map(String)).toEqual([
      'DateSyncRangeWidthError: [dateSyncStart] range of internet time (3000 ms) is wider than rangeWidthMaximum (2500 ms)',
    ])

    isOffline = true
    const syncOffline = start({ onMeasure: null })
    await wait(0)
    syncOffline.stop()
    expect(syncOffline.loggedErrors.map(String)).toEqual([
      'TypeError: Failed to fetch',
    ])
  })

  it('whatever save and onMeasure do, the measurements go on in the same way, and each error of the two is logged', async () => {
    const error = new Error('the failure of the option')
    function succeed(): undefined {}
    function throwError(): never {
      throw error
    }
    function reject() {
      return Promise.reject(error)
    }
    function neverEnd() {
      return new Promise<void>(() => {})
    }
    const ends = [succeed, neverEnd, throwError, reject]
    type End = (typeof ends)[number]

    /** Gives what a sync does in its first minute, at whose end the timer saves the state too */
    async function getEffects(endSave: End, endMeasure: End) {
      fetchCount = 0
      const calls: string[] = []
      const { loggedErrors, stop } = start({
        save: () => {
          calls.push('save')
          return endSave()
        },
        onMeasure: measureError => {
          calls.push(`onMeasure with ${String(measureError)}`)
          return endMeasure()
        },
      })
      await wait(0)
      // A failed measurement repeats within this second
      await wait(1000)
      waitSynchronously(59_000)
      await wait(0)
      stop()
      return {
        calls,
        fetchCount,
        optionErrors: loggedErrors.filter(o => o === error).length,
        measureErrors: loggedErrors.filter(o => o !== error).map(String),
      }
    }

    for (const outcome of ['fails', 'is too wide', 'is precise']) {
      isOffline = outcome === 'fails'
      requestTime = outcome === 'is too wide' ? 2000 : 0
      const expected = await getEffects(succeed, succeed)
      for (const endSave of ends) {
        for (const endMeasure of ends) {
          const optionErrors = expected.calls.filter(o => {
            const end = o === 'save' ? endSave : endMeasure
            return end === throwError || end === reject
          }).length
          expect(await getEffects(endSave, endMeasure)).toEqual({
            ...expected,
            optionErrors,
          })
        }
      }
    }
  })

  it('a range that is too wide goes to console.log, unless logFuncError gives another level', async () => {
    const methods = ['error', 'warn', 'log'] as const
    const spies = methods.map(o =>
      vi.spyOn(console, o).mockImplementation(() => {}),
    )
    /** Gives the methods of the console that got an error of the first measurement */
    async function getMethods(
      logFuncError: DateSyncStartOptions['logFuncError'],
    ) {
      spies.forEach(o => o.mockClear())
      const sync = start({ logFuncError })
      await wait(0)
      sync.stop()
      return methods.filter((_, i) => spies[i].mock.calls.length > 0)
    }

    requestTime = 2000
    expect(await getMethods(null)).toEqual(['log'])
    expect(await getMethods(() => null)).toEqual(['log'])
    expect(await getMethods(() => LogLevel.error)).toEqual(['error'])
    expect(await getMethods(() => false)).toEqual([])
    // A request that fails is an error by default
    isOffline = true
    expect(await getMethods(null)).toEqual(['error'])
    expect(await getMethods(() => null)).toEqual(['error'])
  })

  it('without logFuncError, console.error gets an error of save or of onMeasure', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const error = new Error('the failure of the option')
    function throwError(): never {
      throw error
    }
    const sync = start({
      logFuncError: null,
      save: throwError,
      onMeasure: throwError,
    })
    await wait(0)
    sync.stop()
    expect(consoleError.mock.calls).toEqual([
      ['[dateSyncStart] the option save failed', error],
      ['[dateSyncStart] the option onMeasure failed', error],
    ])
  })

  it('a stop during a measurement ends it, without a call of save or of onMeasure', async () => {
    const sync = start()
    sync.stop()
    await wait(0)
    expect(fetchCount).toBe(1)
    expect(sync.savedList).toEqual([])
    expect(sync.measureErrorList).toEqual([])
    expect(sync.loggedErrors.map(String)).toEqual([
      'AbortError: [dateSyncStart] stopped',
    ])
  })

  it('saves nothing before the first answer', async () => {
    isOffline = true
    const sync = start()
    await wait(60 * 1000)
    expect(sync.savedList).toEqual([])
    sync.stop()
  })

  it('while clockDateReal has no dateMinimum, no jump starts a measurement', async () => {
    const sync = start()
    await wait(0)
    sync.clockDateReal.updateOffset(0, null)
    await wait(1000)
    expect(fetchCount).toBe(1)
    sync.stop()
  })

  it('save and stop', async () => {
    const sync = start()
    await wait(0)
    expect(sync.savedList).toHaveLength(1)
    // The state is also saved every minute
    await wait(60 * 1000)
    expect(sync.savedList).toHaveLength(2)

    // After stop, no timer is left, and nothing measures or saves
    sync.stop()
    expect(vi.getTimerCount()).toBe(0)
    await wait(60 * 60 * 1000)
    expect(fetchCount).toBe(1)
    expect(sync.savedList).toHaveLength(2)
  })
})

/** Gives Node.js stand-ins for the document and for the events of the window */
function stubPage(): void {
  type ListenerArgs = Parameters<EventTarget['addEventListener']>

  const documentStub = new EventTarget()
  Object.defineProperty(documentStub, 'hidden', {
    configurable: true,
    get: () => false,
  })
  vi.stubGlobal('document', documentStub)

  const windowStub = new EventTarget()
  vi.stubGlobal('addEventListener', (...args: ListenerArgs) => {
    windowStub.addEventListener(...args)
  })
  vi.stubGlobal('dispatchEvent', (event: Event) =>
    windowStub.dispatchEvent(event),
  )
}
