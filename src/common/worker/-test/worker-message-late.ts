import { parentPort } from 'worker_threads'

setTimeout(() => {
  parentPort!.postMessage(1n)
}, 100)
setTimeout(() => {
  parentPort!.postMessage(2n)
}, 200)
