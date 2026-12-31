import { describe, expect, it } from 'vitest'
import type {
  WorkerFunctionTestBusyInput,
  WorkerFunctionTestBusyOutput,
} from './-test/types'
import { createWorkerConnectPool } from './connect/createWorkerConnectPool'
import { createWorkerVite } from './create/createWorkerVite'
import { createWorkerFunctionClient } from './function/createWorkerFunctionClient'
import { WorkerError } from './WorkerError'

describe('workerFunction', () => {
  it('a call ends with an error when its thread ends without a message, and the call that waits gets a new thread', async () => {
    const pool = createWorkerConnectPool({
      createWorker: () =>
        createWorkerVite(new URL('./-test/worker.ts', import.meta.url)),
      maxCount: 1,
    })
    try {
      const exit = createWorkerFunctionClient<null, null>({
        connect: pool.connect,
        connectionName: 'exit',
      })
      const busy = createWorkerFunctionClient<
        WorkerFunctionTestBusyInput,
        WorkerFunctionTestBusyOutput
      >({ connect: pool.connect, connectionName: 'busy' })
      const exitEnd = exit({ data: { data: null } }).end()
      const waitingEnd = busy({ data: { data: { holdTime: 0 } } }).end()
      await expect(exitEnd).rejects.toBeInstanceOf(WorkerError)
      expect((await waitingEnd).data.startCount).toBe(1)
    } finally {
      await pool.terminate()
    }
  })
})
