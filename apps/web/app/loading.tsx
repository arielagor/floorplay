export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="loading">
      <div className="skeleton skeleton-title" />
      <div className="skeleton" />
      <div className="skeleton" />
      <div className="skeleton" />
      <span className="visually-hidden">Loading</span>
    </div>
  )
}
