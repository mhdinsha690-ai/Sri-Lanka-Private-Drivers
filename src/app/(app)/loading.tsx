// Shown instantly when a page link is clicked, while the page's data loads.
// Next.js also prefetches this screen for visible links, so the click feels immediate.
export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="mb-2 h-7 w-56 rounded-md bg-gray-300/60" />
      <div className="mb-6 h-4 w-80 max-w-full rounded bg-gray-300/40" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card h-24 p-4">
            <div className="mb-3 h-3 w-20 rounded bg-gray-300/60" />
            <div className="h-6 w-16 rounded bg-gray-300/50" />
          </div>
        ))}
      </div>
      <div className="card mt-6 space-y-3 p-5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-4 rounded bg-gray-300/40" style={{ width: `${90 - i * 9}%` }} />
        ))}
      </div>
    </div>
  )
}
