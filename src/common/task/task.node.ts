import { describe, expect, it } from 'vitest'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'

describe('task', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./RepeatDelay.ts', import.meta.url),
        new URL('./TaskBase.ts', import.meta.url),
        new URL('./TaskRepeated.ts', import.meta.url),
        new URL('./TaskStatusControllerBase.ts', import.meta.url),
        new URL('./TaskThrottled.ts', import.meta.url),
        new URL('./TaskWithRerun.ts', import.meta.url),
        new URL('./TaskWrapper.ts', import.meta.url),
        new URL('./callRepeatStrategyDelay.ts', import.meta.url),
        new URL('./createTaskRepeatedThrottled.ts', import.meta.url),
        new URL('./logTaskError.ts', import.meta.url),
        new URL('./mergeRepeatStrategies.ts', import.meta.url),
        new URL('./repeatStrategyInterval.ts', import.meta.url),
        new URL('./repeatStrategyRetry.ts', import.meta.url),
        new URL('./status.ts', import.meta.url),
        new URL('./taskSuccessPredicateDefault.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(13687)
  })
})
