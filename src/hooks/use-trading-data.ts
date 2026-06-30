import { useEffect } from 'react'
import { useTradingStore } from '@/stores/trading-store'

interface UseTradingDataOptions {
  pollInterval?: number
  enabled?: boolean
}

export function useTradingData(options: UseTradingDataOptions = {}) {
  const { pollInterval = 3000, enabled = true } = options
  
  const { 
    fetchTradingData, 
    loading, 
    error, 
    lastUpdate,
    botRunning,
    setBotRunning,
  } = useTradingStore()

  // Initial fetch
  useEffect(() => {
    if (enabled) {
      fetchTradingData()
    }
  }, [enabled, fetchTradingData])

  // Polling
  useEffect(() => {
    if (!enabled) return

    const interval = setInterval(() => {
      fetchTradingData()
    }, pollInterval)

    return () => clearInterval(interval)
  }, [enabled, pollInterval, fetchTradingData])

  // Bot control handlers
  const handleBotStart = async () => {
    try {
      // TODO: Call actual bot start API
      setBotRunning(true)
    } catch (error) {
      console.error('Failed to start bot:', error)
    }
  }

  const handleBotStop = async () => {
    try {
      // TODO: Call actual bot stop API
      setBotRunning(false)
    } catch (error) {
      console.error('Failed to stop bot:', error)
    }
  }

  const handleBotRestart = async () => {
    await handleBotStop()
    setTimeout(() => handleBotStart(), 1000)
  }

  return {
    loading,
    error,
    lastUpdate,
    botRunning,
    onBotStart: handleBotStart,
    onBotStop: handleBotStop,
    onBotRestart: handleBotRestart,
  }
}
