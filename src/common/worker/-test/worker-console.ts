import { workerConsoleToPage } from '../workerConsoleToPage'

workerConsoleToPage()

console.log('logged', 1, { a: 1 })
console.assert(true, 'holds')
console.assert(false, 'fails')
// A counter belongs to the console that counts, so this call stays in the worker
console.count('counted')
console.error('%s with', 'Item', new Error('an error of the worker'))
// Tells the test that every call above has reached the page, because the messages arrive in the order of their sending
self.postMessage('end')
