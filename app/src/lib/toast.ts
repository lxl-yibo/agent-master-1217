export type ToastKind = 'error' | 'success' | 'info'

export interface ToastItem {
  id: number
  message: string
  kind: ToastKind
}

type ToastListener = (toast: ToastItem) => void

const listeners = new Set<ToastListener>()
let seq = 0

export function showToast(message: string, kind: ToastKind = 'info'): void {
  const toast: ToastItem = { id: ++seq, message, kind }
  listeners.forEach((listener) => listener(toast))
}

export function subscribeToast(listener: ToastListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
