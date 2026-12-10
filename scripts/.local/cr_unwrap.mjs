import { createRequire } from 'module'
const req = createRequire('/private/tmp/claude-501/-Users-thebrain/2aacf534-d9c7-4250-b65a-67b9befaca80/scratchpad/domtest/package.json')
const { JSDOM } = req('jsdom')
const dom = new JSDOM('<div id="box"><mark>Justin Marcello of Northern Burlington</mark> needed a buck 58</div>')
const { document, Range } = dom.window
const box = document.getElementById('box'), mark = box.querySelector('mark'), text = mark.firstChild
// select "Marcello" (chars 7–15)
const range = document.createRange(); range.setStart(text, 7); range.setEnd(text, 15)
// the same steps as the hub's unwrap
const el = mark
const whole = document.createRange(); whole.selectNodeContents(el)
const part = document.createRange()
if (range.compareBoundaryPoints(Range.START_TO_START, whole) > 0) part.setStart(range.startContainer, range.startOffset); else part.setStart(el, 0)
if (range.compareBoundaryPoints(Range.END_TO_END, whole) < 0) part.setEnd(range.endContainer, range.endOffset); else part.setEnd(el, el.childNodes.length)
const mid = part.extractContents()
const tail = document.createRange(); tail.setStart(part.startContainer, part.startOffset); tail.setEnd(el, el.childNodes.length)
const after = el.cloneNode(false); after.appendChild(tail.extractContents())
el.after(mid, after)
if (!after.textContent) after.remove()
if (!el.textContent) el.remove()
console.log(box.innerHTML)
