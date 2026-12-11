// Downloads as CSV or PDF in the browser (Kyle 2026-12-11, coach area: "download their roster, schedule, results, or
// entire season with all of the information. let's export to csv or pdf"). A download is one or more titled tables.
export type Table = { title: string; columns: string[]; rows: (string | number | null | undefined)[][] }

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** one CSV; several tables follow one another, each under its title with a blank line between */
export function downloadCsv(name: string, tables: Table[]) {
  const parts = tables.map(t => [...(tables.length > 1 ? [cell(t.title)] : []), t.columns.map(cell).join(','), ...t.rows.map(r => r.map(cell).join(','))].join('\r\n'))
  save(new Blob(['﻿' + parts.join('\r\n\r\n')], { type: 'text/csv;charset=utf-8' }), `${name}.csv`)
}

/** one PDF (landscape): the heading, then each table under its title */
export async function downloadPdf(name: string, heading: string, sub: string, tables: Table[]) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' })
  doc.setFontSize(16); doc.text(heading, 40, 44)
  doc.setFontSize(9); doc.setTextColor(110); doc.text(sub, 40, 60); doc.setTextColor(0)
  let y = 80
  for (const t of tables) {
    if (y > 520) { doc.addPage(); y = 44 }
    doc.setFontSize(12); doc.text(t.title, 40, y)
    autoTable(doc, {
      startY: y + 8, head: [t.columns], body: t.rows.map(r => r.map(v => (v == null ? '' : String(v)))),
      styles: { fontSize: 8, cellPadding: 3 }, headStyles: { fillColor: [15, 23, 42] }, margin: { left: 40, right: 40 },
    })
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 28
  }
  doc.save(`${name}.pdf`)
}
