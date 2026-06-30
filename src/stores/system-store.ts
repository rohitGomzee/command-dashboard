import { create } from 'zustand'

export interface Agent {
  id: string
  name: string
  role: string
  status: 'active' | 'idle' | 'offline'
  lastActive: string | null
}

export interface ServiceHealth {
  name: string
  status: 'operational' | 'degraded' | 'down' | 'unknown'
  port?: number
  uptime?: string
  load?: number
}

export interface SystemState {
  // Gateway WS
  gatewayConnected: boolean
  lastGatewayMessage: any | null
  
  // Services
  services: ServiceHealth[]
  
  // Agents
  agents: Agent[]
  activeAgents: number
  
  // Cron jobs
  cronJobs: any[]
  
  // Status
  lastUpdate: Date | null
  loading: boolean
  error: string | null
}

export interface SystemActions {
  setGatewayConnected: (connected: boolean) => void
  setGatewayMessage: (message: any) => void
  setServices: (services: ServiceHealth[]) => void
  setAgents: (agents: Agent[]) => void
  setCronJobs: (jobs: any[]) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  fetchSystemData: () => Promise<void>
  checkHealth: () => Promise<void>
}

export const useSystemStore = create<SystemState & SystemActions>((set, get) => ({
  // Initial state
  gatewayConnected: false,
  lastGatewayMessage: null,
  
  services: [
    { name: 'Order Gateway', status: 'unknown', port: 18789 },
    { name: 'Market Data Feed', status: 'unknown', port: 11434 },
    { name: 'Risk Engine', status: 'unknown' },
    { name: 'Settlement Service', status: 'unknown' },
    { name: 'FIX Connectivity', status: 'unknown' },
    { name: 'Clearing API', status: 'unknown' },
  ],
  
  agents: [],
  activeAgents: 0,
  
  cronJobs: [],
  
  lastUpdate: null,
  loading: false,
  error: null,

  // Actions
  setGatewayConnected: (connected) => set({ gatewayConnected: connected }),
  
  setGatewayMessage: (message) => set({ 
    lastGatewayMessage: message,
    lastUpdate: new Date(),
  }),
  
  setServices: (services) => set({ 
    services,
    lastUpdate: new Date(),
  }),
  
  setAgents: (agents) => set({ 
    agents,
    activeAgents: agents.filter(a => a.status === 'active').length,
    lastUpdate: new Date(),
  }),
  
  setCronJobs: (jobs) => set({ cronJobs: jobs }),
  
  setLoading: (loading) => set({ loading }),
  
  setError: (error) => set({ error }),

  fetchSystemData: async () => {
    set({ loading: true, error: null })
    try {
      // Fetch agents
      const agentsRes = await fetch('/api/agents')
      if (agentsRes.ok) {
        const agentsData = await agentsRes.json()
        get().setAgents(agentsData.agents || [])
      }
      
      set({ loading: false })
    } catch (error) {
      console.error('Failed to fetch system data:', error)
      set({ 
        loading: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      })
    }
  },

  checkHealth: async () => {
    try {
      const res = await fetch('/api/health')
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      
      const data = await res.json()
      
      const services: ServiceHealth[] = [
        { 
          name: 'OpenClaw Gateway', 
          status: data.services.gateway?.status || 'unknown',
          port: data.services.gateway?.port || 18789,
        },
        { 
          name: 'Ollama AI', 
          status: data.services.ollama?.status || 'unknown',
          port: data.services.ollama?.port || 11434,
        },
        { 
          name: 'Pinokio Flux', 
          status: data.services.flux?.status || 'unknown',
          port: data.services.flux?.port || 7860,
        },
        { name: 'Order Gateway', status: 'operational' },
        { name: 'Risk Engine', status: 'operational' },
        { name: 'Settlement Service', status: 'operational' },
      ]
      
      get().setServices(services)
    } catch (error) {
      console.error('Health check failed:', error)
    }
  },
}))
