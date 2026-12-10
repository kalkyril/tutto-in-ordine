'use strict'
// 1.0.7: anteprima del contenuto dei documenti della pratica che il visore di Chromium non apre (Word, Excel, PowerPoint,
// OpenDocument, testo, Markdown, CSV, RTF, email). Sola lettura: il file non viene modificato né eseguito. Diventa una
// pagina HTML statica (nessuno script, nessuna risorsa esterna) con testo, tabelle e diapositive; l'aspetto esatto lo
// dà il programma del file («Apri»). Su macOS si usa Quick Look, che mostra il file com'è (preview.js).
const fs = require('node:fs')
const path = require('node:path')
const { leggiZip } = require('./zip')
const docx = require('./docx')
const { decodifica, leggiCsv, leggiXlsx } = require('./tabelle')
const { emlTesto } = require('./doctext')

const MAX_BYTE = 40 * 1024 * 1024
const MAX_RIGHE = 1000, MAX_COLONNE = 60, MAX_TESTO = 2_000_000
/** Estensioni con l'anteprima del contenuto. */
const ESTENSIONI = new Set(['.docx', '.docm', '.xlsx', '.xlsm', '.pptx', '.odt', '.ods', '.odp', '.txt', '.log', '.md', '.markdown', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.rtf', '.eml'])

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&')
const paragrafi = (t) => String(t).split(/\r?\n/).map((r) => (r.trim() ? `<p>${esc(r)}</p>` : '')).join('')
const tabella = (righe) => {
  const tagliate = righe.slice(0, MAX_RIGHE).map((r) => r.slice(0, MAX_COLONNE))
  const n = Math.max(1, ...tagliate.map((r) => r.length))
  const corpo = tagliate.map((r, i) => `<tr>${Array.from({ length: n }, (_, j) => (i === 0 ? `<th>${esc(r[j] ?? '')}</th>` : `<td>${esc(r[j] ?? '')}</td>`)).join('')}</tr>`).join('')
  return `<div class="tab"><table>${corpo}</table></div>${righe.length > MAX_RIGHE ? `<p class="nota">Mostrate le prime ${MAX_RIGHE} righe di ${righe.length}.</p>` : ''}`
}

/** Markdown essenziale: titoli, elenchi, citazioni, grassetto, corsivo e codice. Tutto il testo è prima reso sicuro. */
function markdown(t) {
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>')
  let out = '', lista = null, codice = false
  for (const r of String(t).split(/\r?\n/)) {
    if (r.startsWith('```')) { if (lista) { out += `</${lista}>`; lista = null } out += codice ? '</pre>' : '<pre>'; codice = !codice; continue }
    if (codice) { out += esc(r) + '\n'; continue }
    const li = r.match(/^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/)
    if (li) { const tipo = li[1] ? 'ol' : 'ul'; if (lista !== tipo) { if (lista) out += `</${lista}>`; out += `<${tipo}>`; lista = tipo } out += `<li>${inline(li[2])}</li>`; continue }
    if (lista) { out += `</${lista}>`; lista = null }
    const h = r.match(/^(#{1,6})\s+(.*)$/)
    if (h) out += `<h${Math.min(4, h[1].length)}>${inline(h[2])}</h${Math.min(4, h[1].length)}>`
    else if (/^>\s?/.test(r)) out += `<blockquote>${inline(r.replace(/^>\s?/, ''))}</blockquote>`
    else if (r.trim()) out += `<p>${inline(r)}</p>`
  }
  if (lista) out += `</${lista}>`
  if (codice) out += '</pre>'
  return out
}

/** Testo di un RTF: gruppi nascosti tolti, a capo e caratteri accentati conservati. */
function rtfTesto(s) {
  let t = String(s).replace(/\{\\\*[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '').replace(/\{\\(?:fonttbl|colortbl|stylesheet|info)[\s\S]*?\}\s*\}/g, '')
  t = t.replace(/\\'([0-9a-f]{2})/gi, (_, h) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(h, 16))))
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(Number(n) < 0 ? 65536 + Number(n) : Number(n)))
    .replace(/\\(?:par|line)\b ?/g, '\n').replace(/\\tab\b ?/g, '\t').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/\\([\\{}])/g, '$1').replace(/[{}]/g, '')
  return t.replace(/\n{3,}/g, '\n\n').trim()
}

/** Word: paragrafi, titoli, grassetto e corsivo, tabelle (struttura essenziale del documento). */
function wordHtml(buf) {
  const d = docx.apri(buf)
  const xml = d.testo('word/document.xml') || ''
  const runHtml = (r) => {
    const t = [...r.matchAll(/<w:(t|tab|br)\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:t>)/g)].map((m) => (m[1] === 't' ? esc(unesc(m[2] || '')) : m[1] === 'tab' ? '&emsp;' : '<br>')).join('')
    if (!t) return ''
    const b = /<w:b(?:\s+w:val="(?:1|true)")?\s*\/>/.test(r), i = /<w:i(?:\s+w:val="(?:1|true)")?\s*\/>/.test(r), u = /<w:u\s+w:val="(?!none)/.test(r)
    return (b ? '<b>' : '') + (i ? '<i>' : '') + (u ? '<u>' : '') + t + (u ? '</u>' : '') + (i ? '</i>' : '') + (b ? '</b>' : '')
  }
  const parHtml = (p) => {
    const stile = p.match(/<w:pStyle w:val="([^"]+)"/)?.[1] || ''
    const al = p.match(/<w:jc w:val="(\w+)"/)?.[1]
    const testo = [...p.matchAll(/<w:r\b[\s\S]*?<\/w:r>/g)].map((m) => runHtml(m[0])).join('')
    const livello = (stile.match(/(?:Heading|Titolo|heading)\s*(\d)/) || [])[1]
    const css = al === 'center' ? ' style="text-align:center"' : al === 'right' || al === 'end' ? ' style="text-align:right"' : al === 'both' ? ' style="text-align:justify"' : ''
    if (livello) return `<h${Math.min(4, +livello)}${css}>${testo}</h${Math.min(4, +livello)}>`
    return testo ? `<p${css}>${testo}</p>` : '<p class="vuoto"></p>'
  }
  const corpo = (xml.match(/<w:body>([\s\S]*)<\/w:body>/) || [])[1] || ''
  let out = ''
  for (const m of corpo.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g)) {
    if (m[0].startsWith('<w:tbl>')) out += `<div class="tab"><table>${[...m[0].matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map((r) => `<tr>${[...r[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((c) => `<td>${[...c[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map((p) => parHtml(p[0])).join('')}</td>`).join('')}</tr>`).join('')}</table></div>`
    else out += parHtml(m[0])
  }
  const testate = d.nomi.filter((n) => /^word\/header\d*\.xml$/.test(n)).map((n) => docx.testoDi(d.testo(n)).trim()).filter(Boolean)
  return (testate.length ? `<div class="testata">${paragrafi(testate[0])}</div>` : '') + out
}

/** PowerPoint: il testo di ogni diapositiva, nell'ordine. */
function pptxHtml(buf) {
  const z = leggiZip(buf)
  const diapositive = z.nomi.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/g).pop()) - Number(b.match(/\d+/g).pop()))
  if (!diapositive.length) throw new Error('Nessuna diapositiva trovata nel file')
  return diapositive.map((n, i) => {
    const xml = z.leggi(n).toString('utf8')
    const righe = [...xml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)].map((p) => unesc([...p[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => t[1]).join(''))).filter((t) => t.trim())
    return `<section class="diapositiva"><span class="nota">Diapositiva ${i + 1}</span>${righe.length ? `<h3>${esc(righe[0])}</h3>${righe.slice(1).map((r) => `<p>${esc(r)}</p>`).join('')}` : '<p class="nota">(senza testo)</p>'}</section>`
  }).join('')
}

