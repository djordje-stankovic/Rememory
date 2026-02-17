import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export type ToastType = 'success' | 'error' | 'info' | 'warning'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastOptions {
  duration?: number
  action?: ToastAction
}

export interface Toast {
  id: number
  type: ToastType
  message: string
  duration: number
  createdAt: number
  action?: ToastAction
}

let toastIdCounter = 0

export const useToastStore = defineStore('toast', () => {
  const toasts = ref<Toast[]>([])

  const activeToasts = computed(() => toasts.value)

  function show(message: string, type: ToastType = 'info', options?: ToastOptions | number) {
    const id = ++toastIdCounter

    // Handle both old signature (duration as number) and new signature (options object)
    const opts: ToastOptions = typeof options === 'number'
      ? { duration: options }
      : (options || {})

    const duration = opts.duration ?? 4000

    const toast: Toast = {
      id,
      type,
      message,
      duration,
      createdAt: Date.now(),
      action: opts.action
    }

    toasts.value.push(toast)

    // Auto-remove after duration (longer if there's an action)
    const actualDuration = opts.action ? Math.max(duration, 6000) : duration
    if (actualDuration > 0) {
      setTimeout(() => {
        dismiss(id)
      }, actualDuration)
    }

    return id
  }

  function success(message: string, options?: ToastOptions | number) {
    return show(message, 'success', options)
  }

  function error(message: string, options?: ToastOptions | number) {
    const opts = typeof options === 'number' ? { duration: options } : (options || {})
    return show(message, 'error', { ...opts, duration: opts.duration ?? 6000 })
  }

  function info(message: string, options?: ToastOptions | number) {
    return show(message, 'info', options)
  }

  function warning(message: string, options?: ToastOptions | number) {
    const opts = typeof options === 'number' ? { duration: options } : (options || {})
    return show(message, 'warning', { ...opts, duration: opts.duration ?? 5000 })
  }

  function dismiss(id: number) {
    const index = toasts.value.findIndex(t => t.id === id)
    if (index !== -1) {
      toasts.value.splice(index, 1)
    }
  }

  function dismissAll() {
    toasts.value = []
  }

  return {
    toasts: activeToasts,
    show,
    success,
    error,
    info,
    warning,
    dismiss,
    dismissAll,
  }
})
