import { delay } from 'src/common/async/wait/delay'

let delayOnErrorPromise: Promise<void> | null = null
let delayOnErrorTime: number | null = null

export function delayOnErrorSet(time: number) {
  delayOnErrorTime = time
}

export function delayOnErrorCall() {
  if (delayOnErrorPromise) {
    return delayOnErrorPromise
  }
  const delayOnErrorEnv = process.env.DELAY_ON_ERROR
  // Number gives NaN for a text that is not a number as a whole,
  // while parseInt would read 30 from 30s
  const _delayOnErrorTime =
    delayOnErrorTime ?? (delayOnErrorEnv ? Number(delayOnErrorEnv) : 0)
  // NaN goes on to delay, whose throw the catch below logs
  if (_delayOnErrorTime <= 0) {
    return
  }
  try {
    delayOnErrorPromise = delay(_delayOnErrorTime)
  } catch (error) {
    // A delay on error runs while a failed test is handled.
    // A throw there would replace the error of that test
    console.error(
      '[test][delayOnError] the delay did not start' +
        `; delayOnErrorTime: ${delayOnErrorTime}` +
        `; DELAY_ON_ERROR: ${delayOnErrorEnv}`,
      error,
    )
    return
  }
  console.log(`[test][delayOnError] Delay on error: ${_delayOnErrorTime} ms`)
  return delayOnErrorPromise
}

export function delayOnErrorWait() {
  return delayOnErrorPromise
}
