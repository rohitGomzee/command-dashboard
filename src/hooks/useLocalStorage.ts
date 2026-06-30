"use client"

import * as React from "react"

/**
 * useLocalStorage — React state synced to localStorage.
 * SSR-safe: reads from storage only after mount.
 * Accepts a serializer/deserializer so we can store non-JSON types later.
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T | (() => T)
): [T, React.Dispatch<React.SetStateAction<T>>, () => void] {
  const [value, setValue] = React.useState<T>(() => {
    if (typeof window === "undefined") {
      return typeof initialValue === "function"
        ? (initialValue as () => T)()
        : initialValue
    }
    return typeof initialValue === "function"
      ? (initialValue as () => T)()
      : initialValue
  })

  // Hydrate from localStorage on mount
  React.useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const stored = window.localStorage.getItem(key)
      if (stored !== null) {
        setValue(JSON.parse(stored) as T)
      }
    } catch (err) {
      console.warn(`[useLocalStorage] Failed to read key "${key}":`, err)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Write to localStorage on value change
  React.useEffect(() => {
    if (typeof window === "undefined") return
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch (err) {
      console.warn(`[useLocalStorage] Failed to write key "${key}":`, err)
    }
  }, [key, value])

  // Listen for changes from other tabs
  React.useEffect(() => {
    if (typeof window === "undefined") return
    function onStorage(e: StorageEvent) {
      if (e.key !== key || e.newValue === null) return
      try {
        setValue(JSON.parse(e.newValue) as T)
      } catch {
        /* ignore */
      }
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [key])

  const reset = React.useCallback(() => {
    setValue(
      typeof initialValue === "function"
        ? (initialValue as () => T)()
        : initialValue
    )
  }, [initialValue])

  return [value, setValue, reset]
}
