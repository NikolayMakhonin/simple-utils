/**
 * Makes one operation of a storage, of a converter, or of another option of a Cache fail once during a call of
 * getOrCreate, for each operation and in each state of the key. The test checks:
 * - Once func has run, the call gives its result. Before that, it gives the kept result or throws the failure
 * - No failure is hidden. The call throws it, or the console gets it in a warning
 * - The next calls work as if nothing had failed, and never give a result that is older than the last one that a call gave
 */
import { afterEach, assert, describe, expect, it, vi } from 'vitest'
import { createTestVariants } from '@flemist/test-variants'
import type { ConverterAsync } from 'src/common/converter'
import { ClockMock } from 'src/common/time/clock'
import type { PromiseOrValue } from 'src/common/types/common'
import { Cache } from './Cache'
import { MemoryStorage } from './MemoryStorage'
import type { CacheStat, ICache, IStorageDb } from './types'

const OPERATIONS = [
  'converterInput',
  'converterValue.to',
  'converterValue.from',
  'converterError.to',
  'converterError.from',
  'converterStat.to',
  'converterStat.from',
  'value.get',
  'value.set',
  'value.delete',
  'error.get',
  'error.set',
  'error.delete',
  'stat.get',
  'stat.set',
  'stat.delete',
  'stat.getEntries',
  'getSize.value',
  'getSize.error',
  'getSize.stat',
  'isExpired',
] as const

type Operation = (typeof OPERATIONS)[number]

type TestVariantsArgs = {
  /** What the storages have for the key a at the start */
  stored: 'nothing' | 'value' | 'error'
  /** Why the cache cannot give it */
  defect: 'none' | 'expired' | 'unreadable' | 'stat unreadable'
  /** Whether the cache has a storage for errors */
  hasErrorStorage: boolean
  /** Whether the cache has a limit, for which it has to evict another key */
  hasTotalSize: boolean
  isFuncFailing: boolean
  operation: null | Operation
  /** The number of calls of the operation before the one that fails */
  callsBefore: number
  /** Whether the operation has already changed its storage when it fails */
  isEffective: boolean
  /** Whether the storages and the converters give promises. A failure is a rejection then, and a throw otherwise */
  isAsync: boolean
}

async function test(args: TestVariantsArgs): Promise<void> {
  const consoleWarn = vi.spyOn(console, 'warn').mockReturnValue()
  consoleWarn.mockClear()
  const context = createContext(args)
  const { cache } = context

  const first = await runCall(cache, RESULT_FIRST, args.isFuncFailing)
  context.endFailures()
  if (args.operation != null && !context.hasFailed()) {
    // The operation has fewer calls in this state, so the variant repeats the one without a failure
    return
  }
  checkOutcome('first', first, getAllowedFirst(context))
  const isReported =
    first.result === FAILURE ||
    consoleWarn.mock.calls.some(o => o.at(-1) === FAILURE)
  assert(
    isReported === context.hasFailed(),
    'the first call should throw the failure, or the console should get it',
  )

  const second = await runCall(cache, RESULT_SECOND, false)
  checkOutcome('second', second, getAllowedSecond(context, first))

  const third = await runCall(cache, RESULT_THIRD, false)
  checkOutcome('third', third, [{ ...second, hasRun: false }])
  checkStorages(context, third)
}

/** What the call that meets the failure can give */
function getAllowedFirst({ args, kept, hasFailed }: Context): Outcome[] {
  const isError = args.isFuncFailing
  const created = { result: RESULT_FIRST, isError, hasRun: true }
  if (!hasFailed()) {
    return [kept ?? created]
  }
  if (args.operation?.endsWith('.from')) {
    // Data that a converter cannot read counts as absent
    return [created]
  }
  const thrown = { result: FAILURE, isError: true, hasRun: false }
  return kept ? [created, thrown, kept] : [created, thrown]
}

/** What the call after the failure can give */
function getAllowedSecond(
  { args, kept, hasFailed }: Context,
  first: Outcome,
): Outcome[] {
  const created = { result: RESULT_SECOND, isError: false, hasRun: true }
  if (!first.hasRun) {
    return [kept ?? created]
  }
  if (first.isError && !args.hasErrorStorage) {
    return [created]
  }
  const keptFirst = { ...first, hasRun: false }
  return hasFailed() ? [keptFirst, created] : [keptFirst]
}

const operationsFailed = new Set<Operation>()

