/**
 * Compares a throttled task with a simple model of it. A random plan tells which calls come and when, how long each
 * execution takes, and which executions fail.
 *
 * The task and the model each give a list of events, and the two lists have to be equal. If they are not, the test runs once
 * more with the same plan and prints each call and each event of the task when it happens.
 *
 * Events:
 * - execution - the end of a call of the function of the task, with its index
 * - run - the end of a promise of run(), with the index of this call among all calls of the plan
 *
 * All times are in milliseconds from the start of the test.
 *
 * Example trace, with a throttleTime of 5:
 * [test] call 0: {"time":0,"kind":"run","runOptions":null}
 * [test] call 1: {"time":3,"kind":"skipDelay","runOptions":null}
 * [test] call 2: {"time":7,"kind":"run","runOptions":null}
 * [test] execution 0 from 3 to 8
 * [test] execution 1 from 13 to 17
 * [test] run 0 resolves with 1
 * [test] run 2 resolves with 1
 */
import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { describe, it } from 'vitest'
import { createTestVariants } from '@flemist/test-variants'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { EMPTY_FUNC } from 'src/common/constants'
import { LogLevel } from 'src/common/debug'
import {
  getRandomSeed,
  Random,
  randomBoolean,
  randomInt,
  randomItem,
} from 'src/common/random'
import { ClockMock } from 'src/common/time/clock'
import {
  createTaskThrottled,
  type CreateTaskThrottledResult,
  type TaskRunOptionsThrottled,
} from './TaskThrottled'

// The values of the options throttleTime and throttleTimeMax. Null stands for an option that is left out
const THROTTLE_TIMES = [null, 0, 1, 5, 10]
const THROTTLE_TIMES_MAX = [null, 0, 1, 10, 20]

export type TestVariantsArgs = {
  seed: number
  throttleTime: null | number
  throttleTimeMax: null | number
  executionDurationMax: number
  callsCountMax: number
  callIntervalMax: number
  errorProbability: number
  /** How often a call is another one than run() */
  otherCallProbability: number
  /** Whether the calls of run() pass options of their own */
  hasRunOptions: boolean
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

/** The calls that a plan can make. The real task and the model of it both take them */
interface ITaskCalls {
  run(options: null | TaskRunOptionsThrottled, callIndex: number): void
  /** Other code runs the wrapped task itself */
  runOther(): void
  skipDelay(): void
  skipRerun(): void
  abort(): void
}

type Call = {
  time: number
  kind: keyof ITaskCalls
  /** What a call of run() passes */
  runOptions: null | TaskRunOptionsThrottled
}

function makeCall(
  task: ITaskCalls,
  { kind, runOptions }: Call,
  callIndex: number,
): void {
  if (kind === 'run') {
    task.run(runOptions, callIndex)
  } else {
    task[kind]()
  }
}

type ExecutionPlanned = {
  duration: number
  isFailed: boolean
}

type Plan = {
  /** In the order of their times. No two of them come at the same time */
  calls: Call[]
  /** As many as there are calls, because each call leads to one execution at most */
  executions: ExecutionPlanned[]
}

function generatePlan(rnd: Random, args: TestVariantsArgs): Plan {
  const callsCount = randomInt(rnd, 0, args.callsCountMax + 1)
  const calls: Call[] = []
  const executions: ExecutionPlanned[] = []
  let time = 0
  for (let i = 0; i < callsCount; i++) {
    calls.push({
      time,
      kind: generateCallKind(rnd, args),
      runOptions: generateRunOptions(rnd, args),
    })
    executions.push({
      duration: randomInt(rnd, 0, args.executionDurationMax + 1),
      isFailed: randomBoolean(rnd, args.errorProbability),
    })
    time += randomInt(rnd, 1, args.callIntervalMax + 1)
  }
  return { calls, executions }
}

function generateCallKind(rnd: Random, args: TestVariantsArgs): Call['kind'] {
  return randomBoolean(rnd, args.otherCallProbability)
    ? randomItem(rnd, ['runOther', 'skipDelay', 'skipRerun', 'abort'])
    : 'run'
}

function generateRunOptions(
  rnd: Random,
  args: TestVariantsArgs,
): null | TaskRunOptionsThrottled {
  return args.hasRunOptions
    ? {
        throttleTime: randomItem(rnd, THROTTLE_TIMES),
        throttleTimeMax: randomItem(rnd, THROTTLE_TIMES_MAX),
        immediate: randomBoolean(rnd, 0.2),
      }
    : null
}

/** An execution and a run that end at the same time have no fixed order, so each kind of events has a list of its own */
type Events = {
  executions: string[]
  runs: string[]
}

function formatExecution(
  index: number,
  start: number,
  end: number,
  isAborted: boolean,
): string {
  return `execution ${index} from ${start} to ${end}${isAborted ? ', aborted' : ''}`
}

function formatRun(callIndex: number, outcome: string): string {
  return `run ${callIndex} ${outcome}`
}

function formatOutcomeOfResult(executionIndex: number): string {
  return `resolves with ${executionIndex}`
}

function formatOutcomeOfError(error: unknown): string {
  return `rejects with ${String(error)}`
}

function createFailure(executionIndex: number): Error {
  return new Error(`execution ${executionIndex} fails`)
}

function createAbortReason(time: number): Error {
  return new Error(`abort at ${time}`)
}

/** A real throttled task, whose executions go as the plan says */
class TaskReal implements ITaskCalls {
  readonly clock = new ClockMock()
  readonly events: Events = { executions: [], runs: [] }
  readonly #timeStart = this.clock.time.value()
  readonly #plan: Plan
  readonly #isLogEnabled: boolean
  readonly #tasks: CreateTaskThrottledResult<null, number>
  #executionsCount = 0

  constructor(plan: Plan, args: TestVariantsArgs, isLogEnabled: boolean) {
    this.#plan = plan
    this.#isLogEnabled = isLogEnabled
    this.#tasks = createTaskThrottled<null, number>(
      (_, { abortSignal }) => this.#execute(abortSignal),
      null,
      {
        clock: this.clock,
        logLevel: LogLevel.none,
        throttleTime: args.throttleTime,
        throttleTimeMax: args.throttleTimeMax,
      },
    )
  }

  get #time(): number {
    return this.clock.time.value() - this.#timeStart
  }

  log(message: string): void {
    if (this.#isLogEnabled) {
      console.log(`[test] ${message}`)
    }
  }

  async #execute(abortSignal: IAbortSignalFast): Promise<number> {
    const index = this.#executionsCount
    this.#executionsCount++
    const start = this.#time
    const { duration, isFailed } = this.#plan.executions[index]
    await delay(duration, abortSignal, this.clock).catch(EMPTY_FUNC)
    const event = formatExecution(index, start, this.#time, abortSignal.aborted)
    this.events.executions.push(event)
    this.log(event)
    abortSignal.throwIfAborted()
    if (isFailed) {
      throw createFailure(index)
    }
    return index
  }

  #addRun(callIndex: number, outcome: string): void {
    const event = formatRun(callIndex, outcome)
    this.events.runs.push(event)
    this.log(event)
  }

  run(options: null | TaskRunOptionsThrottled, callIndex: number): void {
    void this.#tasks.throttled.run(options).then(
      result => {
        this.#addRun(callIndex, formatOutcomeOfResult(result))
      },
      (error: unknown) => {
        this.#addRun(callIndex, formatOutcomeOfError(error))
      },
    )
  }

  runOther(): void {
    void this.#tasks.rerun.run()
  }

  skipDelay(): void {
    this.#tasks.throttled.skipDelay()
  }

  skipRerun(): void {
    this.#tasks.throttled.skipRerun()
  }

  abort(): void {
    this.#tasks.throttled.abort(createAbortReason(this.#time))
  }
}

