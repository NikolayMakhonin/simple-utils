import { createTestVariants } from '@flemist/test-variants'
import { describe, expect, it } from 'vitest'
import { Random, randomBoolean, randomInt, randomItem } from 'src/common/random'
import type { Unsubscribe } from 'src/common/types/common'
import { Derived, type DerivedOptions } from './Derived'
import { Subject } from './Subject'
import type { IObservable } from './types'

/** The versions of the sources from which a value was computed, by the indexes of these sources */
type Versions = Map<number, number>

type Source = {
  index: number
  subject: Subject<Versions>
  /** Counts the values that the source has had. At 0, it has none yet */
  version: number
  /** Whether its value is out of date, or it has none yet */
  isInvalid: boolean
  /** Whether it calls its listeners now, so that another change of it would be a cycle */
  isBusy: boolean
}

/** A source or a Derived */
type GraphNode = {
  observable: IObservable<Versions>
  /** The sources on which it depends, also through other nodes. For a source, it is the source itself */
  sources: Set<Source>
  /** Whether its value is out of date, or it has none yet */
  isWaiting: () => boolean
}

type Graph = {
  sources: Source[]
  nodes: GraphNode[]
  /** Each of them lets an asynchronous function of a node emit or invalidate, also after its computation has ended */
  emits: (() => void)[]
}

type ListenerRecord = {
  node: GraphNode
  /** What the listener has got last */
  versions: Versions | null
  /** Whether the listener knows by invalidate that its value is out of date, or has got none yet */
  isInvalid: boolean
  hasInvalidate: boolean
  unsubscribe: Unsubscribe | null
}

type Args = {
  /** Whether the listeners themselves also change the graph, and add and remove listeners */
  isNested: boolean
  /** Decides the graph and everything that happens to it */
  graphSeed: number
}

describe('Derived in random graphs', () => {
  const testVariants = createTestVariants(({ isNested, graphSeed }: Args) => {
    const rnd = new Random(graphSeed)
    testGraph(generateGraph(rnd), rnd, isNested)
  })

  it('gives each listener the present value, and computes no value from two versions of a source', async () => {
    const { iterations } = await testVariants({
      isNested: [false, true],
      graphSeed: Array.from({ length: 3000 }, (_, i) => i),
    })()
    expect(iterations).toBe(6000)
  })
})

function generateGraph(rnd: Random): Graph {
  const sourcesCount = randomInt(rnd, 1, 5)
  const sources: Source[] = Array.from({ length: sourcesCount }, (_, index) => {
    const version = randomInt(rnd, 0, 3) === 0 ? 0 : 1
    const subject = new Subject<Versions>({
      emitLastEvent: true,
      hasLast: version > 0,
      last: new Map([[index, version]]),
    })
    return { index, subject, version, isInvalid: version === 0, isBusy: false }
  })
  const nodes: GraphNode[] = sources.map(o => ({
    observable: o.subject,
    sources: new Set([o]),
    isWaiting: () => o.isInvalid,
  }))
  const emits: Graph['emits'] = []
  const derivedCount = randomInt(rnd, 1, 13)
  for (let i = 0; i < derivedCount; i++) {
    if (randomInt(rnd, 0, 4) === 0) {
      nodes.push(createAsyncNode(randomItem(rnd, nodes), emits, rnd))
    } else {
      const parents = Array.from({ length: randomInt(rnd, 1, 4) }, () =>
        randomItem(rnd, nodes),
      )
      nodes.push({
        observable: new Derived<IObservable<Versions>[], Versions>(
          parents.map(o => o.observable),
          joinVersions,
          createOptions(rnd),
        ),
        sources: new Set(parents.flatMap(o => [...o.sources])),
        isWaiting: () => parents.some(o => o.isWaiting()),
      })
    }
  }
  return { sources, nodes, emits }
}

function createOptions(rnd: Random): DerivedOptions<Versions> {
  return {
    dontAutoClear: randomBoolean(rnd),
    // The graph has no cycles, so this option must not change anything
    actionOnCircular: randomItem(rnd, ['throw', 'emitLast', false] as const),
  }
}

/** Joins the versions of several values, and throws if they come from different versions of a source */
function joinVersions(values: Versions[]): Versions {
  const result: Versions = new Map()
  for (const [index, version] of values.flatMap(o => [...o])) {
    const versionOther = result.get(index) ?? version
    if (version !== versionOther) {
      throw new Error(
        `A value comes from the versions ${versionOther} and ${version} of source ${index}`,
      )
    }
    result.set(index, version)
  }
  return result
}

/**
 * Creates a Derived with an asynchronous function. Each call of it adds a function to emits, which passes the value of
 * parent on, or tells that this value is out of date
 */
