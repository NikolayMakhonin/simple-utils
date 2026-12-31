/**
 * Compares withRetry and the strategy of repeatStrategyRetry with a simple model of them. A random plan tells the options
 * of the strategy, how many calls of func fail before the first success, how long each call takes, and when an abort comes.
 *
 * The code and the model each give a list of events, and the two lists have to be equal. If they are not, the test runs once
 * more with the same plan and prints each event of the code when it happens.
 *
 * All times are in milliseconds from the start of the test.
 *
 * Example trace after the line with the plan. Here the first two calls fail and take 6 and 1 ms, the first delay is 7 ms, and
 * maxRetries is 1:
 * [test] call 0 at 0
 * [test] call 1 at 13
 * [test] rejects with Error: call 1 fails at 14
 */
import { AbortControllerFast } from '@flemist/abort-controller-fast'
import { describe, it } from 'vitest'
import { createTestVariants } from '@flemist/test-variants'
import { delay } from 'src/common/async/wait/delay'
import { waitClockTimeMock } from 'src/common/async/wait/waitClockTimeMock'
import { LogLevel } from 'src/common/debug'
import {
  getRandomSeed,
  Random,
  randomBoolean,
  randomFloat,
  randomInt,
} from 'src/common/random'
import {
  repeatStrategyRetry,
  type RetryDelaysExponential,
} from 'src/common/task/repeatStrategyRetry'
import { ClockMock } from 'src/common/time/clock'
import { withRetry } from './withRetry'

