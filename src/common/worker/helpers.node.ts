import { describe, expect, it, vi } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import { createConnectDirect } from './-test/createConnectDirect'
import { createWorkerVite } from './create/createWorkerVite'
import {
  type WorkerFunctionRequest,
  WorkerFunctionRequestType,
  type WorkerFunctionResponse,
} from './function/types'
import {
  getWorkerFatalErrors,
  isWebWorker,
  refuseWorkerConnection,
} from './helpers'
import { WorkerClientRequestType, WorkerServerResponseType } from './types'
import { WorkerClient } from './WorkerClient'
import { WorkerError, WorkerErrorType } from './WorkerError'

describe('isWebWorker', () => {
  it('false outside browsers', () => {
    expect(isWebWorker()).toBe(false)
  })
})

describe('getWorkerFatalErrors', () => {
  it('lets Node.js end a worker thread after an error that no call catches', async () => {
    const worker = await createWorkerVite(
      new URL('./-test/worker.ts', import.meta.url),
    )
    try {
      const firstError = new ManualPromise<Error>()
      worker.on('error', error => {
        firstError.resolve(error)
      })
      const client = new WorkerClient<
        WorkerFunctionRequest<null, never>,
        WorkerFunctionResponse<null, never>
      >({ connectionName: 'fatal', connect: createConnectDirect(worker) })
      await client.connect()
      client.emit({
        type: WorkerClientRequestType.data,
        data: { data: { type: WorkerFunctionRequestType.input, data: null } },
      })
      // The creating thread gets the uncaught error of a worker thread only if the error ends that thread
      expect((await firstError.promise).cause).toMatchObject({
        message: '[test] fatal',
      })
    } finally {
      await worker.terminate()
    }
  })

  it('listens to the process as long as it has listeners, and tells them that the thread is about to end', () => {
    const exitListeners = process.listeners('beforeExit')
    const errorListeners = process.listeners('uncaughtExceptionMonitor')
    const listener = vi.fn()
    const unsubscribe = getWorkerFatalErrors().subscribe(listener)
    const onBeforeExit = process
      .listeners('beforeExit')
      .find(o => !exitListeners.includes(o))
    onBeforeExit!(0)
    expect(listener.mock.calls).toEqual([
      [
        new WorkerError(
          WorkerErrorType.closed,
          '[getWorkerFatalErrors] worker closed',
        ),
      ],
    ])
    unsubscribe()
    expect(process.listeners('beforeExit')).toEqual(exitListeners)
    expect(process.listeners('uncaughtExceptionMonitor')).toEqual(
      errorListeners,
    )
  })

  it('gives an uncaught error, or another thrown value, as the cause, and its text in the message', () => {
    const listener = vi.fn()
    const unsubscribe = getWorkerFatalErrors().subscribe(listener)
    const error = new Error('msg')
    const thrownValues: [thrown: unknown, text: string][] = [
      [error, 'Error: msg'],
      ['text', 'text'],
      [null, 'null'],
      [undefined, 'undefined'],
      [{ a: 1 }, '[object Object]'],
    ]
    for (const [thrown] of thrownValues) {
      process.emit('uncaughtExceptionMonitor', thrown as Error)
    }
    unsubscribe()
    process.emit('uncaughtExceptionMonitor', error)
    expect(listener.mock.calls).toEqual(
      thrownValues.map(([cause, text]) => [
        new WorkerError(
          WorkerErrorType.fatalError,
          `[getWorkerFatalErrors] uncaught error: ${text}`,
          { cause },
        ),
      ]),
    )
  })
})

describe('refuseWorkerConnection', () => {
  it('sends the error and the close, and then closes the port', async () => {
    const { port1, port2 } = new MessageChannel()
    const messages: unknown[] = []
    const portClosed = new Promise(resolve => {
      port2.addEventListener('message', ({ data }) => {
        messages.push(data)
      })
      port2.addEventListener('close', resolve)
      port2.start()
    })
    refuseWorkerConnection(
      port1,
      new WorkerError(WorkerErrorType.closed, 'msg'),
    )
    await portClosed
    expect(messages).toMatchObject([
      {
        type: WorkerServerResponseType.error,
        error: { props: { message: 'msg' } },
      },
      { type: WorkerServerResponseType.close },
    ])
  })
})

describe('helpers', () => {
  it('size', async () => {
    expect(
      await calcMinifiedSize([new URL('./helpers.ts', import.meta.url)]),
    ).toBeLessThanOrEqual(1443)
  })
})
