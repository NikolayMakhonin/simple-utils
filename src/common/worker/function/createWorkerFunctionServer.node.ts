import type { IAbortSignalFast } from '@flemist/abort-controller-fast'
import { describe, expect, it, vi } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { calcMinifiedSize } from 'src/node/test/size/calcMinifiedSize'
import {
  WorkerClientRequestType,
  type WorkerServerResponse,
  WorkerServerResponseType,
} from '../types'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import { createWorkerFunctionServer } from './createWorkerFunctionServer'
import { WorkerFunctionRequestType } from './types'

describe('createWorkerFunctionServer', () => {
  it('an uncaught error of the thread ends the call, and the caller gets it once', async () => {
    const started = new ManualPromise<IAbortSignalFast>()
    const { port1, port2 } = new MessageChannel()
    const messageTypes: string[] = []
    const closed = new Promise<void>(resolve => {
      port2.addEventListener(
        'message',
        ({ data }: MessageEvent<WorkerServerResponse<unknown>>) => {
          messageTypes.push(data.type)
          if (data.type === WorkerServerResponseType.close) {
            resolve()
          }
        },
      )
      port2.start()
    })
    createWorkerFunctionServer<null, null>({
      func({ abortSignal }) {
        started.resolve(abortSignal)
        return new Promise<never>((_resolve, reject) => {
          abortSignal.subscribe(reject)
        })
      },
    })(port1)
    port2.postMessage({
      type: WorkerClientRequestType.data,
      data: { data: { type: WorkerFunctionRequestType.input, data: null } },
    })
    const abortSignal = await started.promise
    const onRejection = vi.fn()
    process.on('unhandledRejection', onRejection)
    process.emit('uncaughtExceptionMonitor', 'text' as unknown as Error)
    expect(abortSignal.reason).toEqual(
      new WorkerError(
        WorkerErrorType.fatalError,
        '[getWorkerFatalErrors] uncaught error: text',
        { cause: 'text' },
      ),
    )
    await closed
    expect(messageTypes).toEqual([
      WorkerServerResponseType.connected,
      WorkerServerResponseType.error,
      WorkerServerResponseType.close,
    ])
    // The function has failed at the abort, when its connection was closed already
    expect(onRejection).not.toHaveBeenCalled()
    process.off('unhandledRejection', onRejection)
  })

  it('size', async () => {
    expect(
      await calcMinifiedSize([
        new URL('./createWorkerFunctionServer.ts', import.meta.url),
      ]),
    ).toBeLessThanOrEqual(2078)
  })
})
