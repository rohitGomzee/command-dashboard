import { KpiGrid } from "@/components/kpi-grid"
import { RecentTrades } from "@/components/recent-trades"
import { Sidebar } from "@/components/sidebar"
import { SystemHealth } from "@/components/system-health"
import { TopNav } from "@/components/top-nav"

export default function Page() {
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav />
        <main className="flex-1 overflow-y-auto p-4 lg:p-5">
          <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
            <KpiGrid />
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <div className="xl:col-span-2">
                <RecentTrades />
              </div>
              <div className="xl:col-span-1">
                <SystemHealth />
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
