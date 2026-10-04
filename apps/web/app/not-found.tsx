import Link from 'next/link'

export default function NotFound() {
  return (
    <section className="empty-state">
      <h1>Not found</h1>
      <p>It may have been deleted, or it belongs to another publisher.</p>
      <Link href="/rules">Back to rules</Link>
    </section>
  )
}
