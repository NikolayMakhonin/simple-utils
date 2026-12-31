import { describe, expect, it } from 'vitest'
import { ManualPromise } from 'src/common/async/promise/ManualPromise'
import { createConnectDirect } from './-test/createConnectDirect'
import { createWorkerVite } from './create/createWorkerVite'
import {
  type WorkerFunctionRequest,
  WorkerFunctionRequestType,
  type WorkerFunctionResponse,
} from './function/types'
import { WorkerClientRequestType } from './types'
import { WorkerClient } from './WorkerClient'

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
})