/** OpenDocument: testo (documenti e presentazioni) o tabelle (fogli di calcolo). */
function odfHtml(buf, ext) {
  const c = leggiZip(buf).leggi('content.xml')
  if (!c) throw new Error('Il file non sembra un documento OpenDocument valido')
  const xml = c.toString('utf8')
  if (ext === '.ods') {
    return [...xml.matchAll(/<table:table\b[^>]*table:name="([^"]*)"[\s\S]*?<\/table:table>/g)].slice(0, 5).map((t) => {
      const righe = [...t[0].matchAll(/<table:table-row\b[\s\S]*?<\/table:table-row>/g)].map((r) => [...r[0].matchAll(/<table:table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-cell>)/g)].flatMap((cel) => { const rip = Math.min(MAX_COLONNE, Number(cel[1].match(/number-columns-repeated="(\d+)"/)?.[1] || 1)); const v = unesc((cel[2] || '').replace(/<text:p[^>]*>/g, '').replace(/<\/text:p>/g, '\n').replace(/<[^>]+>/g, '')).trim(); return Array(rip).fill(v) })).filter((r) => r.some(Boolean))
      return `<h3>${esc(unesc(t[1]))}</h3>${tabella(righe.map((r) => { while (r.length && !r[r.length - 1]) r.pop(); return r }))}`
    }).join('')
  }
  return [...xml.matchAll(/<text:(h|p)\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:\1>)/g)].map((m) => { const t = esc(unesc((m[2] || '').replace(/<text:tab\/>/g, '\t').replace(/<text:line-break\/>/g, '\n').replace(/<[^>]+>/g, ''))); return m[1] === 'h' ? `<h3>${t}</h3>` : t ? `<p>${t.replace(/\n/g, '<br>')}</p>` : '' }).join('')
}

