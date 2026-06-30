import { create } from 'zustand'

export interface Position {
  symbol: string
  type: 'CALL' | 'PUT' | 'FUTURE'
  strike?: number
  entry: number
  current: number
  qty: number
  pnl: number
  pnlPercent: number
  side?: 'BUY' | 'SELL'
  instrument_type?: string
  underlying?: string
}

export interface TradingState {
  // NIFTY (Dhan)
  niftyPositions: Position[]
  niftyPnl: number
  niftyCapital: number
  
  // Crypto (Delta)
  cryptoPositions: Position[]
  btcPrice: number | null
  
  // Combined
  totalPnl: number
  totalCapital: number
  winRate: number
  activeTrades: number
  
  // Status
  lastUpdate: Date | null
  loading: boolean
  error: string | null
  
  // Bot status
  botRunning: boolean
}

export interface TradingActions {
  setNiftyData: (positions: Position[], pnl: number, capital: number) => void
  setCryptoData: (positions: Position[], btcPrice: number | null) => void
  updatePositionPrices: (updates: { symbol: string; strike?: number; current: number }[]) => void
  setBotRunning: (running: boolean) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  fetchTradingData: () => Promise<void>
}

export const useTradingStore = create<TradingState & TradingActions>((set, get) => ({
  // Initial state
  niftyPositions: [],
  niftyPnl: 0,
  niftyCapital: 0,
  
  cryptoPositions: [],
  btcPrice: null,
  
  totalPnl: 0,
  totalCapital: 0,
  winRate: 0,
  activeTrades: 0,
  
  lastUpdate: null,
  loading: false,
  error: null,
  
  botRunning: false,

  // Actions
  setNiftyData: (positions, pnl, capital) => {
    const totalPnl = pnl + (get().cryptoPositions.reduce((sum, p) => sum + p.pnl, 0))
    set({
      niftyPositions: positions,
      niftyPnl: pnl,
      niftyCapital: capital,
      totalPnl,
      totalCapital: capital,
      activeTrades: positions.length + get().cryptoPositions.length,
      lastUpdate: new Date(),
    })
  },

  setCryptoData: (positions, btcPrice) => {
    const cryptoPnl = positions.reduce((sum, p) => sum + p.pnl, 0)
    const totalPnl = get().niftyPnl + cryptoPnl
    set({
      cryptoPositions: positions,
      btcPrice,
      totalPnl,
      activeTrades: get().niftyPositions.length + positions.length,
      lastUpdate: new Date(),
    })
  },

  updatePositionPrices: (updates) => {
    set((state) => ({
      niftyPositions: state.niftyPositions.map((pos) => {
        const update = updates.find(
          (u) => u.symbol === pos.symbol && u.strike === pos.strike
        )
        if (update) {
          const current = update.current
          const pnl = (current - pos.entry) * pos.qty
          const pnlPercent = ((current - pos.entry) / pos.entry) * 100
          return { ...pos, current, pnl, pnlPercent }
        }
        return pos
      }),
      lastUpdate: new Date(),
    }))
  },

  setBotRunning: (running) => set({ botRunning: running }),

  setLoading: (loading) => set({ loading }),

  setError: (error) => set({ error }),

  fetchTradingData: async () => {
    set({ loading: true, error: null })
    try {
      const res = await fetch('/api/trading')
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      
      const data = await res.json()
      
      if (data.nifty) {
        get().setNiftyData(
          data.nifty.positions || [],
          data.nifty.totalPnl || 0,
          data.nifty.capital || 0
        )
      }
      
      if (data.crypto) {
        get().setCryptoData(
          data.crypto.positions || [],
          data.crypto.btcPrice || null
        )
      }
      
      set({ loading: false })
    } catch (error) {
      console.error('Failed to fetch trading data:', error)
      set({ 
        loading: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      })
    }
  },
}))
