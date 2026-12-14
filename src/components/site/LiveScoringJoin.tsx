'use client'
// Live Scoring joining the header (Kyle 2026-12-14): right after a parent presses Accept scoring access at the end of
// Whizzer Scoring 101, the Live Scoring tab slides into the front of the header row and glows, with a line under the
// row saying it's new. Played once (the course sets JOIN_FLAG; the header clears it). The Aesthetic Tool replays it.
export const JOIN_FLAG = 'mw-live-scoring-new'
export const JOIN_CLASS = 'mw-ls-join'

export function LiveScoringJoinStyle() {
  return (
    <style>{`
      @keyframes mw-ls-slide { 0% { max-width: 0; opacity: 0; padding-left: 0; padding-right: 0; transform: translateY(-14px) scale(.6) } 55% { max-width: 180px; opacity: 1; transform: translateY(0) scale(1.18) } 100% { max-width: 180px; opacity: 1; transform: none } }
      @keyframes mw-ls-glow { 0%, 100% { background: rgba(16,185,129,0); box-shadow: 0 0 0 0 rgba(52,211,153,0) } 50% { background: rgba(16,185,129,.95); box-shadow: 0 0 0 4px rgba(52,211,153,.55) } }
      .${JOIN_CLASS} { display: inline-block; overflow: hidden; white-space: nowrap; color: #fff !important; font-weight: 700; animation: mw-ls-slide .9s cubic-bezier(.2,.9,.3,1.2) both, mw-ls-glow 1.1s ease-in-out .9s 4; }
      @media (prefers-reduced-motion: reduce) { .${JOIN_CLASS} { animation: mw-ls-glow 1.1s ease-in-out 2; } }
    `}</style>
  )
}

/** the line under the header row while the tab is new */
export function LiveScoringJoinNote({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 border-b border-emerald-800 bg-emerald-600 px-4 py-1.5 text-center text-sm text-white">
      <span><b>Live Scoring is now in your menu.</b> It’s the first tab, whenever you’re signed in.</span>
      <button onClick={onClose} className="border border-white/70 px-2.5 py-0.5 text-xs font-semibold">Got it</button>
    </div>
  )
}
