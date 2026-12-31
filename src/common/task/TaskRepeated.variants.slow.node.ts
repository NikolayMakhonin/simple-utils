/**
 * Compares the runs of a repeated task with a simple model of them. A random plan tells what the strategy decides at each
 * call, and which executions fail.
 *
 * The task and the model each give a list of events, and the two lists have to be equal. If they are not, the test runs once
 * more with the same plan and prints each event of the task when it happens.
 *
 * Events:
 * - strategy - a call of the strategy, with the status that it gets
 * - execution - a call of the function of the task, with its index
 * - run - the end of a promise of run()
 *
 * All times are in milliseconds from the start of the test.
 *
 * Example trace:
 * [test] strategy at 0: starts 0, last end null, succeeded undefined, failed undefined, reason undefined
 * [test] execution 0 from 0 to 3
 * [test] strategy at 8: starts 1, last end 3, succeeded 1, failed 0, reason undefined
 * [test] execution 1 from 8 to 11
 * [test] strategy at 11: starts 2, last end 11, succeeded 0, failed 1, reason Error: execution 1 fails
 * [test] run rejects with Error: execution 1 fails
 */
import { describe, it } from 'vitest'
import { createTestVariants } from '@flemist/test-variants'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { LogLevel } from 'src/common/debug'
import { getRandomSeed, Random, randomInt } from 'src/common/random'
import { ClockMock } from 'src/common/time/clock'
import { createTaskRepeated, type ITaskRepeated } from './TaskRepeated'
import type {
  SuccessPredicateResult,
  TaskRepeatStrategyBefore,
  TaskStatusBase,
} from './types'

export type TestVariantsArgs = {
  seed: number
  executionDuration: number
  iterationsMax: number
  delayTimeMax: number
  skipRunProbabilityPercent: number
  errorProbabilityPercent: number
  funcDelayProbabilityPercent: number
  /** Whether a run() with immediate follows the first run() at once */
  useImmediate: boolean
  skipRepeatProbabilityPercent: number
  useCustomSuccessPredicate: boolean
}

const testVariants = createTestVariants(async (args: TestVariantsArgs) => {
  try {
    await test(args, false)
  } catch (err) {
    try {
      await test(args, true)
    } catch {
      // The error of the re-run is dropped, because the original error is thrown
    }
    throw err
  }
})

/** What the strategy decides at one call */
type Iteration = {
  delay: number
  skipRun: boolean
  /** Whether a delay function gives the delay */
  isDelayFunc: boolean
}

type Plan = {
  /** The strategy stops at each call after these */
  iterations: Iteration[]
  /** Whether each execution fails, in their order */
  failures: boolean[]
  /** The index of the call at which the strategy calls skipRepeat() */
  skipRepeatIndex: null | number
}

function generatePlan(rnd: Random, args: TestVariantsArgs): Plan {
  const iterationsCount = randomInt(rnd, 0, args.iterationsMax + 1)
  const iterations: Iteration[] = []
  for (let i = 0; i < iterationsCount; i++) {
    iterations.push({
      delay: randomInt(rnd, 0, args.delayTimeMax + 1),
      skipRun: generateChoice(rnd, args.skipRunProbabilityPercent),
      isDelayFunc: generateChoice(rnd, args.funcDelayProbabilityPercent),
    })
  }
  const failures: boolean[] = []
  for (let i = 0; i < iterationsCount; i++) {
    if (!iterations[i].skipRun) {
      failures.push(generateChoice(rnd, args.errorProbabilityPercent))
    }
  }
  const hasSkipRepeat =
    iterationsCount > 0 &&
    generateChoice(rnd, args.skipRepeatProbabilityPercent)
  return {
    iterations,
    failures,
    skipRepeatIndex: hasSkipRepeat ? randomInt(rnd, 0, iterationsCount) : null,
  }
}

/** Without a probability, it draws no random number, so that the saved plans stay the same */
function generateChoice(rnd: Random, probabilityPercent: number): boolean {
  return probabilityPercent > 0 && randomInt(rnd, 0, 100) < probabilityPercent
}

type TestContext = {
  clock: ClockMock
  task: ITaskRepeated<null, number>
  events: string[]
  addEvent: (event: string) => void
}

