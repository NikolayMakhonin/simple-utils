export type Alert = typeof alert

/**
 * Replaces window.alert by a call of handler, which gets the original alert and the message, so that the handler
 * decides what to show; returns a function that puts the original alert back
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- The DOM types give the message of alert the type any, and
   unknown would reject a handler that takes a string */
export function alertReplace(
  handler: (alert: Alert, message: any) => void,
): () => void {
  const alertOriginal = alert

  window.alert = (message: unknown) => handler(alertOriginal, message)

  return () => {
    window.alert = alertOriginal
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
