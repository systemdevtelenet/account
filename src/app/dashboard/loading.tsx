/** Shows the dashboard shell immediately while its authenticated page renders. */
export default function DashboardLoading() {
  return (
    <main
      className="dashboard-home min-h-screen animate-pulse"
      aria-label="Loading Operation System dashboard"
      aria-busy="true"
    >
      <header className="fixed inset-x-0 top-0 z-30 flex h-[62px] items-center border-b border-[var(--color-rule)] bg-[var(--color-header-paper)] px-6 shadow-sm">
        <div className="h-9 w-9 rounded-lg bg-[var(--color-paper-2)]" />
        <div className="ml-3 h-5 w-40 rounded bg-[var(--color-paper-2)]" />
      </header>

      <section className="px-4 pt-28 pb-6 sm:px-6 sm:pt-32 xl:px-8">
        <div className="mx-auto max-w-[1800px]">
          <div className="mb-8 h-10 w-52 rounded bg-[var(--color-paper-2)]" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="h-[112px] rounded-xl bg-[var(--color-paper-2)]" />
            ))}
          </div>
          <div className="mt-5 h-[400px] rounded-xl border border-[var(--color-rule)] bg-[var(--color-dashboard-card)]" />
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-[300px] rounded-xl border border-[var(--color-rule)] bg-[var(--color-dashboard-card)]" />
            <div className="h-[300px] rounded-xl border border-[var(--color-rule)] bg-[var(--color-dashboard-card)]" />
          </div>
        </div>
      </section>
    </main>
  );
}
