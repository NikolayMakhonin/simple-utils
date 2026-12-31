import { createTestVariants } from '@flemist/test-variants'
import { describe, expect, it } from 'vitest'
import { Random, randomInt, randomItem } from 'src/common/random'
import type { Unsubscribe } from 'src/common/types/common'
import { Derived } from './Derived'
import { Subject } from './Subject'
import type { IObservable } from './types'

const NODE_KINDS = [
  // Pass each value on at once
  'derived',
  'subject',
  // Pass each value on later, as something asynchronous does. The subject does that also if its source has told meanwhile
  // that the value is out of date
  'derivedLater',
  'subjectLater',
] as const

type NodeKind = (typeof NODE_KINDS)[number]

type Args = {
  /** The nodes on the first way from the source to the derived */
  way1: NodeKind[]
  /** The nodes on the second way */
  way2: NodeKind[]
  /** Decides the actions */
  actionsSeed: number
}

/** The functions that pass a value on later, by the nodes to which they belong */
type Waiting = Map<object, () => void>

describe('Derived', () => {
  const testVariants = createTestVariants((args: Args) => {
    testTwoWays(args)
  })

  it('gets the same value of a source on two ways, also if their nodes pass it on later', async () => {
    const ways = createWays(2)
    const { iterations } = await testVariants({
      way1: ways,
      way2: ways,
      actionsSeed: Array.from({ length: 20 }, (_, i) => i),
    })
    // There are 1 + 4 + 4 x 4 = 21 ways
    expect(iterations).toBe(21 * 21 * 20)
  })
})

/** Gives all ways of up to lengthMax nodes */
function createWays(lengthMax: number): NodeKind[][] {
  if (lengthMax === 0) {
    return [[]]
  }
  const ways = createWays(lengthMax - 1)
  return [[], ...NODE_KINDS.flatMap(kind => ways.map(o => [kind, ...o]))]
}

function createNode(
  source: IObservable<number>,
  kind: NodeKind,
  waiting: Waiting,
): IObservable<number> {
  const node = {}
  if (kind === 'derived') {
    return new Derived([source], ([value]) => value)
  }
  if (kind === 'derivedLater') {
    return new Derived<[IObservable<number>], number>(
      [source],
      ([value], emit) => {
        waiting.set(node, () => {
          void emit(value)
        })
        return () => {
          waiting.delete(node)
        }
      },
    )
  }
  return new Subject<number>({
    emitLastEvent: true,
    autoClear: true,
    startStopNotifier: (emit, _update, invalidate) => {
      const unsubscribe = source.subscribe(
        kind === 'subject'
          ? emit
          : value => {
              waiting.set(node, () => {
                void emit(value)
              })
            },
        invalidate,
      )
      return () => {
        waiting.delete(node)
        unsubscribe()
      }
    },
  })
}

/** Joins two ways from one source, and does random actions. Throws if the derived gets two values that differ */
function testTwoWays({ way1, way2, actionsSeed }: Args): void {
  const rnd = new Random(actionsSeed)
  const waiting: Waiting = new Map()
  const source = new Subject<number>({ emitLastEvent: true })
  const derived = new Derived(
    [way1, way2].map(way =>
      way.reduce<IObservable<number>>(
        (node, kind) => createNode(node, kind, waiting),
        source,
      ),
    ),
    ([value1, value2]) => {
      if (value1 !== value2) {
        throw new Error(`The two ways give ${value1} and ${value2}`)
      }
      return value1
    },
  )

  const unsubscribes: Unsubscribe[] = []
  let value = 0
  let valueOfListeners = 0

  function subscribe(): void {
    unsubscribes.push(
      derived.subscribe(o => {
        valueOfListeners = o
      }),
    )
  }

  function passAllOn(): void {
    while (waiting.size > 0) {
      const [node, passOn] = randomItem(rnd, [...waiting])
      waiting.delete(node)
      passOn()
    }
  }

  function act(): void {
    const action = randomInt(rnd, 0, 8)
    if (action === 0) {
      subscribe()
    } else if (action === 1 && unsubscribes.length > 0) {
      randomItem(rnd, unsubscribes, { remove: true })()
    } else if (action <= 3) {
      source.invalidate()
    } else if (action <= 5) {
      passAllOn()
    } else {
      value++
      void source.emit(value)
    }
  }

  subscribe()
  for (let i = 0; i < 15; i++) {
    act()
  }
  subscribe()
  value++
  void source.emit(value)
  passAllOn()
  if (valueOfListeners !== value) {
    throw new Error(
      `The listeners have ${valueOfListeners} in place of ${value}`,
    )
  }
}
