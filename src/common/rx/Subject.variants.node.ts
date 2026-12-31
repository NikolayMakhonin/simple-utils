import { createTestVariants } from '@flemist/test-variants'
import { assert, describe, expect, it } from 'vitest'
import { Random, randomBoolean, randomInt, randomItem } from 'src/common/random'
import type { Unsubscribe } from 'src/common/types/common'
import { Subject, type SubjectOptions } from './Subject'
import type { Emit, Invalidate, Listener, Update } from './types'

type Args = {
  emitLastEvent: boolean
  hasLast: boolean
  autoClear: boolean
  /** Whether the subject has a startStopNotifier, which emits a value at its start */
  hasNotifier: boolean
  /** Decides the actions */
  actionsSeed: number
}

describe('Subject', () => {
  const testVariants = createTestVariants((args: Args) => {
    assert.strictEqual(
      runActions(options => new Subject(options), args),
      runActions(options => new SubjectModel(options), args),
    )
  })

  it('works like a simple model of it with every combination of its options', async () => {
    const { iterations } = await testVariants({
      emitLastEvent: [false, true],
      hasLast: [false, true],
      autoClear: [false, true],
      hasNotifier: [false, true],
      actionsSeed: Array.from({ length: 300 }, (_, i) => i),
    })
    expect(iterations).toBe(4800)
  })
})

/** The functions by which the subject itself and its notifier change it */
type Emitter = {
  emit: Emit<number>
  update: Update<number>
  invalidate: Invalidate
}

type SubjectLike = Pick<
  Subject<number>,
  | 'subscribe'
  | 'emit'
  | 'update'
  | 'invalidate'
  | 'hasLast'
  | 'last'
  | 'hasListeners'
>

/** Does random actions with a new subject. Gives a log of its state and of all calls of its listeners and its notifier */
function runActions(
  create: (options: SubjectOptions<number>) => SubjectLike,
  { emitLastEvent, hasLast, autoClear, hasNotifier, actionsSeed }: Args,
): string {
  const rnd = new Random(actionsSeed)
  const log: string[] = []
  const unsubscribes: Unsubscribe[] = []
  let valuesCount = 0
  let notifierEmitter: Emitter | null = null

  const subject = create({
    emitLastEvent,
    hasLast,
    last: 0,
    autoClear,
    startStopNotifier: hasNotifier
      ? (emit, update, invalidate) => {
          log.push('start')
          notifierEmitter = { emit, update, invalidate }
          valuesCount++
          void emit(valuesCount)
          return () => {
            log.push('stop')
            notifierEmitter = null
          }
        }
      : null,
  })

  function subscribe(): void {
    const name = `listener ${unsubscribes.length}`
    const unsubscribe = subject.subscribe(
      value => {
        log.push(`${name}: ${value}`)
      },
      randomBoolean(rnd)
        ? () => {
            log.push(`${name}: invalidate`)
          }
        : null,
    )
    unsubscribes.push(unsubscribe)
  }

  function act(): void {
    const emitter = randomBoolean(rnd) ? (notifierEmitter ?? subject) : subject
    const action = randomInt(rnd, 0, 7)
    if (action <= 1) {
      subscribe()
    } else if (action <= 3 && unsubscribes.length > 0) {
      // It can have been called before
      randomItem(rnd, unsubscribes)()
    } else if (action === 4) {
      emitter.invalidate()
    } else if (action === 5 && emitLastEvent) {
      void emitter.update(last => last + 1000)
    } else {
      valuesCount++
      void emitter.emit(valuesCount)
    }
  }

  for (let i = 0; i < 20; i++) {
    act()
    log.push(
      `hasLast ${subject.hasLast}, last ${subject.last}, hasListeners ${subject.hasListeners}`,
    )
  }
  return log.join('\n')
}

/** Like Subject, but without support for calls that come while it calls its listeners */
class SubjectModel implements SubjectLike {
  readonly #options: SubjectOptions<number>
  #listeners: {
    listener: Listener<number>
    invalidate: null | undefined | Invalidate
  }[] = []
  #stop: null | Unsubscribe = null
  #isInvalid = false
  hasLast = false
  last: number | undefined

  constructor(options: SubjectOptions<number>) {
    this.#options = options
    this.#clear()
  }

  get hasListeners(): boolean {
    return this.#listeners.length > 0
  }

  subscribe(
    listener: Listener<number>,
    invalidate?: null | Invalidate,
  ): Unsubscribe {
    const record = { listener, invalidate }
    this.#listeners.push(record)
    if (this.hasLast) {
      void listener(this.last!)
    }
    if (this.#isInvalid) {
      invalidate?.()
    }
    if (this.#listeners.length === 1) {
      this.#stop =
        this.#options.startStopNotifier?.(
          event => {
            this.emit(event)
          },
          updater => {
            this.update(updater)
          },
          () => {
            this.#invalidateListeners()
          },
        ) ?? null
    }
    return () => {
      if (this.#listeners.includes(record)) {
        this.#listeners = this.#listeners.filter(o => o !== record)
        if (this.#listeners.length === 0) {
          this.#stop?.()
          if (this.#options.autoClear) {
            this.#clear()
          }
        }
      }
    }
  }

  emit(event: number): void {
    this.#invalidateListeners()
    this.#isInvalid = false
    this.hasLast = !!this.#options.emitLastEvent
    this.last = this.hasLast ? event : undefined
    for (const { listener } of this.#listeners) {
      void listener(event)
    }
  }

  update(updater: (last: number) => number): void {
    this.emit(updater(this.last!))
  }

  invalidate(): void {
    if (!this.#isInvalid) {
      this.#invalidateListeners()
    }
  }

  #invalidateListeners(): void {
    this.#isInvalid = true
    for (const { invalidate } of this.#listeners) {
      invalidate?.()
    }
  }

  #clear(): void {
    this.hasLast = this.#options.hasLast ?? false
    this.last = this.#options.last
    this.#isInvalid = false
  }
}
