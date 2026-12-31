import { inspect } from 'util'
import { describe, it } from 'vitest'
import { calcPerformanceAsync } from 'rdtsc/node'
import { Pool } from 'src/common/async/pool/Pool'
import { ObjectPool } from './ObjectPool'
import { objectPoolUse } from './objectPoolUse'

type Item = { id: number }

describe('ObjectPool perf', () => {
  // The function calcPerformanceAsync adds the time of an await to each measured function. So each measured function
  // makes many calls, beside which this time is small
  const CALLS_COUNT = 100

  it('use of 1 and 3 free objects, in a queue, and with a new object, get with release, allocate with clear', async () => {
    // Vitest turns an import into a getter that every read asks, while the bundle reads the class and the function
    // directly
    const Target = ObjectPool
    const use = objectPoolUse
    let createdCount = 0
    function create() {
      createdCount++
      return { id: createdCount }
    }
    function destroy() {
      createdCount--
    }
    /** With isAsync, the functions create and destroy return promises */
    function createObjectPool(heldCountMax: number, isAsync?: boolean) {
      return new Target<Item>({
        pool: new Pool(heldCountMax),
        create: isAsync ? () => Promise.resolve(create()) : create,
        destroy: isAsync
          ? () => {
              destroy()
              return Promise.resolve()
            }
          : destroy,
      })
    }
    function getId(items: readonly Item[]) {
      return items[0].id
    }
    /** Measures calls of use that follow one another */
    function createUse(heldCountMax: number, count: number, isAsync?: boolean) {
      const objectPool = createObjectPool(heldCountMax, isAsync)
      return async () => {
        let sum = 0
        for (let i = 0; i < CALLS_COUNT; i++) {
          sum += await use({ objectPool, count, func: getId })
        }
        return sum
      }
    }
    const objectPoolQueue = createObjectPool(1)
    const objectPoolGet = createObjectPool(3)
    void objectPoolGet.allocate()
    const objectPoolClear = createObjectPool(3)

    const result = await calcPerformanceAsync({
      time: 7000,
      timeGc: 1000,
      funcs: [
        () => {},
        createUse(3, 1),
        createUse(3, 3),
        async () => {
          const promises: Promise<number>[] = []
          for (let i = 0; i < CALLS_COUNT; i++) {
            promises.push(
              use({ objectPool: objectPoolQueue, count: 1, func: getId }),
            )
          }
          return Promise.all(promises)
        },
        // The pool keeps one of the two objects, so each call creates one and destroys one
        createUse(1, 2),
        createUse(1, 2, true),
        () => {
          let sum = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            objectPoolGet.slots.hold(1)
            const items = objectPoolGet.get(1)
            sum += getId(items)
            void objectPoolGet.release(items)
          }
          return sum
        },
        async () => {
          let sum = 0
          for (let i = 0; i < CALLS_COUNT; i++) {
            sum += await objectPoolClear.allocate()
            await objectPoolClear.clear()
          }
          return sum
        },
      ],
    })
    console.log(
      '[test][ObjectPool] measured use, get with release, and allocate with clear' +
        `\nresult:\n${inspect(result, { depth: null })}\n`,
    )
    // The results on one computer for each function after the empty one, the mean of 3 processes +/- its 95% interval:
    // cycles.absoluteDiff: [269570 +/- 5286, 269960 +/- 7365, 372404 +/- 16467, 427309 +/- 14243, 630384 +/- 9469,
    // 67280 +/- 8098, 217023 +/- 14786]
    // gc.allocatedBytes.absoluteDiff: [378576 +/- 34, 380224 +/- 0, 452539 +/- 46, 564216 +/- 0, 783912 +/- 0,
    // 11200 +/- 0, 266867 +/- 11]
  })
})