function generateContext(
  plan: Plan,
  args: TestVariantsArgs,
  log: boolean,
): TestContext {
  const clock = new ClockMock()
  const timeStart = clock.time.value()
  const events: string[] = []
  let strategyCalls = 0
  let executions = 0

  function addEvent(event: string): void {
    events.push(event)
    if (log) {
      console.log(`[test] ${event}`)
    }
  }

  function repeatStrategy(
    status: TaskStatusBase<number>,
  ): TaskRepeatStrategyBefore<number> {
    const index = strategyCalls
    strategyCalls++
    const { timeLastEnd } = status
    addEvent(
      formatStrategyCall(clock.time.value() - timeStart, {
        ...status,
        timeLastEnd: timeLastEnd == null ? null : timeLastEnd - timeStart,
      }),
    )
    if (index === plan.skipRepeatIndex) {
      task.skipRepeat()
    }
    if (index >= plan.iterations.length) {
      return { stop: true }
    }
    const { delay, skipRun, isDelayFunc } = plan.iterations[index]
    return { skipRun, delay: isDelayFunc ? () => delay : delay }
  }

  const { repeated: task } = createTaskRepeated<null, number>(
    () => {
      const index = executions
      executions++
      const start = clock.time.value() - timeStart
      // The function takes its time without a wait
      clock.time.addValue(args.executionDuration)
      addEvent(
        `execution ${index} from ${start} to ${start + args.executionDuration}`,
      )
      if (plan.failures[index]) {
        throw new Error(getErrorMessage(index))
      }
      return index
    },
    null,
    {
      clock,
      logLevel: LogLevel.none,
      successPredicate: args.useCustomSuccessPredicate ? isSuccess : null,
      repeatStrategy,
    },
  )
  return { clock, task, events, addEvent }
}

function getErrorMessage(executionIndex: number): string {
  return `execution ${executionIndex} fails`
}

/** Decides as the default does, but gives another reason */
function isSuccess({
  lastHasError,
  lastError,
}: TaskStatusBase<number>): SuccessPredicateResult {
  return lastHasError
    ? { reason: formatReasonCustom(String(lastError)) }
    : { success: true }
}

function formatReasonCustom(error: string): string {
  return `custom ${error}`
}

type StrategyStatus = Pick<
  TaskStatusBase,
  | 'isRunning'
  | 'totalStarts'
  | 'timeLastEnd'
  | 'lastSuccessRuns'
  | 'lastFailedRuns'
  | 'lastFailedReason'
>

function formatStrategyCall(
  time: number,
  {
    isRunning,
    totalStarts,
    timeLastEnd,
    lastSuccessRuns,
    lastFailedRuns,
    lastFailedReason,
  }: StrategyStatus,
): string {
  return (
    `strategy at ${time}:${isRunning ? ' running,' : ''} starts ${totalStarts}, last end ${timeLastEnd}` +
    `, succeeded ${lastSuccessRuns}, failed ${lastFailedRuns}, reason ${String(lastFailedReason)}`
  )
}

async function test(args: TestVariantsArgs, log: boolean): Promise<void> {
  const plan = generatePlan(new Random(args.seed), args)
  const { clock, task, events, addEvent } = generateContext(plan, args, log)

  function onResult(result: number): void {
    addEvent(`run resolves with ${result}`)
  }
  function onError(error: unknown): void {
    addEvent(`run rejects with ${String(error)}`)
  }
  const runs = [task.run().then(onResult, onError)]
  if (args.useImmediate) {
    runs.push(task.run({ immediate: true }).then(onResult, onError))
  }
  await waitClockTimeMock(clock.time, Promise.all(runs))

  checkEvents(events, new RunModel(plan, args).getEvents())
}

function checkEvents(actual: string[], expected: string[]): void {
  const actualText = actual.join('\n')
  const expectedText = expected.join('\n')
  if (actualText !== expectedText) {
    throw new Error(
      `the events differ\nactual:\n${actualText}\nexpected:\n${expectedText}\n`,
    )
  }
}

