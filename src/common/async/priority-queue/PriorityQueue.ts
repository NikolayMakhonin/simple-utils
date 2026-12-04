import type {
  IPriorityQueue,
  IPriorityQueueRunTask,
  PriorityQueueTask,
  PriorityQueueRunFunc,
} from './contracts'
import type { PromiseLikeOrValue } from 'src/common/types/common'
import { PairingHeap, PairingNode } from '@flemist/pairing-heap'
import {
  type Priority,
  priorityCompare,
  priorityCreate,
} from 'src/common/async/priority/Priority'
import type {
  IAbortSignalFast,
  IUnsubscribe,
} from '@flemist/abort-controller-fast'
import { EMPTY_FUNC } from 'src/common/constants'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'

type QueueItem<T> = {
  func:
    | ((abortSignal?: null | IAbortSignalFast) => PromiseLikeOrValue<T>)
    | null
  abortSignal: IAbortSignalFast | null
  priority: Priority | null
  resolve: (value: T) => void
  reject: (error: any) => void
  readyToRun: boolean
  node: PairingNode<QueueItem<T>> | null
  unsubscribe: IUnsubscribe | null
}

function queueItemLessThan(o1: QueueItem<any>, o2: QueueItem<any>): boolean {
  return priorityCompare(o1.priority, o2.priority) < 0
}

/**
 * Runs functions one at a time, the one with the lowest priority first,
 * and among equal priorities in the order of the calls.
 * A run without a priority takes its call number as the first part of its priority,
 * so it competes with the first parts of the given priorities.
 * A run of runTask waits until setReadyToRun(true).
 * An abort of the signal of a waiting run takes it out of the queue and rejects it
 */
export class PriorityQueue implements IPriorityQueue, IPriorityQueueRunTask {
  readonly #queue: PairingHeap<QueueItem<any>>
  #nextOrder: number = 1

  constructor() {
    this.#queue = new PairingHeap<QueueItem<any>>({
      lessThanFunc: queueItemLessThan,
    })
  }

  run<T>(
    func: PriorityQueueRunFunc<T> | null | undefined,
    priority?: null | Priority,
    abortSignal?: null | IAbortSignalFast,
  ): Promise<T> {
    return this._run(false, func, priority, abortSignal) as any
  }

  runTask<T>(
    func: PriorityQueueRunFunc<T> | null | undefined,
    priority?: null | Priority,
    abortSignal?: null | IAbortSignalFast,
  ): PriorityQueueTask<T> {
    return this._run(true, func, priority, abortSignal) as any
  }

  private _run<T>(
    taskMode: boolean,
    func:
      | ((abortSignal?: null | IAbortSignalFast) => PromiseLikeOrValue<T>)
      | null
      | undefined,
    priority?: null | Priority,
    abortSignal?: null | IAbortSignalFast,
  ): PriorityQueueTask<T> | Promise<T> {
    const promise = new ManualPromise<T>()

    const item: QueueItem<T> = {
      priority: priorityCreate(this.#nextOrder++, priority),
      func: func ?? null,
      abortSignal: abortSignal ?? null,
      resolve: promise.resolve,
      reject: promise.reject,
      readyToRun: !taskMode,
      node: null,
      unsubscribe: null,
    }

    item.node = this.#queue.add(item)

    if (abortSignal) {
      if (abortSignal.aborted) {
        this.#queue.delete(item.node)
        item.node = null
        promise.reject(abortSignal.reason)
        return taskMode
          ? ({ result: promise.promise, setReadyToRun: EMPTY_FUNC } as any)
          : promise.promise
      }
      item.unsubscribe = abortSignal.subscribe(reason => {
        if (item.node != null) {
          this.#queue.delete(item.node)
          item.node = null
          item.reject(reason)
        }
      })
    }

    if (taskMode) {
      return {
        result: promise.promise,
        setReadyToRun: (readyToRun: boolean) => {
          item.readyToRun = readyToRun
          if (readyToRun && !this.#inProcess) {
            this.#inProcess = true
            void this._process()
          }
        },
      }
    }

    if (!this.#inProcess) {
      this.#inProcess = true
      void this._process()
    }
    return promise.promise
  }

  #inProcess: boolean = false
  private async _process() {
    const queue = this.#queue

    // Yield to let synchronous code fill the queue before processing starts in priority order;
    // tests show that only this construct reliably interrupts execution
    await Promise.resolve().then(EMPTY_FUNC)

    while (true) {
      await 0

      let item = queue.getMin()

      if (item == null) {
        this.#inProcess = false
        break
      }

      if (item.readyToRun) {
        queue.deleteMin()
      } else {
        let bestNode: PairingNode<QueueItem<any>> | null = null
        for (const node of queue.nodes()) {
          if (node.item.readyToRun) {
            if (
              bestNode == null ||
              queueItemLessThan(node.item, bestNode.item)
            ) {
              bestNode = node
            }
          }
        }

        if (bestNode == null) {
          this.#inProcess = false
          break
        }

        item = bestNode.item
        queue.delete(bestNode)
      }

      item.node = null
      // A signal that outlives the run would keep the item until it aborts
      item.unsubscribe?.()

      if (item.abortSignal && item.abortSignal.aborted) {
        item.reject(item.abortSignal.reason)
      } else {
        try {
          let result = item.func && item.func(item.abortSignal)
          if (result && typeof result.then === 'function') {
            result = await result
          }
          item.resolve(result)
        } catch (err) {
          item.reject(err)
        }
      }
    }
  }
}
