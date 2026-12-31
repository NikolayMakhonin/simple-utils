import {
  AbortControllerFast,
  AbortError,
  type IAbortSignalFast,
} from '@flemist/abort-controller-fast'
import { promiseToAbortable } from 'src/common/async/abort/promiseToAbortable'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { EMPTY_FUNC } from 'src/common/constants'
import { type Listener, Subject } from 'src/common/rx'
import { emitHandlingErrors } from 'src/common/rx/emitHandlingErrors'
import type { PromiseOrValue, Unsubscribe } from 'src/common/types/common'
import { logErrorAfterEnd } from '../logErrorAfterEnd'
import { deserializeError } from '../serializeError'
import {
  WorkerClientRequestType,
  type WorkerClientResponse,
  WorkerClientResponseType,
  WorkerClientStatus,
  type WorkerData,
  type WorkerEvent,
} from '../types'
import type { IWorkerClient } from '../WorkerClient'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import {
  type IWorkerFunctionCall,
  type WorkerFunctionRequest,
  WorkerFunctionRequestType,
  type WorkerFunctionResponse,
  WorkerFunctionResponseType,
} from './types'

// The reason with which the signal of a call aborts after the output has come. All calls share this error
const ABORT_REASON_ENDED = /* @__PURE__ */ new AbortError(
  '[WorkerFunctionCall] the call has ended',
)

export type WorkerFunctionCallOptions<
  Input,
  Output,
  EventInput extends WorkerEvent<unknown>,
  EventOutput extends WorkerEvent<unknown>,
> = {
  /** A client that has not connected yet, for this call alone. The call connects it and closes it */
  readonly client: IWorkerClient<
    WorkerFunctionRequest<Input, EventInput>,
    WorkerFunctionResponse<Output, EventOutput>
  >
  readonly input: WorkerData<Input>
  /** Cancels the call. The client should have the same signal, because the call does not tell it about the cancel */
  readonly abortSignal?: null | IAbortSignalFast
}

/** A call through a client whose other side is a function of createWorkerFunctionServer */
export class WorkerFunctionCall<
  Input,
  Output,
  EventInput extends WorkerEvent<unknown>,
  EventOutput extends WorkerEvent<unknown>,
