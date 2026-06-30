"use client"

import * as React from "react"
import { Download, RefreshCw, X } from "lucide-react"

import { Button } from "@/components/ui/button"

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>
}

/**
 * PWA Installer
 *
 * - Registers the service worker at /sw.js
 * - Catches the browser's `beforeinstallprompt` and exposes an in-app
 *   install button (Android Chrome, Samsung Internet, Edge)
 * - Surfaces SW updates as a toast so users reload to get the new shell
 *
 * The install button is bottom-right and only renders when the browser
 * has actually offered an install (i.e. PWA install criteria are met).
 */
export function PWAInstaller() {
  const [installPrompt, setInstallPrompt] =
    React.useState<BeforeInstallPromptEvent | null>(null)
  const [showButton, setShowButton] = React.useState(false)
  const [updateAvailable, setUpdateAvailable] = React.useState(false)
  const [dismissed, setDismissed] = React.useState(false)

  // Register the service worker
  React.useEffect(() => {
    if (typeof window === "undefined") return
    if (!("serviceWorker" in navigator)) return

    // Only register on the funnel or production — not in raw localhost
    // (dev HMR breaks the SW)
    const isHttps = window.location.protocol === "https:"
    const isLocalhost = window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1"
    if (!isHttps && !isLocalhost) return

    const onLoad = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          // If a new SW is waiting, surface it
          if (reg.waiting) setUpdateAvailable(true)
          reg.addEventListener("updatefound", () => {
            const sw = reg.installing
            if (!sw) return
            sw.addEventListener("statechange", () => {
              if (sw.state === "installed" && navigator.serviceWorker.controller) {
                setUpdateAvailable(true)
              }
            })
          })
        })
        .catch((err) => {
          console.warn("[PWA] SW registration failed:", err)
        })
    }

    // Track controller change — when the new SW takes over, reload to get fresh shell
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (dismissed) return
      window.location.reload()
    })

    if (document.readyState === "complete") onLoad()
    else window.addEventListener("load", onLoad, { once: true })
  }, [dismissed])

  // Catch the install prompt
  React.useEffect(() => {
    if (typeof window === "undefined") return
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
      setShowButton(true)
    }
    window.addEventListener("beforeinstallprompt", handler)
    return () => window.removeEventListener("beforeinstallprompt", handler)
  }, [])

  // Auto-hide install button once installed
  React.useEffect(() => {
    if (typeof window === "undefined") return
    const handler = () => setShowButton(false)
    window.addEventListener("appinstalled", handler)
    return () => window.removeEventListener("appinstalled", handler)
  }, [])

  const handleInstall = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === "accepted") setShowButton(false)
    setInstallPrompt(null)
  }

  const applyUpdate = () => {
    setDismissed(true)
    navigator.serviceWorker.getRegistration().then((reg) => {
      reg?.waiting?.postMessage("SKIP_WAITING")
    })
  }

  if (!showButton && !updateAvailable) return null

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 sm:bottom-6 sm:right-6">
      {updateAvailable && (
        <div className="flex items-center gap-2 rounded-lg border border-[#00E5FF]/40 bg-[#0D0F14]/95 p-3 shadow-lg backdrop-blur-sm">
          <RefreshCw className="h-4 w-4 shrink-0 text-[#00E5FF]" />
          <div className="flex-1">
            <p className="font-mono text-xs font-medium text-white">
              Update available
            </p>
            <p className="text-[10px] text-[#94A3B8]">
              Reload to get the latest version.
            </p>
          </div>
          <Button
            size="sm"
            onClick={applyUpdate}
            className="h-7 bg-[#00E5FF] text-xs text-[#0D0F14] hover:bg-[#00B8D4]"
          >
            Reload
          </Button>
          <button
            onClick={() => setUpdateAvailable(false)}
            className="text-[#94A3B8] hover:text-white"
            aria-label="Dismiss update notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {showButton && (
        <div className="flex items-center gap-2 rounded-lg border border-[#1E293B] bg-[#0D0F14]/95 p-3 shadow-lg backdrop-blur-sm">
          <Download className="h-4 w-4 shrink-0 text-[#00E5FF]" />
          <div className="flex-1">
            <p className="font-mono text-xs font-medium text-white">
              Install Command Dashboard
            </p>
            <p className="text-[10px] text-[#94A3B8]">
              Add to your home screen for instant access.
            </p>
          </div>
          <Button
            size="sm"
            onClick={handleInstall}
            className="h-7 bg-[#00E5FF] text-xs text-[#0D0F14] hover:bg-[#00B8D4]"
          >
            Install
          </Button>
          <button
            onClick={() => setShowButton(false)}
            className="text-[#94A3B8] hover:text-white"
            aria-label="Dismiss install prompt"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
