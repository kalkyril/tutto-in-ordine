'use strict'
// 1.0.7: anteprima del contenuto dei documenti della pratica che il visore di Chromium non apre (Word, Excel, PowerPoint,
// OpenDocument, testo, Markdown, CSV, RTF, email). Sola lettura: il file non viene modificato né eseguito. Diventa una
// pagina HTML statica (nessuno script, nessuna risorsa esterna) con testo, tabelle e diapositive; l'aspetto esatto lo
// dà il programma del file («Apri»). 1.0.8: anche Office 97-2003, messaggi di Outlook, file firmati (.p7m), archivi ZIP,
// SVG e documenti Apple; il tipo si riconosce dal contenuto, non solo dal nome. Su macOS si usa Quick Look, che mostra il file com'è (preview.js).
const fs = require('node:fs')
const path = require('node:path')
const { leggiZip } = require('./zip')
const docx = require('./docx')
const { decodifica, leggiCsv, leggiXlsx } = require('./tabelle')
const { emlTesto } = require('./doctext')
const ole = require('./ole')

const MAX_BYTE = 40 * 1024 * 1024
const MAX_RIGHE = 1000, MAX_COLONNE = 60, MAX_TESTO = 2_000_000
/** Formati che Quick Look non sa mostrare (o di cui mostra solo l'icona): si usa l'anteprima di TIO anche sul Mac. */
const ANCHE_SU_MAC = new Set(['.p7m', '.msg', '.zip'])
const NON_DISPONIBILE = 'Anteprima non disponibile per questo tipo di file: usa «Apri»'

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
  let t = String(s).replace(/\{\\\*[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '').replace(/\{\\(?:fonttbl|colortbl|stylesheet|info)[\s\S]*?(?:\}\s*\}|$)/g, '')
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

/**
 * Il documento dentro una busta firmata CAdES (.p7m): l'eContent del SignedData, anche spezzato in più blocchi, con
 * lunghezze indefinite o salvato in base64. La firma non viene verificata.
 */
function contenutoFirmato(buf) {
  let b = buf
  if (b[0] !== 0x30) { const t = b.toString('latin1').replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''); if (/^[A-Za-z0-9+/]+={0,2}$/.test(t)) b = Buffer.from(t, 'base64') }
  const errore = () => new Error('Il file firmato non è leggibile: usa «Apri»')
  const nodo = (p, fine) => {
    if (p + 2 > fine) throw errore()
    const tag = b[p]; let l = b[p + 1], i = p + 2
    if (l === 0x80) return { tag, inizio: i, fine: null }
    if (l & 0x80) { const n = l & 0x7f; if (n > 5 || i + n > fine) throw errore(); l = 0; for (let k = 0; k < n; k++) l = l * 256 + b[i + k]; i += n }
    if (i + l > fine) throw errore()
    return { tag, inizio: i, fine: i + l }
  }
  // fine di un nodo a lunghezza indefinita: dopo i suoi figli, al marcatore 00 00
  const dopo = (n, fine, livello = 0) => {
    if (n.fine !== null) return n.fine
    if (livello > 30) throw errore()
    let p = n.inizio
    while (!(b[p] === 0 && b[p + 1] === 0)) { if (p + 2 > fine) throw errore(); p = dopo(nodo(p, fine), fine, livello + 1) }
    return p + 2
  }
  const figli = (n, fine) => { const out = []; const stop = n.fine ?? fine; for (let p = n.inizio; p + 2 <= stop && out.length < 100000;) { if (n.fine === null && b[p] === 0 && b[p + 1] === 0) break; const f = nodo(p, stop); out.push(f); p = dopo(f, stop) } return out }
  const ottetti = (n, fine, livello = 0) => { if (livello > 10) throw errore(); return n.tag & 0x20 ? Buffer.concat(figli(n, fine).map((f) => ottetti(f, n.fine ?? fine, livello + 1))) : b.subarray(n.inizio, n.fine) }
  // ContentInfo → [0] → SignedData → encapContentInfo → [0] → OCTET STRING
  const L = b.length
  const trova = (n, tag, k = 0) => { const f = n && figli(n, L).filter((x) => x.tag === tag)[k]; if (!f) throw errore(); return f }
  const signed = trova(trova(nodo(0, L), 0xa0), 0x30)
  const incluso = figli(signed, L).find((x) => x.tag === 0x30)
  const e = incluso && figli(incluso, L).find((x) => x.tag === 0xa0)
  if (!e) throw new Error('Il file contiene solo la firma, non il documento: usa «Apri»')
  return ottetti(figli(e, L)[0], L)
}