export type TestVariantsArgs = {
  seed: number
  /** With 0, the strategy gets no maxRetries */
  maxRetriesMax: number
  /** With 0, the strategy gets no maxTotalTime */
  maxTotalTimeMax: number
  /** With null, the plan chooses one of the two */
  delaysMode: 'array' | 'exponential' | null
  failCountMax: number
  useAbort: boolean
  useJitter: boolean
  callDurationMax: number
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

type Plan = {
  /** How many calls fail. The call after them succeeds */
  failCount: number
  maxRetries: null | number
  maxTotalTime: null | number
  delays: number[] | RetryDelaysExponential
  jitter: null | number
  /** The index of the call at which the abort comes */
  abortCallIndex: null | number
  /** Whether the abort comes in the pause after this call. Otherwise, it comes at the start of the call */
  isAbortInPause: boolean
  /** What Math.random() gives */
  randomValue: number
  callDurations: number[]
}

/** The saved plans replay by their seeds. So a new part of a plan has to draw its random numbers after all others */
function generatePlan(rnd: Random, args: TestVariantsArgs): Plan {
  const failCount = randomInt(rnd, 0, args.failCountMax + 1)
  const plan = {
    failCount,
    maxRetries:
      args.maxRetriesMax > 0 ? randomInt(rnd, 0, args.maxRetriesMax + 1) : null,
    maxTotalTime:
      args.maxTotalTimeMax > 0
        ? randomInt(rnd, 1, args.maxTotalTimeMax + 1)
        : null,
    delays:
      generateDelaysMode(rnd, args) === 'array'
        ? generateDelaysArray(rnd)
        : generateDelaysExponential(rnd),
    jitter: args.useJitter ? 1 + randomInt(rnd, 1, 4) / 2 : null,
    abortCallIndex:
      args.useAbort && failCount > 0 ? randomInt(rnd, 0, failCount) : null,
    isAbortInPause: randomBoolean(rnd),
    randomValue: randomFloat(rnd, 0, 1),
  }
  const callDurations: number[] = []
  for (let i = 0; i <= failCount; i++) {
    callDurations.push(randomInt(rnd, 0, args.callDurationMax + 1))
  }
  return { ...plan, callDurations }
}

function generateDelaysMode(rnd: Random, args: TestVariantsArgs) {
  return args.delaysMode ?? (randomBoolean(rnd) ? 'array' : 'exponential')
}

function generateDelaysArray(rnd: Random): number[] {
  const count = randomInt(rnd, 1, 5)
  const delays: number[] = []
  for (let i = 0; i < count; i++) {
    delays.push(randomInt(rnd, 1, 50))
  }
  return delays
}

function generateDelaysExponential(rnd: Random): RetryDelaysExponential {
  const min = randomInt(rnd, 1, 20)
  return {
    min,
    max: randomInt(rnd, min * 2, min * 10 + 1),
    mult: randomInt(rnd, 2, 4),
  }
}

const ABORT_REASON = new Error('the abort reason')

function createFailure(callIndex: number): Error {
  return new Error(`call ${callIndex} fails`)
}

function formatCall(callIndex: number, time: number): string {
  return `call ${callIndex} at ${time}`
}

/** @param outcome The index of the call that has succeeded, or the error with which the promise rejects */
function formatOutcome(outcome: unknown): string {
  return `${outcome instanceof Error ? 'rejects' : 'resolves'} with ${String(outcome)}`
}

/** Runs withRetry as the plan says, and gives the calls of func and the end of the promise */
async function getEvents(plan: Plan, isLogEnabled: boolean): Promise<string[]> {
  const { failCount, abortCallIndex, isAbortInPause, callDurations } = plan
  const clock = new ClockMock()
  const timeStart = clock.time.value()
  const abortController = new AbortControllerFast()
  const events: string[] = []
  let callsCount = 0

  function getTime(): number {
    return clock.time.value() - timeStart
  }

  function addEvent(event: string): void {
    events.push(event)
    if (isLogEnabled) {
      console.log(`[test] ${event}`)
    }
  }

  async function func(): Promise<number> {
    const index = callsCount
    callsCount++
    addEvent(formatCall(index, getTime()))
    const isAborted = index === abortCallIndex
    if (isAborted && !isAbortInPause) {
      abortController.abort(ABORT_REASON)
    }
    await delay(callDurations[index], null, clock)
    if (isAborted && isAbortInPause) {
      // The pause after the call takes more than 0 ms
      clock.time.setTimeout(() => {
        abortController.abort(ABORT_REASON)
      }, 0)
    }
    if (index < failCount) {
      throw createFailure(index)
    }
    return index
  }

  function onEnd(outcome: unknown): void {
    addEvent(`${formatOutcome(outcome)} at ${getTime()}`)
  }

  const promise = withRetry({
    func,
    repeatStrategy: repeatStrategyRetry(plan),
    abortSignal: abortController.signal,
    clock,
    logLevel: LogLevel.none,
  }).then(onEnd, onEnd)
  await waitClockTimeMock(clock.time, promise)
  return events
}

async function test(
  args: TestVariantsArgs,
  isLogEnabled: boolean,
): Promise<void> {
  const plan = generatePlan(new Random(args.seed), args)
  if (isLogEnabled) {
    console.log(`[test] plan: ${JSON.stringify(plan)}`)
  }
  const randomRestore = randomReplace(plan.randomValue)
  try {
    const actual = (await getEvents(plan, isLogEnabled)).join('\n')
    const expected = getEventsExpected(plan).join('\n')
    if (actual !== expected) {
      throw new Error(
        `the events differ\nactual:\n${actual}\nexpected:\n${expected}\n`,
      )
    }
  } finally {
    randomRestore()
  }
}

/** Makes Math.random() give one value, and returns the function that undoes this */
function randomReplace(value: number): () => void {
  // Not by vi.spyOn(), because vitest keeps each spy. With one for each plan, the test took 2 GB of memory in a minute
  const mathRandom = Math.random
  Math.random = () => value
  return () => {
    Math.random = mathRandom
  }
}

/** The model: the same steps in a loop, without promises and timers */
function getEventsExpected(plan: Plan): string[] {
  const events: string[] = []
  // Sums of times with a jitter are not exact. So the model adds them as the mock clock does, which starts at this time
  const timeStart = new ClockMock().time.value()
  let time = timeStart
  for (let i = 0; ; i++) {
    events.push(formatCall(i, time - timeStart))
    time += plan.callDurations[i]
    const retryDelay = getRetryDelay(plan, i)
    const outcome = getOutcome(plan, i, time + retryDelay - timeStart)
    if (outcome != null) {
      return [...events, `${outcome} at ${time - timeStart}`]
    }
    time += retryDelay
  }
}

/**
 * Gives how the promise ends after a call, or null if a retry follows
 * @param timeRetry When the retry would start
 */
function getOutcome(
  { failCount, maxRetries, maxTotalTime, abortCallIndex, isAbortInPause }: Plan,
  callIndex: number,
  timeRetry: number,
): null | string {
  const isAborted = callIndex === abortCallIndex
  if (isAborted && !isAbortInPause) {
    return formatOutcome(ABORT_REASON)
  }
  if (callIndex === failCount) {
    return formatOutcome(callIndex)
  }
  if (
    callIndex >= (maxRetries ?? Infinity) ||
    timeRetry > (maxTotalTime ?? Infinity)
  ) {
    return formatOutcome(createFailure(callIndex))
  }
  return isAborted ? formatOutcome(ABORT_REASON) : null
}

function getRetryDelay(
  { delays, jitter, randomValue }: Plan,
  retryIndex: number,
): number {
  const delayExact = Array.isArray(delays)
    ? delays[Math.min(retryIndex, delays.length - 1)]
    : Math.min(delays.min * (delays.mult ?? 2) ** retryIndex, delays.max)
  if (jitter == null) {
    return delayExact
  }
  const min = delayExact / jitter
  return min + randomValue * (delayExact * jitter - min)
}

describe('withRetry', () => {
  it('variants', async () => {
    await testVariants(
      {
        maxRetriesMax: Array.from({ length: 11 }, (_, i) => i),
        maxTotalTimeMax: Array.from({ length: 500 }, (_, i) => i),
        delaysMode: [null, 'array', 'exponential'],
        failCountMax: Array.from({ length: 11 }, (_, i) => i),
        useAbort: [false, true],
        useJitter: [false, true],
        callDurationMax: [0, 1, 10, 50],
      },
      {
        limitTime: 60 * 1000,
        parallel: 1,
        cycles: 1e9,
        getSeed: () => getRandomSeed(),
        timeout: 1000,
        findBestError: {
          limitArgOnError: true,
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
          dir: 'tmp/test/withRetry/variants',
          attemptsPerVariant: 10,
          useToFindBestError: false,
        },
      },
    )
  })
})
