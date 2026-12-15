'use client'
// Live Scoring joining the header (Kyle 2026-12-14): right after a parent presses Accept scoring access at the end of
// Whizzer Scoring 101, the Live Scoring tab PUSHES its way into the front of the header row ("reconsider making the
// new button push its way on ... give the button arms"): it squeezes in at the left edge, two arms come out of its
// right side and shove the rest of the menu over in three heaves, then the arms tuck away, it pops, and it glows. A
// line above the row says it's new. Played once (the course sets JOIN_FLAG; the header clears it). The Aesthetic Tool
// replays it. The tab's width IS the shove: the other tabs sit after it in the row, so they move as it grows.
export const JOIN_FLAG = 'mw-live-scoring-new'
export const JOIN_CLASS = 'mw-ls-join'

export function LiveScoringJoinStyle() {
  const c = JOIN_CLASS
  return (
    <style>{`
      /* three heaves: each one leans back, then drives forward and gains ground */
      @keyframes mw-ls-push {
        0%   { max-width: 0;     padding-left: 0; padding-right: 0; opacity: 0; transform: translateX(-30px) }
        8%   { max-width: 22px;  opacity: 1; transform: translateX(0) }
        16%  { max-width: 22px;  transform: translateX(-5px) skewX(8deg) }
        26%  { max-width: 52px;  transform: translateX(3px) skewX(-10deg) }
        36%  { max-width: 48px;  transform: translateX(-5px) skewX(8deg) }
        48%  { max-width: 84px; transform: translateX(3px) skewX(-10deg) }
        58%  { max-width: 78px; transform: translateX(-5px) skewX(8deg) }
        72%  { max-width: 200px; transform: translateX(3px) skewX(-10deg) }
        82%  { max-width: 200px; transform: scale(1.22) }
        90%  { max-width: 200px; transform: scale(.94) }
        100% { max-width: 200px; opacity: 1; transform: none }
      }
      /* the arms: out on every drive, back on every lean, gone once it's in */
      @keyframes mw-ls-arm {
        0%, 8%   { width: 0; opacity: 0 }
        16%      { width: 5px; opacity: 1 }
        26%      { width: 20px; opacity: 1 }
        36%      { width: 5px }
        48%      { width: 20px }
        58%      { width: 5px }
        72%      { width: 22px; opacity: 1 }
        80%, 100% { width: 0; opacity: 0 }
      }
      /* the rest of the menu jolts each time it's shoved */
      @keyframes mw-ls-shoved { 0%, 16%, 36%, 58%, 80%, 100% { transform: none } 26%, 48% { transform: translateX(5px) } 72% { transform: translateX(8px) } }
      @keyframes mw-ls-glow { 0%, 100% { background: rgba(16,185,129,0); box-shadow: 0 0 0 0 rgba(52,211,153,0) } 50% { background: rgba(16,185,129,.95); box-shadow: 0 0 0 4px rgba(52,211,153,.55) } }
      @keyframes mw-ls-burst { 0% { opacity: 0; transform: scale(.4) } 15% { opacity: .9 } 100% { opacity: 0; transform: scale(2.6) } }
      .${c} { position: relative; display: inline-block; white-space: nowrap; color: #fff !important; font-weight: 700; transform-origin: left center; background: rgba(16,185,129,.95); border-radius: 3px;
        animation: mw-ls-push 2.2s cubic-bezier(.3,.7,.3,1) both, mw-ls-glow 1.1s ease-in-out 2.3s 3; animation-fill-mode: both, forwards; }
      /* its words are clipped while it squeezes in (JoinLabel); the arms are not */
      .${c} > .mw-ls-label { display: block; overflow: hidden; }
      .${c}::before, .${c}::after { content: ''; position: absolute; left: 100%; height: 5px; width: 0; border-radius: 3px; background: #fde68a; box-shadow: 4px 0 0 2px #fbbf24; animation: mw-ls-arm 2.2s cubic-bezier(.3,.7,.3,1) both; pointer-events: none; }
      .${c}::before { top: 22% } .${c}::after { bottom: 22% }
      .${c} ~ * { animation: mw-ls-shoved 2.2s cubic-bezier(.3,.7,.3,1) both; }
      .${c} > .mw-ls-burst { position: absolute; inset: -4px; border: 3px solid #6ee7b7; border-radius: 6px; opacity: 0; pointer-events: none; animation: mw-ls-burst .7s ease-out 1.75s both; }
      @media (prefers-reduced-motion: reduce) { .${c}, .${c}::before, .${c}::after, .${c} ~ * { animation: none } .${c} { animation: mw-ls-glow 1.1s ease-in-out 2; } }
    `}</style>
  )
}

/** the tab's words while it is new: clipped as it squeezes in, plus the ring that bursts when it lands */
export function JoinLabel({ on, children }: { on: boolean; children: React.ReactNode }) {
  if (!on) return <>{children}</>
  return <><span className="mw-ls-label">{children}</span><span className="mw-ls-burst" /></>
}

/** the line above the header row while the tab is new */
export function LiveScoringJoinNote({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 border-b border-emerald-800 bg-emerald-600 px-4 py-1.5 text-center text-sm text-white">
      <span><b>Live Scoring just pushed its way into your menu.</b> It’s the first tab, whenever you’re signed in.</span>
      <button onClick={onClose} className="border border-white/70 px-2.5 py-0.5 text-xs font-semibold">Got it</button>
    </div>
  )
}