// They are created once, because the stack of an Error takes much of the time of a variant
const FAILURE = new Error('the failure of the operation')
const RESULT_OLD = new Error('the old result')
const RESULT_OTHER = new Error('the other result')
const RESULT_FIRST = new Error('the first result')
const RESULT_SECOND = new Error('the second result')
const RESULT_THIRD = new Error('the third result')

const DATE_EXPIRED = -1
/** The size of each result that the storages have before the first call. Two of them fit into SIZE_MAX */
const SIZE_OLD = 5
/** The size of each new result. It does not fit beside an old one */
const SIZE_NEW = 6
const SIZE_MAX = 10

/** The stored form of a value, an error, or a stat. Null is damaged data, for which a converter throws */
type Stored<T> = null | { data: T }

/** Creates storages in the state that args names. They can have a result for the key a, and always have one for another */
function createStorages({ stored, defect }: TestVariantsArgs) {
  const storages = {
    value: new MemoryStorage<string, Stored<Error>>(),
    error: new MemoryStorage<string, Stored<Error>>(),
    stat: new MemoryStorage<string, Stored<CacheStat>>(),
  }
  storages.value.set('other', { data: RESULT_OTHER })
  storages.stat.set('other', {
    data: { dateModified: 0, dateUsed: -2, size: SIZE_OLD },
  })
  if (stored !== 'nothing') {
    const data = { data: RESULT_OLD }
    const stat = {
      data: {
        dateModified: defect === 'expired' ? DATE_EXPIRED : 0,
        dateUsed: -1,
        size: SIZE_OLD,
        hasError: stored === 'error',
      },
    }
    storages[stored].set('a', defect === 'unreadable' ? null : data)
    storages.stat.set('a', defect === 'stat unreadable' ? null : stat)
  }
  return storages
}

/** Gives what the cache can give for the key a without a run of func at the start of the test, or null */
function getKept({
  stored,
  defect,
  hasErrorStorage,
}: TestVariantsArgs): Outcome | null {
  const isReadable =
    stored === 'value' || (stored === 'error' && hasErrorStorage)
  return isReadable && defect === 'none'
    ? { result: RESULT_OLD, isError: stored === 'error', hasRun: false }
    : null
}

type Context = ReturnType<typeof createContext>

/** Creates a cache one operation of which fails once, unless endFailures is called before */
function createContext(args: TestVariantsArgs) {
  const { operation, hasErrorStorage, hasTotalSize } = args
  const storages = createStorages(args)

  let isArmed = true
  let callsCount = 0
  let hasFailed = false

  /** Runs func, which does the work of an operation of the cache, or fails if args chooses this call */
  function runOperation<Result>(name: string, func: () => Result): Result {
    if (!isArmed || name !== operation) {
      return func()
    }
    callsCount++
    if (callsCount !== args.callsBefore + 1) {
      return func()
    }
    if (args.isEffective) {
      func()
    }
    hasFailed = true
    operationsFailed.add(operation)
    throw FAILURE
  }

  /** Like runOperation, but it gives a promise if args.isAsync is true */
  function runOperationAsync<Result>(
    name: string,
    func: () => Result,
  ): PromiseOrValue<Result> {
    return args.isAsync
      ? Promise.resolve().then(() => runOperation(name, func))
      : runOperation(name, func)
  }

  function createStorage<Value>(
    name: string,
    storage: MemoryStorage<string, Value>,
  ): IStorageDb<string, Value> {
    return {
      set: (key, value) =>
        runOperationAsync(`${name}.set`, () => {
          storage.set(key, value)
        }),
      get: key => runOperationAsync(`${name}.get`, () => storage.get(key)),
      delete: key =>
        runOperationAsync(`${name}.delete`, () => {
          storage.delete(key)
        }),
      getKeys: () => storage.getKeys(),
      getEntries: () =>
        runOperationAsync(`${name}.getEntries`, () => storage.getEntries()),
    }
  }

  function createConverter<T>(name: string): ConverterAsync<T, Stored<T>> {
    return {
      to: data => runOperationAsync(`${name}.to`, () => ({ data })),
      from: stored =>
        runOperationAsync(`${name}.from`, () => {
          if (stored == null) {
            throw new Error('the stored data is damaged')
          }
          return stored.data
        }),
    }
  }

  const cache = new Cache({
    storages: {
      value: createStorage('value', storages.value),
      error: hasErrorStorage ? createStorage('error', storages.error) : null,
      stat: createStorage('stat', storages.stat),
    },
    converterInput: (input: string) =>
      runOperationAsync('converterInput', () => input),
    converterValue: createConverter<Error>('converterValue'),
    converterError: createConverter<unknown>('converterError'),
    converterStat: createConverter<CacheStat>('converterStat'),
    totalSize: hasTotalSize ? [0, SIZE_MAX] : null,
    getSize: {
      value: () => runOperation('getSize.value', () => SIZE_NEW),
      error: () => runOperation('getSize.error', () => SIZE_NEW),
      stat: () => runOperation('getSize.stat', () => 0),
    },
    isExpired: ({ dateModified }) =>
      runOperation('isExpired', () => dateModified === DATE_EXPIRED),
    clock: new ClockMock(),
  })

  return {
    args,
    cache,
    storages,
    kept: getKept(args),
    hasFailed: () => hasFailed,
    endFailures(): void {
      isArmed = false
    },
  }
}

