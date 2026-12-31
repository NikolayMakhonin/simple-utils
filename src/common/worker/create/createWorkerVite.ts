import { Locker } from 'src/common/async/Locker'
import { formatAny } from 'src/common/string/format/format-any'
import type { IWorker } from './types'
import { WorkerError, WorkerErrorType } from '../WorkerError'
import { WorkerNode } from './WorkerNode'

// A bundler cannot follow an import whose module name is in a variable. Otherwise it would put Vite into the build of this
// library, and into the bundle of every app that uses createWorkerVite. Vite has to come from the node_modules of the app
const VITE_MODULE_NAME = 'vite'

export type CreateWorkerViteOptions = {
  /**
   * The config file of Vite for the thread. A relative path is resolved against the working directory. Each thread loads
   * its config at its start, so a config with only what the script needs makes the start shorter. Default: the config of
   * the project, which Vite finds itself
   */
  configFile?: null | string
}

// Threads that started Vite 6 at the same time crashed the whole process in 5 of 12 attempts (heap corruption), and in
// none of 12 when they started one after another. With Vite 8, none of 24 attempts crashed, but the peer dependency also
// allows Vite 6
const locker = /* @__PURE__ */ new Locker()

/**
 * Starts a worker thread of Node.js that runs a source file, for example of TypeScript, through the Vite that the project
 * has installed. Resolves when the thread has run the file. Rejects with a WorkerError if the file throws, ends the
 * thread, or posts a message before that. An error that the file throws is the cause of the WorkerError.
 * Each error of the thread is also written to the console. Calls at the same time start their threads one after another
 */
export function createWorkerVite(
  workerPathOrUrl: string | URL,
  options?: null | CreateWorkerViteOptions,
): Promise<IWorker> {
  const configFile = options?.configFile ?? undefined
  return locker.lock(() => startWorkerVite(workerPathOrUrl, configFile))
}

async function startWorkerVite(
  workerPathOrUrl: string | URL,
  configFile: undefined | string,
): Promise<IWorker> {
  const [{ Worker: NodeWorker }, { fileURLToPath }] = await Promise.all([
    import('worker_threads'),
    import('url'),
    // This thread loads Vite too. The process can crash when a worker thread ends while no other thread has loaded the
    // native addon of Vite
    // see: https://github.com/napi-rs/package-template/issues/308
    import(/* @vite-ignore */ VITE_MODULE_NAME),
  ])
  const viteWorkerUrl = new URL(
    './-res/vite-worker.mjs?no-inline',
    import.meta.url,
  )
  const scriptPath =
    workerPathOrUrl instanceof URL
      ? fileURLToPath(workerPathOrUrl)
      : workerPathOrUrl
  const worker = new WorkerNode(
    new NodeWorker(fileURLToPath(viteWorkerUrl), {
      workerData: { scriptPath, configFile },
    }),
  )
  worker.on('error', error => {
    console.error(
      `[createWorkerVite] error in the worker thread of script (${String(workerPathOrUrl)})`,
      error,
    )
  })
  await waitReady(worker)
  return worker
}

/** Waits for the message `ready`, which vite-worker.mjs sends when it has run the script */
function waitReady(worker: IWorker): Promise<void> {
  return new Promise((resolve, reject) => {
    function onMessage(message: unknown): void {
      worker.off('message', onMessage)
      if (message === 'ready') {
        resolve()
        return
      }
      // The caller gets no worker, so nobody else could end it
      void worker.terminate()
      reject(
        new WorkerError(
          WorkerErrorType.messageError,
          `[createWorkerVite] the worker thread posted a message before 'ready': ${formatAny(message)}`,
        ),
      )
    }

    worker.on('message', onMessage)
    // This listener stays, because `reject` does nothing after the promise has settled
    worker.on('error', reject)
  })
}
