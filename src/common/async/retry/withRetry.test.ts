import { describe, expect, it } from 'vitest'
import { LogLevel } from 'src/common/debug'
import { repeatStrategyRetry } from 'src/common/task/repeatStrategyRetry'
import { AbortSignalMock } from 'src/common/test/AbortSignalMock'
import { withRetry } from './withRetry'

describe('withRetry', () => {
  it('leaves no subscription on abortSignal', async () => {
    const abortSignal = new AbortSignalMock()
    let calls = 0
    const result = await withRetry({
      func() {
        calls++
        if (calls < 3) {
          throw new Error('[test] this call fails as planned')
        }
        return calls
      },
      abortSignal,
      repeatStrategy: repeatStrategyRetry({ delays: null }),
      logLevel: LogLevel.none,
    })
    expect(result).toBe(3)
    expect(abortSignal.subscriptionCount).toBe(0)
  })
})
