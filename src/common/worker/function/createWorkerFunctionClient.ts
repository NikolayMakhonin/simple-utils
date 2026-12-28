import type { WorkerConnect, WorkerEvent } from '../types'
import { WorkerClient } from '../WorkerClient'
import type { WorkerFunctionClient } from './types'
import { WorkerFunctionCall } from './WorkerFunctionCall'

export type CreateWorkerFunctionClientOptions = {
  /** Opens a connection for each call */
  connect: WorkerConnect
  /** The name under which the worker has registered the function */
  connectionName: string
}

/** Gives a function that calls a function of createWorkerFunctionServer in a worker */
export function createWorkerFunctionClient<
  Input,
  Output,
  EventInput extends WorkerEvent<unknown> = never,
  EventOutput extends WorkerEvent<unknown> = never,
>({
  connect,
  connectionName,
}: CreateWorkerFunctionClientOptions): WorkerFunctionClient<
  Input,
  Output,
  EventInput,
  EventOutput
> {
  return ({ data, abortSignal }) =>
    new WorkerFunctionCall({
      client: new WorkerClient({ connectionName, connect, abortSignal }),
      input: data,
      abortSignal,
    })
}