const TIPO_ZIP = [['word/document.xml', '.docx'], ['xl/workbook.xml', '.xlsx'], ['ppt/presentation.xml', '.pptx']]
/** Il tipo vero del contenuto: un «.doc» può essere un RTF, una pagina web o un .docx rinominato. */
function tipoVero(buf, ext) {
  const testa = buf.subarray(0, 8)
  if (testa.toString('latin1', 0, 5) === '%PDF-') return '.pdf'
  if (testa.toString('latin1', 0, 5) === '{\\rtf') return '.rtf'
  if (ole.eOle(buf)) return '.ole'
  if (buf.length > 4 && buf.readUInt32BE(0) === 0x504b0304) {
    if (['.docx', '.docm', '.xlsx', '.xlsm', '.pptx', '.odt', '.ods', '.odp', '.zip'].includes(ext)) return ext
    const z = leggiZip(buf)
    const t = TIPO_ZIP.find(([n]) => z.nomi.includes(n)); if (t) return t[1]
    if (z.nomi.some((n) => n.startsWith('ppt/slides/'))) return '.pptx'
    const mime = z.nomi.includes('mimetype') ? z.leggi('mimetype').toString('latin1') : ''
    if (/opendocument/.test(mime)) return /spreadsheet/.test(mime) ? '.ods' : '.odt'
    return ['.pages', '.numbers', '.key'].includes(ext) ? '.apple' : '.zip'
  }
  if (buf.length > 4 && buf.readUInt32BE(0) === 0x89504e47) return '.png'
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg'
  return ext
}

/** Office 97-2003 e messaggi di Outlook. */
function oleHtml(buf) {
  const o = ole.apriOle(buf)
  if (o.nomi.includes('WordDocument')) {
    return ole.testoDoc(o).split('\n').map((r) => (r.trim() ? `<p class="${r.includes('\t') ? 'riga' : ''}">${esc(r)}</p>` : '')).join('') + NOTA_TESTO
  }
  if (o.nomi.includes('Workbook') || o.nomi.includes('Book')) return ole.fogliXls(o, { maxRighe: MAX_RIGHE + 1, maxColonne: MAX_COLONNE }).map((f) => `<h3>${esc(f.nome)}</h3>${f.righe.some((r) => r.some(Boolean)) ? tabella(f.righe.filter((r) => r.some(Boolean))) : '<p class="nota">(foglio vuoto)</p>'}`).join('')
  if (o.nomi.includes('PowerPoint Document')) return ole.diapositivePpt(o).map((r, i) => `<section class="diapositiva"><span class="nota">Diapositiva ${i + 1}</span>${r.length ? `<h3>${esc(r[0])}</h3>${r.slice(1).map((x) => `<p>${esc(x)}</p>`).join('')}` : '<p class="nota">(senza testo)</p>'}</section>`).join('') + NOTA_TESTO
  if (o.nomi.some((n) => n.startsWith('__properties_version1.0') || n.startsWith('__substg1.0_'))) {
    const m = ole.messaggioMsg(o)
    return `<h3>${esc(m.oggetto || '(senza oggetto)')}</h3>${[['Da', m.da], ['A', m.a], ['Cc', m.cc], ['Allegati', m.allegati.join(', ')]].filter(([, v]) => v).map(([k, v]) => `<p><b>${k}:</b> ${esc(v)}</p>`).join('')}<hr>${paragrafi(m.corpo)}`
  }
  if (o.nomi.includes('EncryptedPackage')) throw new Error('Il file è protetto da password: usa «Apri»')
  throw new Error(NON_DISPONIBILE)
}
const NOTA_TESTO = '<p class="nota">Anteprima del testo: caratteri, immagini e impaginazione si vedono con «Apri».</p>'

/** Elenco di ciò che contiene un archivio, senza estrarlo. */
function zipHtml(buf) {
  let nomi
  try { nomi = leggiZip(buf).nomi } catch { throw new Error(NON_DISPONIBILE) }
  const file = nomi.filter((n) => !n.endsWith('/') && !/(?:^|\/)(?:__MACOSX\/|\.DS_Store$)/.test(n))
  return `<h3>${file.length === 1 ? 'Un file' : `${file.length} file`} nell’archivio</h3><ul>${file.slice(0, MAX_RIGHE).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>${file.length > MAX_RIGHE ? `<p class="nota">Mostrati i primi ${MAX_RIGHE}.</p>` : ''}`
}
/** Pages, Numbers e Keynote salvano nel file un'immagine della prima pagina. */
function appleHtml(buf) {
  const z = leggiZip(buf), n = ['preview.jpg', 'QuickLook/Preview.jpg', 'QuickLook/Thumbnail.jpg', 'preview-web.jpg'].find((x) => z.nomi.includes(x))
  if (!n) throw new Error(NON_DISPONIBILE)
  return `${immagineHtml(z.leggi(n), 'jpeg')}<p class="nota">Prima pagina, dall’immagine salvata nel file. Per il documento intero usa «Apri».</p>`
}
// un SVG dentro <img> non esegue script e non carica nulla da fuori
const immagineHtml = (buf, tipo) => `<img alt="" src="data:image/${tipo};base64,${buf.toString('base64')}">`

