import { WorkerNode } from './WorkerNode'
import { type IWorker, WorkerError, WorkerErrorType } from '../types'
import { formatAny } from 'src/common/string/format/format-any'

// The module name is in a variable, so that bundlers cannot follow the import.
// A bundler that follows the import would put Vite into the build of this library
// and into the bundle of every app that uses createWorkerVite.
// Vite must be loaded from the node_modules of the app
const VITE_MODULE_NAME = 'vite'

async function _createWorkerVite(
  workerPathOrUrl: string | URL,
  configFile: string | undefined,
): Promise<IWorker> {
  const [{ Worker: NodeWorker }, { fileURLToPath }] = await Promise.all([
    import('worker_threads'),
    import('url'),
    // Vite is loaded in this thread too: the process can crash when a worker thread
    // exits while it is the only thread that has loaded Vite's native addon
    // see: https://github.com/napi-rs/package-template/issues/308
    import(/* @vite-ignore */ VITE_MODULE_NAME),
  ])
  const viteWorkerUrl = new URL(
    './-res/vite-worker.mjs?no-inline',
    import.meta.url,
  )
  const nodeWorker = new NodeWorker(fileURLToPath(viteWorkerUrl), {
    workerData: {
      scriptPath:
        workerPathOrUrl instanceof URL
          ? fileURLToPath(workerPathOrUrl)
          : workerPathOrUrl,
      configFile,
    },
  })
  const worker = new WorkerNode(nodeWorker)
  worker.on('error', error => {
    console.error(
      `[createWorkerVite] error in the worker thread` +
        ` of script (${String(workerPathOrUrl)})`,
      error,
    )
  })

  await new Promise<void>((resolve, reject) => {
    function unsubscribe() {
      worker.off('message', onMessage)
      worker.off('error', onError)
    }
    function onMessage(message: any) {
      unsubscribe()
      if (message === 'ready') {
        resolve()
      } else {
        void worker.terminate()
        reject(
          new WorkerError(
            WorkerErrorType.messageError,
            `[createWorkerVite] the worker thread posted a message` +
              ` before 'ready': ${formatAny(message)}`,
          ),
        )
      }
    }
    function onError(error: Error) {
      unsubscribe()
      reject(error)
    }
    worker.on('message', onMessage)
    worker.on('error', onError)
  })

  return worker
}

let prevCreateWorkerVitePromise: Promise<IWorker> | null = null

export type CreateWorkerViteOptions = {
  /**
   * The vite config file of the thread, resolved against the working directory
   * as Vite resolves configFile; without it, the thread finds the config
   * of the project as Vite does. Each thread loads its config at its start,
   * so a config with exclusively what the script needs makes the start shorter
   */
  configFile?: null | string
}

/**
 * Starts a Node.js worker thread that runs the source file (TypeScript, etc)
 * through the Vite installed in the project, with the vite config of the project
 * or the configFile of the options.
 * Concurrent calls start their threads one after another.
 * Resolves after the file has been imported.
 * Rejects when the file throws, exits or posts a message during the import
 */
export async function createWorkerVite(
  workerPathOrUrl: string | URL,
  options?: null | CreateWorkerViteOptions,
): Promise<IWorker> {
  const configFile = options?.configFile ?? undefined
  // Starts the threads one after another: with Vite 6, threads that started Vite
  // at the same time crashed the whole process in 5 of 12 attempts (heap corruption),
  // one after another in none of 12.
  // With Vite 8 none of 24 attempts crashed, but the peer dependency allows Vite 6
  if (prevCreateWorkerVitePromise) {
    prevCreateWorkerVitePromise = prevCreateWorkerVitePromise.then(
      () => _createWorkerVite(workerPathOrUrl, configFile),
      () => _createWorkerVite(workerPathOrUrl, configFile),
    )
  } else {
    prevCreateWorkerVitePromise = _createWorkerVite(workerPathOrUrl, configFile)
  }
  return prevCreateWorkerVitePromise
}
