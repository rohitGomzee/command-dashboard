"use client"

import { Home } from "lucide-react"
import Link from "next/link"

import { cn } from "@/lib/utils"

/**
 * HomeButton — compact back-to-overview link rendered in every page header.
 * Uses the dashboard's hex-style mark for the icon so it doesn't compete
 * with the page's primary icon.
 */
export function HomeButton({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="Back to overview"
      className={cn(
        "inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors motion-reduce:transition-none hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        className
      )}
    >
      <Home className="h-3.5 w-3.5" />
    </Link>
  )
}
