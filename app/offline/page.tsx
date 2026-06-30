export default function OfflinePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0D0F14] p-6">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#00E5FF]/40">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-[#00E5FF]"
            aria-hidden="true"
          >
            <path d="M5 12.55a11 11 0 0 1 14.08 0" />
            <path d="M1.42 9a16 16 0 0 1 21.16 0" />
            <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
            <line x1="12" y1="20" x2="12.01" y2="20" />
            <line x1="2" y1="2" x2="22" y2="22" />
          </svg>
        </div>
        <h1 className="font-mono text-2xl font-semibold text-white">
          You&apos;re offline
        </h1>
        <p className="mt-3 text-sm text-[#94A3B8]">
          The Command Dashboard is not connected to the network right now. The last
          page you viewed should still be available — go back, or reconnect to
          continue tracking live data.
        </p>
        <a
          href="/"
          className="mt-6 inline-block rounded-lg bg-[#00E5FF] px-4 py-2 font-mono text-sm font-medium text-[#0D0F14] transition-colors motion-reduce:transition-none hover:bg-[#00B8D4]"
        >
          Try again
        </a>
      </div>
    </div>
  );
}