async function test(
  args: TestVariantsArgs,
  isLogEnabled: boolean,
): Promise<void> {
  const plan = generatePlan(new Random(args.seed), args)
  const task = new TaskReal(plan, args, isLogEnabled)
  plan.calls.forEach((call, index) => {
    task.clock.time.setTimeout(() => {
      task.log(`call ${index}: ${JSON.stringify(call)}`)
      makeCall(task, call, index)
    }, call.time)
  })
  await waitClockTimeMock(task.clock.time)
  checkEvents(task.events, new TaskModel(plan, args).getEvents())
}

function checkEvents(actual: Events, expected: Events): void {
  const actualText = [...actual.executions, ...actual.runs].join('\n')
  const expectedText = [...expected.executions, ...expected.runs].join('\n')
  if (actualText !== expectedText) {
    throw new Error(
      `the events differ\nactual:\n${actualText}\nexpected:\n${expectedText}\n`,
    )
  }
}

/** The calls of run() that wait for the same execution */
type RunsWaiting = {
  timeFirst: number
  timeLast: number
  throttleTime: number
  throttleTimeMax: number
}

type ExecutionStarted = {
  index: number
  start: number
  end: number
  /** Whether the throttled task has started it. Otherwise, other code has run the wrapped task */
  isOwn: boolean
  /** Whether other code has run the wrapped task meanwhile, so that one more execution follows at once */
  hasRerun: boolean
}

/** The model of the task. It goes from one event to the next, without promises and timers */
class TaskModel implements ITaskCalls {
  readonly #plan: Plan
  readonly #args: TestVariantsArgs
  readonly #events: Events = { executions: [], runs: [] }
  #time = 0
  #waiting: null | RunsWaiting = null
  #execution: null | ExecutionStarted = null
  #executionsCount = 0
  #timeLastEnd = -Infinity
  // The indexes of the calls that wait for the end of the run in progress. It is empty while there is none
  #callsPending: number[] = []
  // Whether the run has started an execution, and the outcome of the last one that has ended
  #hasExecuted = false
  #outcome = ''

  constructor(plan: Plan, args: TestVariantsArgs) {
    this.#plan = plan
    this.#args = args
  }