/** Checks that the storages hold exactly the given result for the key a, and that all results respect totalSize */
function checkStorages(context: Context, { result, isError }: Outcome): void {
  const { args, storages } = context
  assert.strictEqual(
    storages.value.get('a')?.data,
    isError ? undefined : result,
    'the stored value',
  )
  if (args.hasErrorStorage) {
    assert.strictEqual(
      storages.error.get('a')?.data,
      isError ? result : undefined,
      'the stored error',
    )
  }
  assert.strictEqual(
    Boolean(storages.stat.get('a')?.data.hasError),
    isError,
    'hasError of the stored stat',
  )
  if (args.hasTotalSize) {
    checkTotalSize(context, result)
  }
}

function checkTotalSize(context: Context, result: unknown): void {
  const { args, storages, hasFailed } = context
  if (hasFailed() && args.operation === 'converterStat.from') {
    // A result whose stat could not be read does not count, as the comment of the option converterStat says
    return
  }
  // The sizes of the results themselves, because a result that lost its stat takes room too
  let totalSize = result === RESULT_OLD ? SIZE_OLD : SIZE_NEW
  if (storages.value.get('other') !== undefined) {
    totalSize += SIZE_OLD
  }
  assert.isAtMost(totalSize, SIZE_MAX, 'the total size')
}

/** What a call of getOrCreate gives or throws, and whether its func has run */
type Outcome = { result: unknown; isError: boolean; hasRun: boolean }

async function runCall(
  cache: ICache<string, Error>,
  result: Error,
  isFuncFailing: boolean,
): Promise<Outcome> {
  const outcome: Outcome = { result: null, isError: false, hasRun: false }
  try {
    outcome.result = await cache.getOrCreate('a', () => {
      outcome.hasRun = true
      if (isFuncFailing) {
        throw result
      }
      return result
    })
  } catch (error) {
    outcome.result = error
    outcome.isError = true
  }
  return outcome
}

/** Describes an outcome without the stacks of its errors */
function describeOutcome({ result, isError, hasRun }: Outcome): string {
  const text = result instanceof Error ? result.message : String(result)
  return `${isError ? 'throw' : 'give'} ${text} ${hasRun ? 'after' : 'without'} a run of func`
}

/** Compares the results as objects, because each call has an Error of its own as its result */
function checkOutcome(name: string, actual: Outcome, allowed: Outcome[]): void {
  const isAllowed = allowed.some(
    o =>
      o.result === actual.result &&
      o.isError === actual.isError &&
      o.hasRun === actual.hasRun,
  )
  if (!isAllowed) {
    const text = allowed.map(describeOutcome).join(', or ')
    assert.fail(
      `the ${name} call should ${text}, but did ${describeOutcome(actual)}`,
    )
  }
}

describe('Cache', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('variants: one operation fails', { timeout: 60 * 1000 }, async () => {
    await createTestVariants(test)({
      stored: ['nothing', 'value', 'error'],
      defect: ({ stored }) =>
        stored === 'nothing'
          ? ['none']
          : ['none', 'expired', 'unreadable', 'stat unreadable'],
      hasErrorStorage: [false, true],
      hasTotalSize: [false, true],
      isFuncFailing: [false, true],
      operation: [null, ...OPERATIONS],
      callsBefore: ({ operation }) => (operation == null ? [0] : [0, 1, 2]),
      isEffective: ({ operation }) =>
        operation?.endsWith('.set') || operation?.endsWith('.delete')
          ? [false, true]
          : [false],
      isAsync: [false, true],
    })()
    expect(operationsFailed).toEqual(new Set(OPERATIONS))
  })
})
