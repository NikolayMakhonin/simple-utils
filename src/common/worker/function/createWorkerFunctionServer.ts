import { AbortControllerFast, AbortError } from '@flemist/abort-controller-fast'
import { Subject } from 'src/common/rx'
import { emitHandlingErrors } from 'src/common/rx/emitHandlingErrors'
import { logErrorAfterEnd } from '../logErrorAfterEnd'
import { serializeError } from '../serializeError'
import {
  type IMessagePort,
  type WorkerData,
  type WorkerEvent,
  type WorkerServerHandler,
  type WorkerServerRequest,
  WorkerServerRequestType,
  WorkerServerResponseType,
} from '../types'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import { WorkerServer, WorkerServerStatus } from '../WorkerServer'
import {
  type WorkerFunctionRequest,
  WorkerFunctionRequestType,
  type WorkerFunctionResponse,
  WorkerFunctionResponseType,
  type WorkerFunctionServer,
} from './types'

// The reasons with which the signal of a function aborts when nothing has failed. All calls share these errors
const ABORT_REASON_ENDED = /* @__PURE__ */ new AbortError(
  '[createWorkerFunctionServer] the function has ended',
)
const ABORT_REASON_CLOSED = /* @__PURE__ */ new AbortError(
  '[createWorkerFunctionServer] the caller has cancelled the call or is gone',
)

export type CreateWorkerFunctionServerOptions<
  Input,
  Output,
  EventInput extends WorkerEvent<unknown> = never,
  EventOutput extends WorkerEvent<unknown> = never,
> = {
  func: WorkerFunctionServer<Input, Output, EventInput, EventOutput>
}

/** Gives a handler for workerServerRegister that runs func once for each connection */
export function createWorkerFunctionServer<
  Input,
  Output,
  EventInput extends WorkerEvent<unknown> = never,
  EventOutput extends WorkerEvent<unknown> = never,
>({
  func,
}: CreateWorkerFunctionServerOptions<
  Input,
  Output,
  EventInput,
  EventOutput
>): WorkerServerHandler {
  return messagePort => {
    new ServerFunctionCall(func, messagePort).connect()
  }
}

/** One call of a function from the side of the worker */
class ServerFunctionCall<
  Input,
  Output,
  EventInput extends WorkerEvent<unknown>,
  EventOutput extends WorkerEvent<unknown>,
> {
  readonly #func: WorkerFunctionServer<Input, Output, EventInput, EventOutput>
  readonly #server: WorkerServer<
    WorkerFunctionRequest<Input, EventInput>,
    WorkerFunctionResponse<Output, EventOutput>
  >
  readonly #abortController = new AbortControllerFast()
  readonly #events = new Subject<EventInput>()
  #isStarted = false

  constructor(
    func: WorkerFunctionServer<Input, Output, EventInput, EventOutput>,
    messagePort: IMessagePort,
  ) {
    this.#func = func
    this.#server = new WorkerServer({ messagePort })
  }

  connect(): void {
    this.#server.subscribe(event => {
      this.#onEvent(event)
    })
    this.#server.connect()
  }

  #onEvent(
    event: WorkerServerRequest<WorkerFunctionRequest<Input, EventInput>>,
  ): void {
    switch (event.type) {
      case WorkerServerRequestType.data:
        this.#onRequest(event.data)
        break
      case WorkerServerRequestType.close:
        this.#abortController.abort(ABORT_REASON_CLOSED)
        // A running function should end by itself at the abort, and the caller waits for that
        if (!this.#isStarted) {
          this.#server.close()
        }
        break
      case WorkerServerRequestType.error:
        // The caller has got this error of the worker already, from the server
        this.#end(event.error)
        break
      default:
        this.#endWithError(
          new WorkerError(
            WorkerErrorType.messageError,
            `[createWorkerFunctionServer] unexpected event: ${JSON.stringify(event)}`,
          ),
        )
    }
  }

  #onRequest({
    data: request,
    transferList,
  }: WorkerData<WorkerFunctionRequest<Input, EventInput>>): void {
    // In Node.js, a message that the caller has sent before the close can come after it
    if (this.#server.status === WorkerServerStatus.closed) {
      return
    }
    switch (request.type) {
      case WorkerFunctionRequestType.input:
        if (this.#isStarted) {
          this.#endWithError(
            new WorkerError(
              WorkerErrorType.messageError,
              '[createWorkerFunctionServer] already running',
            ),
          )
        } else {
          void this.#run({ data: request.data, transferList })
        }
        break
      case WorkerFunctionRequestType.event:
        // An error of a listener ends this call alone. If it were thrown here, nothing would catch it, and the whole worker
        // would end
        emitHandlingErrors(this.#events, request.data, error => {
          this.#endWithError(error)
        })
        break
      default:
        this.#endWithError(
          new WorkerError(
            WorkerErrorType.messageError,
            `[createWorkerFunctionServer] unexpected request: ${JSON.stringify(request)}`,
          ),
        )
    }
  }

  async #run(data: WorkerData<Input>): Promise<void> {
    this.#isStarted = true
    const { signal: abortSignal } = this.#abortController
    try {
      const output = await this.#func({
        data,
        abortSignal,
        eventBus: {
          abortSignal,
          subscribe: listener => this.#events.subscribe(listener),
          emit: event => {
            this.#send(
              { type: WorkerFunctionResponseType.event, data: event },
              'data' in event ? event.data.transferList : null,
            )
          },
        },
      })
      this.#send(
        { type: WorkerFunctionResponseType.output, data: output.data },
        output.transferList,
      )
    } catch (error) {
      // The function has ended with this error, or its output could not be sent. So the error goes as a response of the
      // call, by which the caller knows that the worker is free. An error that ends the call while the function runs
      // goes by #endWithError
      this.#send(
        {
          type: WorkerFunctionResponseType.error,
          error: serializeError(error),
        },
        null,
      )
      this.#end(error)
      return
    }
    this.#end(ABORT_REASON_ENDED)
  }

  #send(
    response: WorkerFunctionResponse<Output, EventOutput>,
    transferList: WorkerData<unknown>['transferList'],
  ): void {
    this.#server.emit({
      type: WorkerServerResponseType.data,
      data: { data: response, transferList },
    })
  }

  /** Ends the call with an error, which the caller gets too */
  #endWithError(error: unknown): void {
    this.#server.emit({
      type: WorkerServerResponseType.error,
      error: serializeError(error),
    })
    this.#end(error)
  }

  #end(reason: unknown): void {
    logErrorAfterEnd(
      'createWorkerFunctionServer',
      reason,
      this.#abortController.signal,
    )
    // Comes before the abort. If the abort throws an error of the function, the caller must still learn about the end
    this.#server.close()
    this.#abortController.abort(reason)
  }
}
