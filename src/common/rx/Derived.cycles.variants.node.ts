import { createTestVariants } from '@flemist/test-variants'
import { describe, expect, it } from 'vitest'
import { Random, randomBoolean, randomInt, randomItem } from 'src/common/random'
import type { Unsubscribe } from 'src/common/types/common'
import { Derived } from './Derived'
import { Subject } from './Subject'
import type { Emit, IObservable } from './types'

/** The newest version of each source that has led to a value, by the indexes of the sources */
type Versions = Map<number, number>

/** Gives undefined while a cycle begins */
type Observable = IObservable<Versions | undefined>

type ListenerRecord = {
  nodeIndex: number
  versions: Versions | undefined
  /** Whether the listener knows by invalidate that its value is out of date */
  isInvalid: boolean
  unsubscribe: Unsubscribe
}

type Args = {
  /** Decides the graph and everything that happens to it */
  graphSeed: number
  /** A graph has from 1 to this number of derived */
  derivedCountMax: number
  /** How many random actions happen to a graph before the last changes of its sources */
  actionsCount: number
  /** Whether the function of one derived of the graph gives its values later, as an asynchronous one does */
  hasAsyncFunc: boolean
}

describe('Derived in random graphs with cycles', () => {
  const testVariants = createTestVariants((args: Args) => {
    testGraph(new Random(args.graphSeed), args)
  })

  it('with emitLast, a change reaches each listener that depends on it, and does not go round without an end', async () => {
    const { iterations } = await testVariants({
      graphSeed: Array.from({ length: 3000 }, (_, i) => i),
      derivedCountMax: [5],
      actionsCount: [12],
      hasAsyncFunc: [false],
    })()
    expect(iterations).toBe(3000)
  })

  // The graphs are larger here, because a derived that gives its value later seldom stops a small one
  it('with emitLast, a change reaches each listener also if the function of one derived gives its values later', async () => {
    const { iterations } = await testVariants({
      graphSeed: Array.from({ length: 3000 }, (_, i) => i),
      derivedCountMax: [14],
      actionsCount: [40],
      hasAsyncFunc: [true],
    })()
    expect(iterations).toBe(3000)
  })
})

/** Does random actions with a random graph, in which the nodes can depend on each other in any way */
function testGraph(rnd: Random, args: Args): void {
  const sourcesCount = randomInt(rnd, 1, 4)
  const nodesCount = sourcesCount + randomInt(rnd, 1, args.derivedCountMax + 1)
  const sources = Array.from(
    { length: sourcesCount },
    () => new Subject<Versions | undefined>({ emitLastEvent: true }),
  )
  // How many values each source has had
  const versions = sources.map(() => 0)
  // The indexes of the nodes on which each node depends directly. The first nodes are the sources
  const parents = Array.from({ length: nodesCount }, (_, i) =>
    i < sourcesCount
      ? []
      : Array.from({ length: randomInt(rnd, 1, 4) }, () =>
          randomInt(rnd, 0, nodesCount),
        ),
  )
  const asyncIndex = args.hasAsyncFunc
    ? randomInt(rnd, sourcesCount, nodesCount)
    : -1
  // Gives the value that the function of this derived has computed and not given yet. It is null if no value waits
  let emitLater: (() => void) | null = null
  const nodes = createNodes(sources, parents, asyncIndex, emit => {
    emitLater = emit
  })
  const listeners = new Set<ListenerRecord>()

  function addListener(): void {
    const record: ListenerRecord = {
      nodeIndex: randomInt(rnd, sourcesCount, nodesCount),
      versions: undefined,
      isInvalid: false,
      unsubscribe: () => {},
    }
    record.unsubscribe = nodes[record.nodeIndex].subscribe(
      value => {
        record.versions = value
        record.isInvalid = false
      },
      randomBoolean(rnd)
        ? () => {
            record.isInvalid = true
          }
        : null,
    )
    listeners.add(record)
  }

  function emitSource(index: number): void {
    versions[index]++
    void sources[index].emit(new Map([[index, versions[index]]]))
  }

  /** Lets the function that gives its values later give the value that waits, if there is one */
  function emitWaitingValue(): void {
    const emit = emitLater
    emitLater = null
    emit?.()
  }

  function act(): void {
    const action = randomInt(rnd, 0, 8)
    if (action === 0) {
      addListener()
    } else if (action === 1 && listeners.size > 0) {
      const record = randomItem(rnd, [...listeners])
      record.unsubscribe()
      listeners.delete(record)
    } else if (action === 2) {
      randomItem(rnd, sources).invalidate()
    } else if (action === 3 && emitLater) {
      emitWaitingValue()
    } else {
      emitSource(randomInt(rnd, 0, sourcesCount))
    }
  }

  addListener()
  for (let i = 0; i < args.actionsCount; i++) {
    act()
  }
  // A cycle begins with placeholders, and each change goes round only once. So the first value of a source can still miss
  // some nodes, but every later one reaches all of them, as soon as the function that gives its values later has given
  // the one that it has computed from this change
  for (let i = 0; i < sourcesCount * 2; i++) {
    emitSource(i % sourcesCount)
    emitWaitingValue()
  }

  for (const { nodeIndex, versions: versionsActual, isInvalid } of listeners) {
    const sourcesMissed = [...getAncestors(parents, nodeIndex)].filter(
      o => o < sourcesCount && versionsActual?.get(o) !== versions[o],
    )
    if (sourcesMissed.length > 0 || isInvalid) {
      throw new Error(
        `A listener of node ${nodeIndex} has no present value of the sources ${sourcesMissed.join(', ')}`,
      )
    }
  }
}

/**
 * Creates a derived for each node after the sources. The derived of the node asyncIndex, if there is one, gives each
 * value only when the function that it has passed to setEmitLater is called
 */
function createNodes(
  sources: Observable[],
  parents: number[][],
  asyncIndex: number,
  setEmitLater: (emitLater: () => void) => void,
): Observable[] {
  let computationsCount = 0

  /** Joins the versions of the values */
  function compute(values: (Versions | undefined)[]): Versions {
    computationsCount++
    if (computationsCount > 10_000) {
      throw new Error('A change goes round without an end')
    }
    const result: Versions = new Map()
    for (const [index, version] of values.flatMap(o => [...(o ?? [])])) {
      result.set(index, Math.max(version, result.get(index) ?? 0))
    }
    return result
  }

  /** Like compute, but it gives the result later, as an asynchronous function does */
  function computeLater(
    values: (Versions | undefined)[],
    emit: Emit<Versions | undefined>,
  ): void {
    const result = compute(values)
    setEmitLater(() => {
      void emit(result)
    })
  }

  const nodes = [...sources]
  for (let i = sources.length; i < parents.length; i++) {
    nodes[i] = new Derived<Observable[], Versions | undefined>(
      // Some of these nodes do not exist yet
      parents[i].map(o => ({
        subscribe: (...args) => nodes[o].subscribe(...args),
      })),
      i === asyncIndex ? computeLater : compute,
      { actionOnCircular: 'emitLast' },
    )
  }
  return nodes
}

/** Gives the node and all nodes on which it depends, also through others */
function getAncestors(parents: number[][], nodeIndex: number): Set<number> {
  const result = new Set([nodeIndex])
  // The loop also visits the indexes that it adds
  for (const index of result) {
    parents[index].forEach(o => result.add(o))
  }
  return result
}