/** The model of a run: the same steps in a loop, without promises and timers */
class RunModel {
  readonly #plan: Plan
  readonly #args: TestVariantsArgs
  readonly #events: string[] = []
  #time = 0
  #status: StrategyStatus = {
    isRunning: false,
    totalStarts: 0,
    timeLastEnd: null,
    lastFailedReason: undefined,
  }
  #runEnd =
    'run rejects with AbortError: [TaskRepeated] stopped before the first execution'
  // Whether the run() with immediate still waits for an execution
  #isRunRequested = false
  #isRepeatSkipped = false
  // How many executions had started at the run() with immediate, as long as this call has not removed a wait
  #totalStartsAtImmediate: null | number = null

  constructor(plan: Plan, args: TestVariantsArgs) {
    this.#plan = plan
    this.#args = args
  }

  getEvents(): string[] {
    for (let i = 0; ; i++) {
      const { delay, skipRun, isStop, isWaitEnded } = this.#askStrategy(i)
      if (!skipRun) {
        this.#execute()
      }
      if (i === 0 && this.#args.useImmediate) {
        this.#runImmediate()
      }
      const isEnded = isStop || this.#isRepeatSkipped
      if (isEnded && !this.#isRunRequested) {
        return [...this.#events, ...this.#getRunEnds()]
      }
      if (isEnded) {
        // The run() with immediate gets the next decision of the strategy at once, but no other one after it
        this.#isRunRequested = false
      } else if (!isWaitEnded) {
        this.#wait(delay)
      }
    }
  }

  #askStrategy(index: number) {
    this.#events.push(formatStrategyCall(this.#time, this.#status))
    const { iterations, skipRepeatIndex } = this.#plan
    if (index === skipRepeatIndex) {
      this.#isRepeatSkipped = true
    }
    const isStop = index >= iterations.length
    const { delay, skipRun } = isStop
      ? { delay: 0, skipRun: true }
      : iterations[index]
    // Without an execution, skipRepeat() ends the wait before the run() with immediate can come
    return {
      delay,
      skipRun,
      isStop,
      isWaitEnded: skipRun && this.#isRepeatSkipped,
    }
  }

  #execute(): void {
    this.#isRunRequested = false
    const index = this.#status.totalStarts
    const start = this.#time
    this.#time += this.#args.executionDuration
    this.#events.push(`execution ${index} from ${start} to ${this.#time}`)
    if (this.#plan.failures[index]) {
      this.#fail(`Error: ${getErrorMessage(index)}`)
    } else {
      this.#succeed(index)
    }
  }

  #succeed(result: number): void {
    this.#runEnd = `run resolves with ${result}`
    this.#status = {
      isRunning: false,
      totalStarts: this.#status.totalStarts + 1,
      timeLastEnd: this.#time,
      lastSuccessRuns: (this.#status.lastSuccessRuns ?? 0) + 1,
      lastFailedRuns: 0,
      lastFailedReason: undefined,
    }
  }

  #fail(error: string): void {
    this.#runEnd = `run rejects with ${error}`
    this.#status = {
      isRunning: false,
      totalStarts: this.#status.totalStarts + 1,
      timeLastEnd: this.#time,
      lastSuccessRuns: 0,
      lastFailedRuns: (this.#status.lastFailedRuns ?? 0) + 1,
      lastFailedReason: this.#args.useCustomSuccessPredicate
        ? formatReasonCustom(error)
        : error,
    }
  }

  /** The run() with immediate, which comes right after the first decision of the strategy */
  #runImmediate(): void {
    this.#isRunRequested = true
    this.#isRepeatSkipped = false
    this.#totalStartsAtImmediate = this.#status.totalStarts
  }

  #wait(delay: number): void {
    if (this.#totalStartsAtImmediate === this.#status.totalStarts) {
      this.#totalStartsAtImmediate = null
    } else {
      this.#time += delay
    }
  }

  /** All calls of run() end alike */
  #getRunEnds(): string[] {
    return this.#args.useImmediate
      ? [this.#runEnd, this.#runEnd]
      : [this.#runEnd]
  }
}

describe('TaskRepeated', () => {
  it('variants', async () => {
    await testVariants(
      {
        executionDuration: [0, 1, 3, 5],
        iterationsMax: [1, 2, 3, 5, 10],
        delayTimeMax: [0, 1, 5, 10],
        skipRunProbabilityPercent: [0, 30, 50],
        errorProbabilityPercent: [0, 20],
        funcDelayProbabilityPercent: [0, 40],
        useImmediate: [false, true],
        skipRepeatProbabilityPercent: [0, 30],
        useCustomSuccessPredicate: [false, true],
      },
      {
        limitTime: 60 * 1000,
        parallel: 1,
        cycles: 1e9,
        getSeed: () => getRandomSeed(),
        timeout: 1000,
        findBestError: {
          limitArgOnError: false,
        },
        iterationModes: [
          {
            mode: 'forward',
            limitTests: 100,
          },
          {
            mode: 'random',
            limitTests: 10000,
          },
          {
            mode: 'backward',
            limitTests: 100,
          },
        ],
        saveErrorVariants: {
          dir: 'tmp/test/TaskRepeated/variants',
          attemptsPerVariant: 10,
          useToFindBestError: false,
        },
      },
    )
  })
})
