import { describe, it, expect, vi } from 'vitest'
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { delay } from 'src/common/async/wait/delay'
import { mergeRepeatStrategies } from './mergeRepeatStrategies'
import { createTask } from './TaskBase'
import { repeatStrategyRetry } from './repeatStrategyRetry'
import { repeatStrategyInterval } from './repeatStrategyInterval'
import { getExecutionTimes } from './-test/getExecutionTimes'
import type {
  TaskRepeatStrategy,
  TaskRepeatStrategyBefore,
  TaskRepeatStrategyDelay,
} from './types'

describe('mergeRepeatStrategies', () => {
  const { status } = createTask(() => {}, null)
  const abortSignal = new AbortControllerFast().signal

  function getMergedDelay(
    ...strategies: TaskRepeatStrategy[]
  ): TaskRepeatStrategyDelay {
    const mergedDelay = mergeRepeatStrategies(...strategies)(status)?.delay
    if (typeof mergedDelay !== 'function') {
      throw new Error('[test] the merged strategy has no delay function')
    }
    return mergedDelay
  }

  it('the retry before the interval decides after a failure, and the interval after a success', async () => {
    // The retry repeats the first two failures by its delays.
    // It starts anew after the success, so the retry of the fourth execution waits its first delay again
    expect(
      await getExecutionTimes(
        [false, false, true, false, true],
        mergeRepeatStrategies(
          repeatStrategyRetry({ delays: [10, 20] }),
          repeatStrategyInterval({ interval: 1000 }),
        ),
      ),
    ).toEqual([0, 10, 30, 1030, 1040])
  })

  it('after an execution, the first strategy whose delay decides applies, and the later ones are not asked', async () => {
    const delayLast = vi.fn(() => 3)
    async function test(
      delays: TaskRepeatStrategyBefore['delay'][],
      expected: Awaited<ReturnType<TaskRepeatStrategyDelay>>,
    ) {
      const mergedDelay = getMergedDelay(
        ...delays.map(o => () => ({ delay: o })),
        () => ({ delay: delayLast }),
      )
      expect(await mergedDelay(status, abortSignal)).toEqual(expected)
    }

    // Delays that decide nothing leave the decision to the last one
    await test([], 3)
    await test(
      [null, () => null, () => ({ delay: null }), () => ({ stop: false })],
      3,
    )
    expect(delayLast).toHaveBeenCalledTimes(2)
    // The first decision applies
    await test([() => null, -1], -1)
    await test([() => null, 0], 0)
    await test([() => 2, 1], 2)
    await test([() => ({ delay: 2 }), 1], { delay: 2 })
    await test([() => ({ stop: true, stopReason: 'reason' }), 1], {
      stop: true,
      stopReason: 'reason',
    })
    expect(delayLast).toHaveBeenCalledTimes(2)
  })

  it('before an execution, the first strategy that stops or skips it decides', () => {
    function test(
      strategyResults: (null | TaskRepeatStrategyBefore)[],
      expected: TaskRepeatStrategyBefore,
    ) {
      const result = mergeRepeatStrategies(
        ...strategyResults.map(o => () => o),
      )(status)
      expect({
        stop: !!result?.stop,
        stopReason: result?.stopReason,
        skipRun: !!result?.skipRun,
      }).toEqual(expected)
    }

    // Strategies that decide nothing let the execution come
    test([], { stop: false, stopReason: undefined, skipRun: false })
    test([null, { delay: 1 }, { stop: false, skipRun: false }], {
      stop: false,
      stopReason: undefined,
      skipRun: false,
    })
    // The first strategy that stops or skips the execution decides
    test(
      [{ delay: 1 }, { stop: true, stopReason: 'reason' }, { skipRun: true }],
      {
        stop: true,
        stopReason: 'reason',
        skipRun: false,
      },
    )
    test([{ stop: false }, { skipRun: true }, { stop: true }], {
      stop: false,
      stopReason: undefined,
      skipRun: true,
    })

    // A stop leaves nothing for the later strategies to decide
    const strategyLast = vi.fn(() => null)
    mergeRepeatStrategies(() => ({ stop: true }), strategyLast)(status)
    expect(strategyLast).not.toHaveBeenCalled()
  })

  it('missing strategies are left out, and a single delay stays as it is', () => {
    function getDelay(...strategies: Parameters<typeof mergeRepeatStrategies>) {
      return mergeRepeatStrategies(...strategies)(status)?.delay
    }
    function delayFunc() {
      return 5
    }
    expect(getDelay()).toBeUndefined()
    expect(getDelay(null, undefined)).toBeUndefined()
    expect(getDelay(null, () => ({ delay: delayFunc }))).toBe(delayFunc)
    expect(
      getDelay(
        () => null,
        () => ({ delay: 5 }),
      ),
    ).toBe(5)
  })

  it('the merged delay decides nothing if none of the delays decides something', async () => {
    const mergedDelay = getMergedDelay(
      () => ({ delay: () => null }),
      () => ({ delay: () => ({ stop: false }) }),
    )
    expect(await mergedDelay(status, abortSignal)).toBeNull()
  })

  it('a delay function that throws rejects the merged delay', async () => {
    const error = new Error('delay error')
    const mergedDelay = getMergedDelay(
      () => ({ delay: () => null }),
      () => ({
        delay: () => {
          throw error
        },
      }),
    )
    await expect(mergedDelay(status, abortSignal)).rejects.toBe(error)
  })

  it('a delay function whose wait ends early decides that the task executes again at once', async () => {
    const delayAbortController = new AbortControllerFast()
    delayAbortController.abort()
    const delayLast = vi.fn(() => 3)
    const mergedDelay = getMergedDelay(
      () => ({ delay: (_, delayAbortSignal) => delay(1000, delayAbortSignal) }),
      () => ({ delay: delayLast }),
    )
    expect(await mergedDelay(status, delayAbortController.signal)).toBe(-1)
    expect(delayLast).not.toHaveBeenCalled()
  })
})
