import type { IWorker } from '../types'
import { WorkerWeb } from './WorkerWeb'

/**
 * Creates a web worker that runs the script as a module. Rejects if the browser refuses the script at once, for example
 * because its URL is invalid. If the script fails later, also at its load, the worker fires an `error`. Each such error is
 * also written to the console
 */
// eslint-disable-next-line @typescript-eslint/require-await -- An error of `new Worker` has to be a rejection, as every error of createWorkerVite is
export async function createWorkerWeb(
  workerPathOrUrl: string | URL,
): Promise<IWorker> {
  const worker = new WorkerWeb(new Worker(workerPathOrUrl, { type: 'module' }))
  worker.on('error', error => {
    console.error(
      `[createWorkerWeb] error in the web worker of script (${String(workerPathOrUrl)})`,
      error,
    )
  })
  return worker
}
