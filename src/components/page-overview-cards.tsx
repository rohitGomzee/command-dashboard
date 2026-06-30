"use client"

import Link from "next/link"
import { TrendingUp, Bot, Zap, Shield, MessageSquare, BarChart3, Mic, ArrowRight, Briefcase } from "lucide-react"

interface PageCard {
  title: string
  description: string
  href: string
  icon: React.ReactNode
  color: string
  bgColor: string
}

const pages: PageCard[] = [
  {
    title: "Trading Terminal",
    description: "Live positions & signals",
    href: "/trading",
    icon: <TrendingUp className="h-4 w-4" />,
    color: "text-[#00E5FF]",
    bgColor: "bg-[#00E5FF]/10",
  },
  {
    title: "Agents Fleet",
    description: "Task management & chat",
    href: "/agents",
    icon: <Bot className="h-4 w-4" />,
    color: "text-[#A855F7]",
    bgColor: "bg-[#A855F7]/10",
  },
  {
    title: "API Services",
    description: "Health monitoring",
    href: "/apis",
    icon: <Zap className="h-4 w-4" />,
    color: "text-[#00E676]",
    bgColor: "bg-[#00E676]/10",
  },
  {
    title: "Airbnb Analytics",
    description: "Property performance",
    href: "/airbnb",
    icon: <Shield className="h-4 w-4" />,
    color: "text-[#FF1744]",
    bgColor: "bg-[#FF1744]/10",
  },
  {
    title: "Instagram Insights",
    description: "Social media metrics",
    href: "/instagram",
    icon: <MessageSquare className="h-4 w-4" />,
    color: "text-[#EC4899]",
    bgColor: "bg-[#EC4899]/10",
  },
  {
    title: "Backtest Lab",
    description: "Strategy tuner & history",
    href: "/backtest",
    icon: <BarChart3 className="h-4 w-4" />,
    color: "text-[#FFB300]",
    bgColor: "bg-[#FFB300]/10",
  },
  {
    title: "Agency CRM",
    description: "Pune SMB leads & clients",
    href: "/agency",
    icon: <Briefcase className="h-4 w-4" />,
    color: "text-[#10B981]",
    bgColor: "bg-[#10B981]/10",
  },
  {
    title: "JARVIS",
    description: "Voice console & chat",
    href: "/jarvis",
    icon: <Mic className="h-4 w-4" />,
    color: "text-[#60A5FA]",
    bgColor: "bg-[#60A5FA]/10",
  },
]

export function PageOverviewCards() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-3">
      {pages.map((page, index) => (
        <Link
          key={`${page.href}-${index}`}
          href={page.href}
          className="group rounded-lg border border-[#1E293B] bg-[#1C2030] p-3 transition-colors motion-reduce:transition-none hover:border-[#00E5FF]/50 hover:bg-[#1C2030]/80"
        >
          <div className="flex items-start justify-between">
            <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${page.bgColor}`}>
              <div className={page.color}>{page.icon}</div>
            </div>
            <ArrowRight className="h-3.5 w-3.5 text-[#94A3B8] transition-transform motion-reduce:transition-none group-hover:translate-x-0.5" />
          </div>
          <div className="mt-2">
            <p className="text-xs font-medium text-white">{page.title}</p>
            <p className="mt-0.5 text-[10px] text-[#94A3B8]">{page.description}</p>
          </div>
        </Link>
      ))}
    </div>
  )
}
