import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import type { EnumOf, PromiseLikeOrValue } from 'src/common/types/common'
import type { ErrorSerialized } from '../serializeError'
import type { IWorkerEventBus, WorkerData, WorkerEvent } from '../types'

// region WorkerFunctionClient

/**
 * One call of a function in a worker. The caller and the running function can send each other events.
 * If the call ends before its function has ended, by a cancel or by an error on its way, such as an error of a listener,
 * the connector can end the worker, because the function can still run there
 */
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
   * Gives the output of the function when it has ended. Rejects with the error that the function has thrown, with a
   * WorkerError if the worker has failed, or with the reason of a cancel. Calls start() itself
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
  /**
   * Emits events to the caller, and gives the events of the caller. An error of a listener ends the call with this error,
   * and the connector of the caller can then end the worker, because the function itself goes on
   */
  eventBus: IWorkerEventBus<EventOutput, EventInput>
}

/**
 * A function in a worker. The caller gets its result, or the error that it throws. If the call has ended before that, for
 * example by a cancel, nobody gets the result, and the error goes to the console, unless it is only the reaction to the
 * abort: the reason of abortSignal, or an AbortError
 */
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
  error: 'error',
  event: 'event',
} as const

export type WorkerFunctionResponseOutput<Output> = {
  type: typeof WorkerFunctionResponseType.output
  data: Output
}

/** The error that the function has thrown. Like the output, it tells the caller that the function has ended */
export type WorkerFunctionResponseError = {
  type: typeof WorkerFunctionResponseType.error
  error: ErrorSerialized
}

export type WorkerFunctionResponseEvent<
  EventOutput extends WorkerEvent<unknown>,
> = {
  type: typeof WorkerFunctionResponseType.event
  data: EventOutput
}

/** What the worker sends to the caller: events, and at the end the output of the function or the error that it has thrown */
export type WorkerFunctionResponse<
  Output,
  EventOutput extends WorkerEvent<unknown>,
> =
  | WorkerFunctionResponseOutput<Output>
  | WorkerFunctionResponseError
  | WorkerFunctionResponseEvent<EventOutput>

// endregion
