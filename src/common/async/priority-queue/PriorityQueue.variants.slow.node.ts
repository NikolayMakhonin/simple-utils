/**
 * Logging: disabled by default, enabled only on error (test re-runs with log: true)
 *
 * General format:
 * - Log entries: bracket-path style with [test] prefix
 *
 * Entity naming:
 * - action-N - Nth action (0-indexed), where N is the action id
 *
 * Actions:
 * - Actions - the list of the generated actions with all parameters; actions with the same addTime are added to the
 *   queue in the order of this list
 * - added - action added to queue after addTime delay
 * - started - function of the action started
 * - ended - promise of the action settled
 *
 * Parameters:
 * - id - action identifier
 * - priority - the number of the priority, the smallest starts first, or null for no priority
 * - addTime - milliseconds from the start of the test until the action is added to the queue
 * - readyToRunTime - milliseconds from addTime until setReadyToRun(true) of runTask, or null for an action added by run
 * - abortTime - milliseconds from addTime until its signal aborts, or null for no abort
 * - duration - milliseconds that its function runs, or 0 for a synchronous function
 * - throwError - whether the function throws TEST_ERROR at its end
 * - time - mock time from the start of the test
 * - result - action id, or message of the error, TEST_ERROR or TEST_ABORT with the action id
 *
 * Example trace:
 * [test] Actions: [{id: 0, priority: 1, addTime: 0, ...}, {id: 1, priority: null, addTime: 2, ...}]
 * [test][action-0] added; time: 0
 * [test][action-0] started; time: 0
 * [test][action-0] ended; time: 0; result: 0
 * [test][action-1] added; time: 2
 * [test][action-1] started; time: 2
 * [test][action-1] ended; time: 5; result: TEST_ABORT: 1
 */