> implements IWorkerFunctionCall<Output, EventInput, EventOutput> {
  readonly #client: IWorkerClient<
    WorkerFunctionRequest<Input, EventInput>,
    WorkerFunctionResponse<Output, EventOutput>
  >
  readonly #abortSignal: IAbortSignalFast | null
  readonly #unsubscribeAbort: Unsubscribe | null
  readonly #abortController = new AbortControllerFast()
  readonly #events = new Subject<EventOutput>()
  readonly #output = new ManualPromise<WorkerData<Output>>()
  #input: WorkerData<Input> | null
  #startPromise: Promise<void> | null = null
  // Whether the function can be running in the worker: the input is sent, and neither the output of the function nor its
  // error has come. A worker with such a function must not serve another call
  #isFuncRunning = false

  constructor({
    client,
    input,
    abortSignal,
  }: WorkerFunctionCallOptions<Input, Output, EventInput, EventOutput>) {
    this.#client = client
    this.#input = input
    this.#abortSignal = abortSignal ?? null
    this.#unsubscribeAbort =
      abortSignal?.subscribe(reason => {
        this.#abortController.abort(reason)
      }) ?? null
  }

  get abortSignal(): IAbortSignalFast {
    return this.#abortController.signal
  }

  start(): Promise<void> {
    this.#startPromise ??= this.#start()
    return this.#startPromise
  }

  async end(): Promise<WorkerData<Output>> {
    await this.start()
    return this.#output.promise
  }

  subscribe(listener: Listener<EventOutput>): Unsubscribe {
    return this.#events.subscribe(listener)
  }

  emit(event: EventInput): PromiseOrValue<void> {
    if (this.#startPromise == null) {
      throw new Error('[WorkerFunctionCall] cannot emit before start()')
    }
    // The call can end at any moment, and the caller learns of it only by a message
    if (this.abortSignal.aborted) {
      return undefined
    }
    return this.#send(
      { type: WorkerFunctionRequestType.event, data: event },
      'data' in event ? event.data.transferList : null,
    )
  }

  async #start(): Promise<void> {
    this.#client.subscribe(event => {
      this.#onEvent(event)
    })
    try {
      // A worker that is busy opens the connection only after its present work, while a cancel has to end the call at once
      await promiseToAbortable(this.abortSignal, this.#client.connect())
      // If the call has ended meanwhile, the function must not start
      this.abortSignal.throwIfAborted()
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- The call starts only once, so the input is still there
      const { data, transferList } = this.#input!
      // Frees the memory of the input, which can be large, while the function can run for long
      this.#input = null
      await this.#send(
        { type: WorkerFunctionRequestType.input, data },
        transferList,
      )
      this.#isFuncRunning = true
    } catch (error) {
      this.#reject(error)
      throw error
    }
  }

  #send(
    request: WorkerFunctionRequest<Input, EventInput>,
    transferList: WorkerData<unknown>['transferList'],
  ): PromiseOrValue<void> {
    return this.#client.emit({
      type: WorkerClientRequestType.data,
      data: { data: request, transferList },
    })
  }

  #onEvent(
    event: WorkerClientResponse<WorkerFunctionResponse<Output, EventOutput>>,
  ): void {
    if (event.type === WorkerClientResponseType.data) {
      this.#onResponse(event.data)
    } else if (event.type === WorkerClientResponseType.error) {
      this.#reject(event.error)
    } else if (event.status === WorkerClientStatus.closed) {
      // A cancel can close the connection too, because the connector can end the worker then. The signal of the caller is
      // asked, and not the own one, because the client can react to the cancel before this object has heard of it
      const abortSignal = this.#abortSignal
      this.#reject(
        abortSignal?.aborted
          ? abortSignal.reason
          : new WorkerError(
              WorkerErrorType.closed,
              '[WorkerFunctionCall] worker closed',
            ),
      )
    }
  }

  #onResponse({
    data: response,
    transferList,
  }: WorkerData<WorkerFunctionResponse<Output, EventOutput>>): void {
    switch (response.type) {
      case WorkerFunctionResponseType.output:
        this.#isFuncRunning = false
        this.#output.resolve({ data: response.data, transferList })
        this.#end(ABORT_REASON_ENDED)
        break
      case WorkerFunctionResponseType.error:
        this.#isFuncRunning = false
        this.#reject(deserializeError(response.error))
        break
      case WorkerFunctionResponseType.event:
        // An error of a listener ends the call. If it were thrown here, nothing would catch it, and the call would go on
        emitHandlingErrors(this.#events, response.data, error => {
          logErrorAfterEnd('WorkerFunctionCall', error, this.abortSignal)
          this.#reject(error)
        })
        break
      default:
        this.#reject(
          new WorkerError(
            WorkerErrorType.messageError,
            `[WorkerFunctionCall] unexpected response: ${JSON.stringify(response)}`,
          ),
        )
    }
  }

  /** Ends the call with the error. If the call has ended already, this changes nothing */
  #reject(error: unknown): void {
    // The caller gets the error from end(), which it can also call long after the call has failed. Until then, the
    // rejection must not count as unhandled, because that would end a process of Node.js
    this.#output.promise.catch(EMPTY_FUNC)
    this.#output.reject(error)
    this.#end(error)
  }

  #end(reason: unknown): void {
    this.#unsubscribeAbort?.()
    // Comes before the abort of the signal. If that throws an error of a subscriber, the worker must still be released.
    // A function that still runs would run beside the next call of its worker. So the client releases the worker only if
    // the function cannot run any more, and otherwise it lets the connector end the worker
    void (this.#isFuncRunning ? this.#client.abort() : this.#client.close())
    this.#abortController.abort(reason)
  }
}
