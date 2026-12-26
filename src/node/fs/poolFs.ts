import { type IPool, Pool } from 'src/common/async/pool/Pool'

// Node.js runs file operations in 4 threads by default, however many CPUs the computer has. On one computer, reads and
// writes took about the same time with 8 to 128 slots. With 4 slots they took up to 1.4 times as long, and with 1 slot
// up to 4 times
// docs: https://docs.libuv.org/en/latest/threadpool.html
const SLOTS_COUNT = 16

/**
 * A pool for the file operations of the whole process. Each operation holds a slot of it while it runs, so only a
 * limited number of files is open at the same time
 */
export const poolFs: IPool = new Pool(SLOTS_COUNT)
