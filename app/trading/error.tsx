'use client'

import { useEffect } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/button'

export default function TradingError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Trading page error:', error)
  }, [error])

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="max-w-md w-full border-negative bg-negative/10 p-6">
        <h2 className="text-lg font-semibold text-negative mb-2">Dashboard Error</h2>
        <p className="text-sm text-muted-foreground mb-4 font-mono">
          {error.message || 'Unknown error occurred'}
        </p>
        <Button onClick={reset} variant="outline" className="w-full">
          Try again
        </Button>
      </Card>
    </div>
  )
}