/** Testo vero (anche senza un'estensione nota), non dati binari. */
function sembraTesto(buf) {
  const p = buf.subarray(0, 8192); if (!p.length) return true
  if ((p[0] === 0xff && p[1] === 0xfe) || (p[0] === 0xfe && p[1] === 0xff)) return true
  let strani = 0
  for (const c of p) { if (c === 0) return false; if (c < 9 || (c > 13 && c < 32)) strani++ }
  return strani / p.length < 0.01
}

/** Legge il file; se è firmato (.p7m, anche più volte) restituisce il documento che contiene. */
function leggi(file) {
  const st = fs.statSync(file)
  if (st.size > MAX_BYTE) throw new Error('File troppo grande per l’anteprima (oltre 40 MB): usa «Apri»')
  let buf = fs.readFileSync(file), nome = path.basename(file), firmato = false
  for (let i = 0; i < 5 && /\.p7m$/i.test(nome); i++) { buf = contenutoFirmato(buf); nome = nome.replace(/\.p7m$/i, ''); firmato = true }
  return { buf, firmato, ext: tipoVero(buf, path.extname(nome).toLowerCase()) }
}

/** HTML del corpo dell'anteprima per il file indicato, oppure un errore che spiega perché non c'è. */
function contenuto(file, letto = leggi(file)) {
  const { buf, ext } = letto
  if (ext === '.ole') return oleHtml(buf)
  if (ext === '.zip') return zipHtml(buf)
  if (ext === '.apple') return appleHtml(buf)
  if (ext === '.svg') return immagineHtml(buf, 'svg+xml')
  if (ext === '.docx' || ext === '.docm') return wordHtml(buf)
  if (ext === '.xlsx' || ext === '.xlsm') { const { righe, foglio } = leggiXlsx(buf); return `<h3>${esc(foglio)}</h3>${tabella(righe.filter((r) => r.some((x) => String(x).trim())))}` }
  if (ext === '.pptx') return pptxHtml(buf)
  if (ext === '.odt' || ext === '.ods' || ext === '.odp') return odfHtml(buf, ext)
  if (!sembraTesto(buf)) throw new Error(NON_DISPONIBILE)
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
function pagina(file, nome, letto = leggi(file)) {
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>Anteprima · ${esc(nome)}</title><style>
  :root{color-scheme:light dark}body{font:15px/1.55 -apple-system,"Segoe UI",system-ui,sans-serif;margin:0;background:#f4f5f7;color:#17202b}
  header{position:sticky;top:0;background:#fff;border-bottom:1px solid #dde1e6;padding:10px 22px;font-size:13px;color:#55606d;z-index:1}header b{color:#17202b;font-size:14px;margin-right:8px}
  main{max-width:820px;margin:22px auto;background:#fff;border:1px solid #dde1e6;border-radius:8px;padding:32px 40px;box-shadow:0 1px 3px rgba(0,0,0,.05)}
  p{margin:0 0 .6em}p.vuoto{min-height:.8em}p.riga{white-space:pre-wrap;tab-size:18}main img{max-width:100%;height:auto}h1,h2,h3,h4{margin:.8em 0 .4em;line-height:1.3}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;margin:0}
  .tab{overflow:auto;margin:0 0 1em}table{border-collapse:collapse;font-size:13px}td,th{border:1px solid #cfd5dc;padding:4px 8px;vertical-align:top;text-align:left}th{background:#eef1f4}
  .nota{color:#66707c;font-size:12px}.testata{color:#55606d;border-bottom:1px solid #dde1e6;margin-bottom:16px;padding-bottom:8px;font-size:13px}
  .diapositiva{border:1px solid #dde1e6;border-radius:6px;padding:14px 18px;margin:0 0 14px}blockquote{margin:0 0 .6em;padding-left:12px;border-left:3px solid #cfd5dc;color:#444}
  code{font:12px ui-monospace,Menlo,Consolas,monospace;background:#eef1f4;padding:1px 4px;border-radius:3px}
  @media (prefers-color-scheme:dark){body{background:#16181c;color:#e6e8eb}header,main{background:#1f2227;border-color:#33373e;color:#aab1ba}header b{color:#e6e8eb}main{color:#e6e8eb}th{background:#2a2e35}td,th{border-color:#3a3f47}.diapositiva{border-color:#33373e}code{background:#2a2e35}}
  </style></head><body><header><b>${esc(nome)}</b>Anteprima del contenuto. L’impaginazione esatta, le immagini e i grafici si vedono aprendo il file con «Apri».${letto.firmato ? ' File firmato: qui la firma non viene verificata.' : ''}</header><main>${contenuto(file, letto)}</main></body></html>`
}

module.exports = { pagina, contenuto, leggi, contenutoFirmato, ANCHE_SU_MAC, markdown, rtfTesto }
