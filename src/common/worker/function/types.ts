import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { EnumOf, PromiseLikeOrValue } from 'src/common/types/common'
import type { IWorkerEventBus, WorkerData, WorkerEvent } from '../types'

// region WorkerFunctionClient

/** One call of a function in a worker. The caller and the running function can send each other events */
export interface IWorkerFunctionCall<
  Output,
  EventInput extends WorkerEvent<unknown> = never,
  EventOutput extends WorkerEvent<unknown> = never,
> extends IWorkerEventBus<EventInput, EventOutput> {
  /**
   * Connects to the worker and sends it the input, with which the function starts. After that, the caller can emit events.
   * They reach the worker after the input, so a function that subscribes before its first await gets all of them.
   * Rejects with the error that has ended the call if the call fails or is cancelled before the input is sent.
   * The function starts only once, so each further call gives the same promise
   */
  start(): Promise<void>

  /**
   * Gives the output of the function when it has ended. Rejects if the function or the worker fails, or if the call is
   * cancelled. Calls start() itself
   */
  end(): Promise<WorkerData<Output>>
}

export type WorkerFunctionClientOptions<Input> = {
  /** The input of the function */
  readonly data: WorkerData<Input>
  /**
   * Cancels the call. The connector can end the worker then. If it does not, the function gets the abort by a signal of
   * its own, and the call waits until the function has ended
   */
  readonly abortSignal?: null | IAbortSignalFast
}

/**
 * Prepares a call of a function in a worker. The call begins with its method start or end.
 *
 * Without events:
 * ```ts
 * const output = await workerFunction({ data: { data: input } }).end()
 * ```
 *
 * With events:
 * ```ts
 * const call = workerFunction({ data: { data: input } })
 * call.subscribe(event => { ... })
 * await call.start()
 * call.emit({ type: 'event', data: { data: ... } })
 * const response = await workerRequest(call, { data: ... })
 * const output = await call.end()
 * ```
 */
export type WorkerFunctionClient<
  Input,
  Output,
  EventInput extends WorkerEvent<unknown> = never,
  EventOutput extends WorkerEvent<unknown> = never,
> = (
  options: WorkerFunctionClientOptions<Input>,
) => IWorkerFunctionCall<Output, EventInput, EventOutput>

// endregion

// region WorkerFunctionServer

/** What a function in a worker gets for one call */
export type WorkerFunctionServerOptions<
  Input,
  EventInput extends WorkerEvent<unknown> = never,
  EventOutput extends WorkerEvent<unknown> = never,
> = {
  /** The input that the caller has given */
  data: WorkerData<Input>
  /** Aborts when the caller cancels the call or is gone, and when the call has ended */
  abortSignal: IAbortSignalFast
  /** Emits events to the caller, and gives the events of the caller. An error of a listener ends the call with this error */
  eventBus: IWorkerEventBus<EventOutput, EventInput>
}

/** A function in a worker. The caller gets its result, or the error that it throws */
export type WorkerFunctionServer<
  Input,
  Output,
  EventInput extends WorkerEvent<unknown> = never,
  EventOutput extends WorkerEvent<unknown> = never,
> = (
  options: WorkerFunctionServerOptions<Input, EventInput, EventOutput>,
) => PromiseLikeOrValue<WorkerData<Output>>

// endregion

// region WorkerFunctionRequest

export type WorkerFunctionRequestType = EnumOf<typeof WorkerFunctionRequestType>
export const WorkerFunctionRequestType = {
  input: 'input',
  event: 'event',
} as const

export type WorkerFunctionRequestInput<Input> = {
  type: typeof WorkerFunctionRequestType.input
  data: Input
}

export type WorkerFunctionRequestEvent<
  EventInput extends WorkerEvent<unknown>,
> = {
  type: typeof WorkerFunctionRequestType.event
  data: EventInput
}

/** What the caller sends to the worker: the input once, and then events */
export type WorkerFunctionRequest<
  Input,
  EventInput extends WorkerEvent<unknown>,
> = WorkerFunctionRequestInput<Input> | WorkerFunctionRequestEvent<EventInput>

// endregion

// region WorkerFunctionResponse

export type WorkerFunctionResponseType = EnumOf<
  typeof WorkerFunctionResponseType
>
export const WorkerFunctionResponseType = {
  output: 'output',
  event: 'event',
} as const

export type WorkerFunctionResponseOutput<Output> = {
  type: typeof WorkerFunctionResponseType.output
  data: Output
}

export type WorkerFunctionResponseEvent<
  EventOutput extends WorkerEvent<unknown>,
> = {
  type: typeof WorkerFunctionResponseType.event
  data: EventOutput
}

/** What the worker sends to the caller: events, and the output at the end */
export type WorkerFunctionResponse<
  Output,
  EventOutput extends WorkerEvent<unknown>,
> =
  | WorkerFunctionResponseOutput<Output>
  | WorkerFunctionResponseEvent<EventOutput>

// endregion
