import { describe, expect, it } from 'vitest'
import { getExecutionTimes } from './-test/getExecutionTimes'
import { mergeRepeatStrategies } from './mergeRepeatStrategies'
import { repeatStrategyInterval } from './repeatStrategyInterval'

describe('repeatStrategyInterval', () => {
  it('repeats after each execution, also after a failed one', async () => {
    const strategy = repeatStrategyInterval({ interval: 10 })
    const times = await getExecutionTimes([true, false, true], strategy, {
      executionDuration: 5,
    })
    expect(times).toEqual([0, 15, 30])
  })

  it('with stopIfFailed, a failed execution ends the repetition', async () => {
    const strategy = repeatStrategyInterval({
      interval: 10,
      stopIfFailed: true,
    })
    const isSuccessList = [true, true, false, true]
    expect(await getExecutionTimes(isSuccessList, strategy)).toEqual([
      0, 10, 20,
    ])
    // It is a stop, so no other strategy goes on
    const merged = mergeRepeatStrategies(
      strategy,
      repeatStrategyInterval({ interval: 1000 }),
    )
    expect(await getExecutionTimes(isSuccessList, merged)).toEqual([0, 10, 20])
  })
})