  getEvents(): Events {
    this.#plan.calls.forEach((call, index) => {
      this.#goTo(call.time)
      makeCall(this, call, index)
    })
    this.#goTo(Infinity)
    return this.#events
  }

  /** Lets everything happen that is due before a time. A call at this time comes before all other things that are due then */
  #goTo(time: number): void {
    while (this.#timeNext < time) {
      this.#time = this.#timeNext
      if (this.#execution) {
        this.#end(this.#execution)
      } else {
        this.#waiting = null
        this.#hasExecuted = true
        this.#start(true)
      }
    }
    this.#time = time
  }

  /** When the execution in progress ends. If there is none, when the next one of the throttled task starts */
  get #timeNext(): number {
    if (this.#execution) {
      return this.#execution.end
    }
    if (!this.#waiting) {
      return Infinity
    }
    const { timeFirst, timeLast, throttleTime, throttleTimeMax } = this.#waiting
    const timeDue = Math.min(
      Math.max(timeLast, this.#timeLastEnd) + throttleTime,
      Math.max(timeFirst, this.#timeLastEnd) + throttleTimeMax,
    )
    return Math.max(timeDue, this.#time)
  }

  #start(isOwn: boolean): void {
    const index = this.#executionsCount
    this.#executionsCount++
    this.#execution = {
      index,
      start: this.#time,
      end: this.#time + this.#plan.executions[index].duration,
      isOwn,
      hasRerun: false,
    }
  }

  #end({ index, start, isOwn, hasRerun }: ExecutionStarted): void {
    this.#events.executions.push(
      formatExecution(index, start, this.#time, false),
    )
    if (hasRerun) {
      this.#start(isOwn)
      return
    }
    this.#execution = null
    this.#timeLastEnd = this.#time
    if (isOwn) {
      this.#outcome = this.#plan.executions[index].isFailed
        ? formatOutcomeOfError(createFailure(index))
        : formatOutcomeOfResult(index)
      if (!this.#waiting) {
        this.#endRun(this.#outcome)
      }
    }
  }

  #endRun(outcome: string): void {
    this.#callsPending.forEach(callIndex => {
      this.#events.runs.push(formatRun(callIndex, outcome))
    })
    this.#callsPending = []
  }

  runOther(): void {
    if (this.#execution) {
      this.#execution.hasRerun = true
    } else {
      this.#start(false)
    }
  }

  skipDelay(): void {
    if (this.#waiting) {
      this.#waiting.throttleTime = 0
    }
  }

  run(options: null | TaskRunOptionsThrottled, callIndex: number): void {
    if (this.#callsPending.length === 0) {
      this.#hasExecuted = false
    }
    this.#callsPending.push(callIndex)
    const { throttleTime, throttleTimeMax } = getThrottleTimes(
      options,
      this.#args,
    )
    const waiting = this.#waiting
    this.#waiting = {
      timeFirst: waiting?.timeFirst ?? this.#time,
      timeLast: this.#time,
      throttleTime: Math.min(waiting?.throttleTime ?? Infinity, throttleTime),
      throttleTimeMax,
    }
  }

  skipRerun(): void {
    if (this.#execution) {
      this.#execution.hasRerun = false
    }
    // The first execution of a run is no rerun
    if (this.#waiting && this.#hasExecuted) {
      this.#waiting = null
      if (!this.#execution?.isOwn) {
        this.#endRun(this.#outcome)
      }
    }
  }

  abort(): void {
    if (this.#execution) {
      const { index, start } = this.#execution
      this.#events.executions.push(
        formatExecution(index, start, this.#time, true),
      )
      this.#execution = null
      this.#timeLastEnd = this.#time
    }
    this.#waiting = null
    this.#endRun(formatOutcomeOfError(createAbortReason(this.#time)))
  }
}

/** Gives the times that count for one call of run(). A missing option of the call has its value from the options of the task */
function getThrottleTimes(
  runOptions: null | TaskRunOptionsThrottled,
  args: TestVariantsArgs,
) {
  return {
    throttleTime: runOptions?.immediate
      ? 0
      : (runOptions?.throttleTime ?? args.throttleTime ?? 0),
    throttleTimeMax:
      runOptions?.throttleTimeMax ?? args.throttleTimeMax ?? Infinity,
  }
}

describe('TaskThrottled', () => {
  it('variants', async () => {
    await testVariants(
      {
        throttleTime: THROTTLE_TIMES,
        throttleTimeMax: THROTTLE_TIMES_MAX,
        executionDurationMax: [0, 1, 5, 20],
        callsCountMax: [1, 2, 3, 5, 10, 20],
        callIntervalMax: [1, 3, 10, 30],
        errorProbability: [0, 0.2],
        otherCallProbability: [0, 0.4],
        hasRunOptions: [false, true],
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
          dir: 'tmp/test/TaskThrottled/variants',
          attemptsPerVariant: 10,
          useToFindBestError: false,
        },
      },
    )
  })
})
