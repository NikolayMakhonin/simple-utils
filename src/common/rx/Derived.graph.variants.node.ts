import { describe, expect, it } from 'vitest'
import { createTestVariants } from '@flemist/test-variants'
import { Random, randomBoolean, randomInt, randomItem } from 'src/common/random'
import type { Unsubscribe } from 'src/common/types/common'
import { Derived } from './Derived'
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
}

type Graph = {
  sources: Source[]
  nodes: GraphNode[]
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
  /** Whether the listeners themselves also change sources, and add and remove listeners */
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
  }))
  const derivedCount = randomInt(rnd, 1, 13)
  for (let i = 0; i < derivedCount; i++) {
    const parents = Array.from({ length: randomInt(rnd, 1, 4) }, () =>
      randomItem(rnd, nodes),
    )
    nodes.push({
      observable: new Derived<IObservable<Versions>[], Versions>(
        parents.map(o => o.observable),
        joinVersions,
      ),
      sources: new Set(parents.flatMap(o => [...o.sources])),
    })
  }
  return { sources, nodes }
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

/** Changes sources and adds and removes listeners at random, and checks all listeners after each of these actions */
function testGraph(
  { sources, nodes }: Graph,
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
    const action = randomInt(rnd, 0, 6)
    if (action === 0) {
      addListener()
    } else if (action === 1) {
      removeListener()
    } else {
      changeSource()
    }
  }

  addListener()
  for (let i = 0; i < 10; i++) {
    nestedCount = 0
    act()
    listeners.forEach(checkListener)
  }
}

/**
 * If all sources of the listener have a present value, the listener has to have the value that comes from these values.
 * If one of them has none, a listener with invalidate has to know that its value is out of date
 */
function checkListener({
  node,
  versions,
  isInvalid,
  hasInvalidate,
}: ListenerRecord): void {
  const sources = [...node.sources]
  const isWaiting = sources.some(o => o.isInvalid)
  if (hasInvalidate && isInvalid !== isWaiting) {
    throw new Error(
      `A listener takes its value for ${isInvalid ? 'out of date' : 'up to date'}`,
    )
  }
  const sourceMissed = sources.find(o => versions?.get(o.index) !== o.version)
  if (!isWaiting && sourceMissed) {
    throw new Error(
      `A listener has no value from version ${sourceMissed.version} of source ${sourceMissed.index}`,
    )
  }
}