/** HTML del corpo dell'anteprima per il file indicato, oppure un errore che spiega perché non c'è. */
function contenuto(file) {
  const ext = path.extname(file).toLowerCase()
  if (!ESTENSIONI.has(ext)) throw new Error('Anteprima non disponibile per questo tipo di file: usa «Apri»')
  const st = fs.statSync(file)
  if (st.size > MAX_BYTE) throw new Error('File troppo grande per l’anteprima (oltre 40 MB): usa «Apri»')
  const buf = fs.readFileSync(file)
  if (ext === '.docx' || ext === '.docm') return wordHtml(buf)
  if (ext === '.xlsx' || ext === '.xlsm') { const { righe, foglio } = leggiXlsx(buf); return `<h3>${esc(foglio)}</h3>${tabella(righe.filter((r) => r.some((x) => String(x).trim())))}` }
  if (ext === '.pptx') return pptxHtml(buf)
  if (ext === '.odt' || ext === '.ods' || ext === '.odp') return odfHtml(buf, ext)
  const testo = decodifica(buf).slice(0, MAX_TESTO)
  if (ext === '.csv' || ext === '.tsv') return tabella(leggiCsv(testo).righe.filter((r) => r.some((x) => String(x).trim())))
  if (ext === '.md' || ext === '.markdown') return `<article class="md">${markdown(testo)}</article>`
  if (ext === '.rtf') return paragrafi(rtfTesto(testo))
  if (ext === '.eml') return paragrafi(emlTesto(testo))
  if (ext === '.json') { let t = testo; try { t = JSON.stringify(JSON.parse(testo), null, 2) } catch { /* non valido: com'è */ } return `<pre>${esc(t)}</pre>` }
  // testo, registri, XML e HTML si mostrano come testo: una pagina HTML di altri non si esegue mai
  return `<pre>${esc(testo)}</pre>`
}

/** Pagina completa: titolo, avviso e contenuto, senza script né risorse esterne. */
function pagina(file, nome) {
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>Anteprima · ${esc(nome)}</title><style>
  :root{color-scheme:light dark}body{font:15px/1.55 -apple-system,"Segoe UI",system-ui,sans-serif;margin:0;background:#f4f5f7;color:#17202b}
  header{position:sticky;top:0;background:#fff;border-bottom:1px solid #dde1e6;padding:10px 22px;font-size:13px;color:#55606d;z-index:1}header b{color:#17202b;font-size:14px;margin-right:8px}
  main{max-width:820px;margin:22px auto;background:#fff;border:1px solid #dde1e6;border-radius:8px;padding:32px 40px;box-shadow:0 1px 3px rgba(0,0,0,.05)}
  p{margin:0 0 .6em}p.vuoto{min-height:.8em}h1,h2,h3,h4{margin:.8em 0 .4em;line-height:1.3}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;margin:0}
  .tab{overflow:auto;margin:0 0 1em}table{border-collapse:collapse;font-size:13px}td,th{border:1px solid #cfd5dc;padding:4px 8px;vertical-align:top;text-align:left}th{background:#eef1f4}
  .nota{color:#66707c;font-size:12px}.testata{color:#55606d;border-bottom:1px solid #dde1e6;margin-bottom:16px;padding-bottom:8px;font-size:13px}
  .diapositiva{border:1px solid #dde1e6;border-radius:6px;padding:14px 18px;margin:0 0 14px}blockquote{margin:0 0 .6em;padding-left:12px;border-left:3px solid #cfd5dc;color:#444}
  code{font:12px ui-monospace,Menlo,Consolas,monospace;background:#eef1f4;padding:1px 4px;border-radius:3px}
  @media (prefers-color-scheme:dark){body{background:#16181c;color:#e6e8eb}header,main{background:#1f2227;border-color:#33373e;color:#aab1ba}header b{color:#e6e8eb}main{color:#e6e8eb}th{background:#2a2e35}td,th{border-color:#3a3f47}.diapositiva{border-color:#33373e}code{background:#2a2e35}}
  </style></head><body><header><b>${esc(nome)}</b>Anteprima del contenuto. L’impaginazione esatta, le immagini e i grafici si vedono aprendo il file con «Apri».</header><main>${contenuto(file)}</main></body></html>`
}

module.exports = { pagina, contenuto, ESTENSIONI, markdown, rtfTesto }
