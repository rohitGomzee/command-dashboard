import { useEffect, useRef, useState } from 'react'

export interface GatewayMessage {
  type: 'system' | 'agent' | 'trading' | 'cron' | 'heartbeat'
  payload: any
  timestamp: string
}

interface UseGatewayWSOptions {
  url?: string
  reconnectInterval?: number
  maxReconnectAttempts?: number
  onMessage?: (message: GatewayMessage) => void
  onStatusChange?: (connected: boolean) => void
}

export function useGatewayWS(options: UseGatewayWSOptions = {}) {
  const {
    url = 'ws://localhost:18789',
    reconnectInterval = 3000,
    maxReconnectAttempts = 10,
    onMessage,
    onStatusChange,
  } = options

  const [connected, setConnected] = useState(false)
  const [lastMessage, setLastMessage] = useState<GatewayMessage | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const reconnectAttemptsRef = useRef(0)

  useEffect(() => {
    function connect() {
      try {
        const ws = new WebSocket(url)
        wsRef.current = ws

        ws.onopen = () => {
          console.log('[Gateway WS] Connected to', url)
          setConnected(true)
          reconnectAttemptsRef.current = 0
          onStatusChange?.(true)
        }

        ws.onclose = (event) => {
          console.log('[Gateway WS] Disconnected', event.code, event.reason)
          setConnected(false)
          onStatusChange?.(false)

          // Attempt reconnection
          if (reconnectAttemptsRef.current < maxReconnectAttempts) {
            reconnectAttemptsRef.current++
            console.log(`[Gateway WS] Reconnecting... attempt ${reconnectAttemptsRef.current}/${maxReconnectAttempts}`)
            reconnectTimeoutRef.current = setTimeout(connect, reconnectInterval)
          } else {
            console.error('[Gateway WS] Max reconnection attempts reached')
          }
        }

        ws.onerror = (error) => {
          console.error('[Gateway WS] Error:', error)
        }

        ws.onmessage = (event) => {
          try {
            const message: GatewayMessage = JSON.parse(event.data)
            setLastMessage(message)
            onMessage?.(message)
          } catch (err) {
            console.error('[Gateway WS] Failed to parse message:', err)
          }
        }
      } catch (err) {
        console.error('[Gateway WS] Failed to create WebSocket:', err)
      }
    }

    connect()

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
      }
      if (wsRef.current) {
        wsRef.current.close()
      }
    }
  }, [url, reconnectInterval, maxReconnectAttempts, onMessage, onStatusChange])

  const sendMessage = (message: Partial<GatewayMessage>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const fullMessage: GatewayMessage = {
        type: message.type || 'system',
        payload: message.payload || {},
        timestamp: new Date().toISOString(),
      }
      wsRef.current.send(JSON.stringify(fullMessage))
    } else {
      console.warn('[Gateway WS] Cannot send message - not connected')
    }
  }

  return {
    connected,
    lastMessage,
    sendMessage,
  }
}
