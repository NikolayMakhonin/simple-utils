// Vite removes this type, so the throw below runs on another line than in this file
type WorkerErrorOptions = { message: string }

const options: WorkerErrorOptions = { message: 'test worker error' }

throw new Error(options.message)
