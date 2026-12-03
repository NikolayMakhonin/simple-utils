import { describe, it, expect } from 'vitest'
import { delay } from 'src/common/async/wait/delay'
import { createTaskRepeated } from './TaskRepeated'
import { checkRunAtEveryMoment } from './-test/checkRunAtEveryMoment'
import type { TaskRepeatStrategyBefore } from './types'

describe('TaskRepeated', () => {
  it('a stop before the first execution rejects the run', async () => {
    const { repeated } = createTaskRepeated(() => 1, null, {
      repeatStrategy: () => ({ stop: true }),
    })
    await expect(repeated.run()).rejects.toThrow(
      '[TaskRepeated] stopped before the first execution',
    )
  })

  it('a delay of NaN rejects the run after the first execution', async () => {
    async function test(delay: TaskRepeatStrategyBefore<number>['delay']) {
      let executions = 0
      let strategyCalls = 0
      const { repeated } = createTaskRepeated(
        () => {
          executions++
          return executions
        },
        null,
        {
          // The stop after 3 calls ends the run if a NaN delay does not reject it
          repeatStrategy() {
            strategyCalls++
            if (strategyCalls > 3) {
              return { stop: true }
            }
            return { delay }
          },
        },
      )
      await expect(repeated.run()).rejects.toThrow(
        '[delay] milliseconds must be a finite number: NaN',
      )
      expect(executions).toBe(1)
    }

    await test(NaN)
    await test(() => NaN)
  })

  it('a delay function that rejects when skipDelay() ends its wait lets the loop go on', async () => {
    let executions = 0
    let strategyCalls = 0
    let resolveDelayStart: () => void = null!
    const delayStart = new Promise<void>(resolve => {
      resolveDelayStart = resolve
    })
    const { repeated } = createTaskRepeated(
      () => {
        executions++
      },
      null,
      {
        repeatStrategy() {
          strategyCalls++
          if (strategyCalls > 1) {
            return { delay: () => ({ stop: true }) }
          }
          return {
            // Waits as a wait for an event with the abort signal of the delay does, which rejects when the wait ends early
            delay: (status, delayAbortSignal) => {
              resolveDelayStart()
              return delay(60 * 1000, delayAbortSignal)
            },
          }
        },
      },
    )
    const run = repeated.run()
    await delayStart
    repeated.skipDelay()
    await run
    expect(executions).toBe(2)
  })

  it('a run() at any moment of a run gets an execution that starts after it', async () => {
    await checkRunAtEveryMoment(
      execute =>
        createTaskRepeated(execute, null, {
          // Stops after every execution, so that exclusively the second call can bring a second execution
          repeatStrategy: () => ({ delay: () => ({ stop: true }) }),
        }).repeated,
      true,
    )
  })

  it('immediate on an idle task executes it once, as a scheduled run does', async () => {
    let executions = 0
    const { repeated } = createTaskRepeated(
      () => {
        executions++
        return executions
      },
      null,
      {
        // Stops after every execution, so an execution beyond the first is one out of turn
        repeatStrategy: () => ({ delay: () => ({ stop: true }) }),
      },
    )
    expect(await repeated.run({ immediate: true })).toBe(1)
    expect(executions).toBe(1)
  })

  it('immediate during a run that ends without a wait never ends a wait of the next run', async () => {
    let strategyCalls = 0
    let isDelayAborted: null | boolean = null
    const { repeated } = createTaskRepeated(
      () => {
        if (strategyCalls === 1) {
          void repeated.run({ immediate: true })
        }
      },
      null,
      {
        repeatStrategy() {
          strategyCalls++
          if (strategyCalls === 1) {
            // The execution of the first run, with no wait after it
            return {}
          }
          if (strategyCalls <= 3) {
            // The first run stops twice: after its execution,
            // and in the new loop that the call of run() during the execution gets
            return { stop: true }
          }
          // The next run waits before its execution
          return {
            skipRun: true,
            delay(status, delayAbortSignal) {
              isDelayAborted = delayAbortSignal.aborted
              return { stop: true }
            },
          }
        },
      },
    )
    await repeated.run()
    await repeated.run()
    expect(strategyCalls).toBe(4)
    expect(isDelayAborted).toBe(false)
  })
})