import { describe, it, assert } from 'vitest'
import { PriorityQueue } from './PriorityQueue'
import { priorityCreate } from 'src/common/async/priority/Priority'
import { createTestVariants } from '@flemist/test-variants'
import {
  AbortControllerFast,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { ClockMock } from 'src/common/time/clock'
import { ClockTimeMock } from 'src/common/time/clock-time'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import {
  arrayShuffle,
  getRandomSeed,
  Random,
  randomBoolean,
  randomInt,
} from 'src/common/random'
import { formatAny, type FormatAnyOptions } from 'src/common/string'
import { deepEqualJsonLike } from 'src/common/object'
import type { PromiseOrValue } from 'src/common/types/common'

function formatObject(obj: unknown, options?: null | FormatAnyOptions): string {
  return formatAny(obj, {
    maxDepth: 10,
    maxItems: 50,
    ...options,
  })
}

export type TestVariantsArgs = {
  seed: number

  actionsCount: number
  readyToRunTimeMax: number | null
  abortTimeMax: number | null
  throwError: boolean
  priorityMax: number | null
  addTimeMax: number
  durationMax: number
}

const testVariants = createTestVariants(async (args: TestVariantsArgs) => {
  const rnd = new Random(args.seed)
  try {
    const context = generateContext({ rnd: rnd.clone(), args, log: false })
    await test({ context })
  } catch (err) {
    try {
      const context = generateContext({ rnd: rnd.clone(), args, log: true })
      await test({ context })
    } catch {
      // The second run only writes the log. It fails with the same error, which is thrown below
    }
    throw err
  }
})

type GenerateContextOptions = {
  rnd: Random
  args: TestVariantsArgs
  log: boolean
}

type Action = {
  id: number
  priority: number | null
  addTime: number
  /** Counts from addTime, as abortTime does */
  readyToRunTime: number | null
  abortTime: number | null
  duration: number
  throwError: boolean
}

function generateContext(options: GenerateContextOptions): TestContext {
  const clock = new ClockMock()
  const actions = generateActions(options)
  return {
    log: options.log,
    queue: new PriorityQueue(),
    clock,
    timeOrigin: clock.time.value(),
    actions,
    actual: { starts: [], ends: [] },
    expected: calcExpectedEvents(actions),
  }
}

function generateActions(options: GenerateContextOptions): Action[] {
  const { rnd, args, log } = options
  const actions: Action[] = []
  for (let i = 0; i < args.actionsCount; i++) {
    const action = generateAction(options, i)
    actions.push(action)
  }
  arrayShuffle(rnd, actions)

  if (log) {
    console.log(`[test] Actions: ${formatObject(actions)}`)
  }

  return actions
}

function generateAction(options: GenerateContextOptions, id: number): Action {
  const { rnd, args } = options

  const priority = randomIntWithNull(rnd, args.priorityMax)
  const addTime = randomInt(rnd, 0, args.addTimeMax + 1)
  const readyToRunTime = randomIntWithNull(rnd, args.readyToRunTimeMax)
  const abortTime = randomIntWithNull(rnd, args.abortTimeMax)
  const duration = randomInt(rnd, 0, args.durationMax + 1)
  const throwError = args.throwError ? randomBoolean(rnd) : false

  return {
    id,
    priority,
    addTime,
    readyToRunTime,
    abortTime,
    duration,
    throwError,
  }
}

function randomIntWithNull(rnd: Random, max: number | null): number | null {
  if (max == null) {
    return null
  }
  if (randomBoolean(rnd)) {
    return null
  }
  return randomInt(rnd, 0, max + 1)
}

/** What the queue did, or what it should do. The times count from the start of the test */
type Events = {
  /** The starts of the functions, in their order */
  starts: { id: number; time: number }[]
  /** The end of each action, at the index of its id. The result is the id, or the message of the error */
  ends: { time: number; result: number | string }[]
}

/** An action that waits in the queue */
type Call = {
  action: Action
  /** An action that runTask has added is not ready before its setReadyToRun(true) */
  isReady: boolean
}

/** The action whose function runs, with the timer that ends this function */
type RunningCall = {
  call: Call
  timer: ReturnType<ClockTimeMock['setTimeout']>
}

/**
 * What the queue should do with the actions, by the timers that runAction sets. Timers that are due at the same time
 * run in the order in which they were set, and the actions that can start after a timer start before the next timer
 * runs, as they do in a browser and in Node.js.
 * Whenever no function runs, the queue starts the ready action with the smallest priority, where null counts as 0. If
 * several of them have this priority, it starts the one that was added first
 */
function calcExpectedEvents(actions: Action[]): Events {
  const events: Events = { starts: [], ends: [] }
  const clockTime = new ClockTimeMock()
  const timeOrigin = clockTime.value()
  /** The actions that wait in the queue, in the order in which they were added */
  const waiting: Call[] = []
  let running: RunningCall | null = null

  function end({ id }: Action, result: number | string) {
    events.ends[id] = { time: clockTime.value() - timeOrigin, result }
  }

  /** An abort ends an action that waits, and the function of an action that runs */
  function abort(call: Call) {
    const index = waiting.indexOf(call)
    if (index >= 0) {
      waiting.splice(index, 1)
    } else if (running?.call === call) {
      clockTime.clearTimeout(running.timer)
      running = null
    } else {
      // The function has ended already, so the abort changes nothing
      return
    }
    end(call.action, `TEST_ABORT: ${call.action.id}`)
  }

  /** Does what runAction does once the addTime of the action has passed */
  function add(action: Action) {
    const { id, readyToRunTime, abortTime } = action
    if (abortTime === 0) {
      end(action, `TEST_ABORT: ${id}`)
      return
    }
    const call: Call = { action, isReady: readyToRunTime == null }
    if (abortTime != null) {
      clockTime.setTimeout(() => {
        abort(call)
      }, abortTime)
    }
    waiting.push(call)
    if (readyToRunTime != null) {
      clockTime.setTimeout(() => {
        call.isReady = true
      }, readyToRunTime)
    }
  }

  /** The ready action with the smallest priority, and among equal priorities the one that was added first */
  function getNextCall(): Call | null {
    let next: Call | null = null
    for (const call of waiting) {
      if (
        call.isReady &&
        (next == null ||
          (call.action.priority ?? 0) < (next.action.priority ?? 0))
      ) {
        next = call
      }
    }
    return next
  }

  /** Runs the function of an action. With a duration, the function ends by a timer, and without it at once */
  function start(call: Call) {
    const { action } = call
    const { id, duration, throwError } = action
    const result = throwError ? `TEST_ERROR: ${id}` : id
    waiting.splice(waiting.indexOf(call), 1)
    events.starts.push({ id, time: clockTime.value() - timeOrigin })
    if (duration === 0) {
      end(action, result)
      return
    }
    const timer = clockTime.setTimeout(() => {
      running = null
      end(action, result)
    }, duration)
    running = { call, timer }
  }

  /** Starts the ready actions one by one, until a function runs that takes time, or no ready action waits */
  function startActions() {
    while (running == null) {
      const call = getNextCall()
      if (call == null) {
        return
      }
      start(call)
    }
  }

  // For an addTime above 0, runAction sets a timer at once. For 0, it sets none, and adds the action right after that
  for (const action of actions) {
    if (action.addTime > 0) {
      clockTime.setTimeout(() => {
        add(action)
      }, action.addTime)
    }
  }
  for (const action of actions) {
    if (action.addTime === 0) {
      add(action)
    }
  }
  startActions()
  while (clockTime.queueSize > 0) {
    clockTime.runNextTimer()
    startActions()
  }
  return events
}

type TestContext = {
  log: boolean
  queue: PriorityQueue
  clock: ClockMock
  /** The value of the clock at the start of the test */
  timeOrigin: number
  /** The test adds each action to the queue at its addTime, those with the same addTime in the order of this list */
  actions: Action[]
  actual: Events
  expected: Events
}

async function runAction(context: TestContext, action: Action): Promise<void> {
  const { log, queue, clock, timeOrigin, actual } = context
  const { id, readyToRunTime, abortTime, duration } = action
  const abortController = abortTime == null ? null : new AbortControllerFast()

  function getTime(): number {
    return clock.time.value() - timeOrigin
  }

  function abort() {
    abortController?.abort(new Error(`TEST_ABORT: ${id}`))
  }

  function end(): number {
    if (action.throwError) {
      throw new Error(`TEST_ERROR: ${id}`)
    }
    return id
  }

  function func(abortSignal?: null | IAbortSignalFast): PromiseOrValue<number> {
    const time = getTime()
    actual.starts.push({ id, time })
    if (log) {
      console.log(`[test][action-${id}] started; time: ${time}`)
    }
    // If this check throws, its error becomes the result of the action, like any error of its function. checkEvents
    // then finds a result that differs from the expected one, and the test fails
    assert.strictEqual(abortSignal, abortController?.signal ?? null)
    return duration === 0
      ? end()
      : delay(duration, abortSignal, clock).then(end)
  }

  await delay(action.addTime, null, clock)
  if (log) {
    console.log(`[test][action-${id}] added; time: ${getTime()}`)
  }

  if (abortTime === 0) {
    abort()
  } else if (abortTime != null) {
    clock.time.setTimeout(abort, abortTime)
  }

  const priority = priorityCreate(action.priority)
  let promise: Promise<number>
  if (readyToRunTime == null) {
    promise = queue.run(func, priority, abortController?.signal)
  } else {
    const task = queue.runTask(func, priority, abortController?.signal)
    clock.time.setTimeout(() => {
      task.setReadyToRun(true)
    }, readyToRunTime)
    promise = task.result
  }

  const result = await promise.catch(
    (error: unknown) => (error as Error).message,
  )
  const time = getTime()
  actual.ends[id] = { time, result }
  if (log) {
    console.log(`[test][action-${id}] ended; time: ${time}; result: ${result}`)
  }
}

function checkEvents({ actions, actual, expected }: TestContext): void {
  if (!deepEqualJsonLike(actual, expected)) {
    assert.deepStrictEqual(
      actual,
      expected,
      `Events actual !== expected:\n${formatObject({ actions, actual, expected })}`,
    )
  }
}

type TestOptions = {
  context: TestContext
}

async function test({ context }: TestOptions): Promise<void> {
  for (const action of context.actions) {
    void runAction(context, action)
  }
  // Waits until the clock has no timers left. An action that has not ended by then would never end, and checkEvents
  // finds that its end is missing
  await waitClockTimeMock(context.clock.time)
  checkEvents(context)
}

describe('PriorityQueue', () => {
  it('variants', async () => {
    await testVariants(
      {
        actionsCount: Array.from({ length: 100 }, (_, i) => i + 1),
        readyToRunTimeMax: [null, ...Array.from({ length: 50 }, (_, i) => i)],
        abortTimeMax: [null, ...Array.from({ length: 50 }, (_, i) => i)],
        throwError: [false, true],
        priorityMax: [null, ...Array.from({ length: 10 }, (_, i) => i)],
        addTimeMax: Array.from({ length: 50 }, (_, i) => i),
        durationMax: Array.from({ length: 50 }, (_, i) => i),
      },
      {
        limitTime: 60 * 1000,
        limitTests: 200_000,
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
          dir: 'tmp/test/PriorityQueue/variants',
          attemptsPerVariant: 10,
          useToFindBestError: true,
        },
      },
    )
  })
})
