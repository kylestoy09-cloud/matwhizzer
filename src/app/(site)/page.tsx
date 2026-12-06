import { FlipbookHero } from '@/components/FlipbookHero'

// Header height: --header-h (HeaderNav measures it), plus the score ticker under it.
// dvh (not vh) so mobile browser chrome doesn't cause overflow.

export default function RootPage() {
  return (
    <div
      className="flex items-center justify-center"
      style={{ minHeight: 'calc(100dvh - var(--header-h))' }}
    >
      {/* Preload sprite so it's in cache before FlipbookHero mounts.
          type="image/avif" lets non-AVIF browsers skip this download entirely.
          fetchPriority="high" is correct: this is the LCP element for supporting browsers. */}
      <link rel="preload" as="image" href="/flipbook.avif" type="image/avif" fetchPriority="high" />
      <FlipbookHero />
    </div>
  )
}