function createAsyncNode(
  parent: GraphNode,
  emits: Graph['emits'],
  rnd: Random,
): GraphNode {
  let isRunning = false
  // Whether the node has a present value
  let hasEmitted = false
  // Whether the node calls its listeners now, so that another emit would be a cycle
  let isBusy = false
  return {
    observable: new Derived<[IObservable<Versions>], Versions>(
      [parent.observable],
      ([versions], emit, update, invalidate) => {
        if (isRunning) {
          throw new Error('A computation begins before the last one has ended')
        }
        isRunning = true
        let isEnded = false
        emits.push(() => {
          if (isBusy) {
            return
          }
          isBusy = true
          const isInvalidation = randomInt(rnd, 0, 4) === 0
          if (!isEnded) {
            hasEmitted = !isInvalidation
          }
          if (isInvalidation) {
            invalidate()
          } else if (randomBoolean(rnd)) {
            void update(() => versions)
          } else {
            void emit(versions)
          }
          isBusy = false
        })
        return () => {
          isEnded = true
          isRunning = false
          hasEmitted = false
        }
      },
      createOptions(rnd),
    ),
    sources: parent.sources,
    isWaiting: () => !hasEmitted || parent.isWaiting(),
  }
}

/** Changes the graph and adds and removes listeners at random, and checks all listeners after each of these actions */
function testGraph(
  { sources, nodes, emits }: Graph,
  rnd: Random,
  isNested: boolean,
): void {
  const listeners = new Set<ListenerRecord>()
  // How often listeners have acted since the last action of the loop below. They stop at 3, because each of their actions
  // can lead to others
  let nestedCount = 0

  function addListener(): void {
    const record: ListenerRecord = {
      node: randomItem(rnd, nodes),
      versions: null,
      isInvalid: true,
      hasInvalidate: randomInt(rnd, 0, 3) > 0,
      unsubscribe: null,
    }
    listeners.add(record)
    const isActing = isNested && randomBoolean(rnd)
    record.unsubscribe = record.node.observable.subscribe(
      versions => {
        record.versions = versions
        record.isInvalid = false
        if (isActing && nestedCount < 3 && randomBoolean(rnd)) {
          nestedCount++
          act()
        }
      },
      record.hasInvalidate
        ? () => {
            record.isInvalid = true
          }
        : null,
    )
  }

  function removeListener(): void {
    // A listener whose call of subscribe has not returned yet cannot leave
    const removable = [...listeners].filter(o => o.unsubscribe)
    if (removable.length > 0) {
      const record = randomItem(rnd, removable)
      record.unsubscribe!()
      listeners.delete(record)
    }
  }

  function changeSource(): void {
    const free = sources.filter(o => !o.isBusy)
    if (free.length === 0) {
      return
    }
    const source = randomItem(rnd, free)
    source.isBusy = true
    source.isInvalid = randomInt(rnd, 0, 4) === 0
    if (source.isInvalid) {
      source.subject.invalidate()
    } else {
      source.version++
      void source.subject.emit(new Map([[source.index, source.version]]))
    }
    source.isBusy = false
  }

  function act(): void {
    const action = randomInt(rnd, 0, 9)
    if (action === 0) {
      addListener()
    } else if (action === 1) {
      removeListener()
    } else if (action <= 4 && emits.length > 0) {
      // The last ones, because most of the others belong to computations that have ended
      randomItem(rnd, emits.slice(-4))()
    } else {
      changeSource()
    }
  }

  addListener()
  for (let i = 0; i < 15; i++) {
    nestedCount = 0
    act()
    listeners.forEach(checkListener)
  }

  listeners.forEach(o => {
    o.unsubscribe!()
  })
  if (sources.some(o => o.subject.hasListeners)) {
    throw new Error('A source has a listener, although no listener is left')
  }
}

/**
 * If the node of the listener has a present value, the listener has to have it, and it has to come from the present
 * versions of all sources. If the node has none, a listener with invalidate has to know that its value is out of date
 */
function checkListener({
  node,
  versions,
  isInvalid,
  hasInvalidate,
}: ListenerRecord): void {
  const isWaiting = node.isWaiting()
  if (hasInvalidate && isInvalid !== isWaiting) {
    throw new Error(
      `A listener takes its value for ${isInvalid ? 'out of date' : 'up to date'}`,
    )
  }
  const sourceMissed = [...node.sources].find(
    o => versions?.get(o.index) !== o.version,
  )
  if (!isWaiting && sourceMissed) {
    throw new Error(
      `A listener has no value from version ${sourceMissed.version} of source ${sourceMissed.index}`,
    )
  }
}
