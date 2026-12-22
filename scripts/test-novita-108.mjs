// Novità 1.0.8 fuori dall'interfaccia: elenco delle voci di Anonimizza e casi difficili, ricerca dei contatti dal nome della
// pratica, corrispondenza tra anteprima e Word (distanza dall'intestazione, due colonne), anteprima di Office 97-2003,
// messaggi di Outlook, file firmati e altri formati.
import { build } from 'vite'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'tio-108-'))
let n = 0
const ok = (t) => console.log(`ok ${++n} - ${t}`)

/** Contenitore OLE minimo (settori da 512 byte, senza mini flussi): { nome: Buffer }, «cartella/nome» per una sottocartella. */
function creaOle(flussi) {
  const FINE = 0xfffffffe, LIBERO = 0xffffffff
  const voci = [{ nome: 'Root Entry', tipo: 5, figli: [] }], cartelle = new Map([['', 0]])
  for (const [percorso, dati] of Object.entries(flussi)) {
    const parti = percorso.split('/'), nome = parti.pop(), dir = parti.join('/')
    if (!cartelle.has(dir)) { cartelle.set(dir, voci.length); voci[0].figli.push(voci.length); voci.push({ nome: dir, tipo: 1, figli: [] }) }
    voci[cartelle.get(dir)].figli.push(voci.length); voci.push({ nome, tipo: 2, dati, figli: [] })
  }
  const nDir = Math.ceil(voci.length / 4), fat = [0xfffffffd]
  for (let i = 0; i < nDir; i++) fat.push(i === nDir - 1 ? FINE : fat.length + 1)
  const corpo = []
  for (const v of voci) if (v.dati) { const k = Math.max(1, Math.ceil(v.dati.length / 512)); v.inizio = fat.length; for (let i = 0; i < k; i++) fat.push(i === k - 1 ? FINE : fat.length + 1); const b = Buffer.alloc(k * 512); v.dati.copy(b); corpo.push(b) }
  assert.ok(fat.length <= 128, 'prova troppo grande')
  const h = Buffer.alloc(512); Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(h)
  h.writeUInt16LE(3, 26); h.writeUInt16LE(0xfffe, 28); h.writeUInt16LE(9, 30); h.writeUInt16LE(6, 32); h.writeUInt32LE(1, 44); h.writeUInt32LE(1, 48); h.writeUInt32LE(0, 56); h.writeUInt32LE(FINE, 60); h.writeUInt32LE(FINE, 68)
  for (let i = 0; i < 109; i++) h.writeUInt32LE(i ? LIBERO : 0, 76 + i * 4)
  const f = Buffer.alloc(512, 0xff); fat.forEach((x, i) => f.writeUInt32LE(x, i * 4))
  const d = Buffer.alloc(nDir * 512)
  voci.forEach((v, i) => { const p = i * 128; d.write(v.nome, p, 'utf16le'); d.writeUInt16LE(v.nome.length * 2 + 2, p + 64); d[p + 66] = v.tipo; for (const q of [68, 72, 76]) d.writeUInt32LE(LIBERO, p + q); d.writeUInt32LE(v.inizio ?? 0, p + 116); d.writeUInt32LE(v.dati?.length ?? 0, p + 120) })
  // i figli di una cartella: una catena di fratelli destri
  for (const v of voci) v.figli.forEach((c, k) => { if (!k) d.writeUInt32LE(c, voci.indexOf(v) * 128 + 76); else d.writeUInt32LE(c, v.figli[k - 1] * 128 + 72) })
  return Buffer.concat([h, f, d, ...corpo])
}
const u16 = (...x) => { const b = Buffer.alloc(x.length * 2); x.forEach((v, i) => b.writeUInt16LE(v, i * 2)); return b }
const u32 = (...x) => { const b = Buffer.alloc(x.length * 4); x.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4)); return b }
const f64 = (v) => { const b = Buffer.alloc(8); b.writeDoubleLE(v); return b }

try {
  await build({ configFile: false, logLevel: 'silent', build: { lib: { entry: { anonimizza: 'src/lib/anonimizza.ts', persone: 'src/lib/persone.ts' }, formats: ['es'], fileName: (_, x) => `${x}.mjs` }, outDir: out, emptyOutDir: false, minify: false } })
  const imp = (x) => import(pathToFileURL(path.join(out, `${x}.mjs`)).href)
  const a = await imp('anonimizza'), pe = await imp('persone')

  // ---------- Anonimizza: elenco delle voci
  const testo = 'Il sig. Mario Rossi, residente in Via Roma 3, 41012 Carpi (MO), scrive alla Rossi Impianti S.r.l. Rossi paga € 100,00 il 3 marzo 2026. L’avv. Lara Ferrari risponde il 3 marzo 2026.'
  const r = a.anonimizza(testo)
  const voce = (x, t) => x.voci.find((v) => v.forme.includes(t))
  assert.equal(voce(r, 'Mario Rossi'), voce(r, 'Rossi'), 'la persona è una voce sola, con tutte le sue forme')
  assert.equal(voce(r, 'Mario Rossi').testo, 'Mario Rossi'); assert.equal(voce(r, '3 marzo 2026').n, 2)
  assert.ok(r.voci.every((v) => v.attiva && v.ph)); assert.equal(r.voci.length, r.uniche)
  const senza = a.anonimizza(testo, { chiaviIgnorate: [voce(r, 'Mario Rossi').chiave] })
  assert.ok(senza.testo.includes('Mario Rossi') && / Rossi paga/.test(senza.testo) && !senza.testo.includes('Impianti'), senza.testo)
  assert.equal(voce(senza, 'Rossi').attiva, false); assert.equal(senza.voci.length, r.voci.length, 'le voci lasciate in chiaro restano nell’elenco')
  assert.ok(!Object.values(senza.mappa).includes('Mario Rossi'))
  // togliere la società non fa comparire «Rossi» o «Mario Rossi» al suo posto
  const senzaSrl = a.anonimizza(testo, { chiaviIgnorate: [r.voci.find((v) => v.tag === 'ORG').chiave] })
  assert.ok(senzaSrl.testo.includes('Rossi Impianti S.r.l.'), senzaSrl.testo)
  const senzaDate = a.anonimizza(testo, { esclusi: ['DATE'] })
  assert.ok(senzaDate.testo.includes('3 marzo 2026') && senzaDate.voci.some((v) => v.tag === 'DATE' && !v.attiva))
  assert.equal(a.ripristina(senza.testo, senza.mappa).testo, testo)
  ok('elenco delle voci: una riga per persona, voci e categorie lasciate in chiaro restano elencate, nessun dato diverso compare al loro posto')

  // ---------- Anonimizza: inesattezze corrette
  const quieto = (t) => { const x = a.anonimizza(t); assert.equal(x.entita, 0, `${t} → ${JSON.stringify(x.voci.map((v) => [v.tag, v.testo]))}`) }
  for (const t of ['Contratto della durata di 4 anni.', 'Un locale di 100 mq al Primo Piano.', 'In Primo Grado e in Secondo Grado.', 'La legge 9 dicembre 1998, n. 431 e il D.Lgs. 28 del 4 marzo 2010.', 'Cass. civ., Sez. III, sentenza n. 12345/2019 del 9 maggio 2019.', 'IN VIA PRINCIPALE: accertare la responsabilità.', 'Buon Natale e Cordiali Saluti', 'Il Giudice Tutelare ha autorizzato.', 'La Regione Emilia Romagna.', 'Ordine di 20000 Pezzi.', 'Condanna alla pena di anni 3 di reclusione.', 'Lo Studio Legale Associato.', 'Diritto Romano, Rosa Bianca, Stella Polare.']) quieto(t)
  const trova = (t, ...attesi) => { const x = a.anonimizza(t); for (const e of attesi) assert.ok(x.segmenti.some((s) => s.tag && `${s.tag}:${s.t}` === e), `manca ${e} in ${JSON.stringify(x.voci.map((v) => `${v.tag}:${v.testo}`))}`) }
  trova('Il lavoratore Ahmed El Mansouri è assente.', 'FULLNAME:Ahmed El Mansouri')
  trova('Il minore Tommaso, figlio di Elena e di Karim Haddad.', 'FULLNAME:Tommaso', 'FULLNAME:Elena', 'FULLNAME:Karim Haddad')
  trova('In Fede Giovanni Battista Reverberi', 'FULLNAME:Giovanni Battista Reverberi')
  trova('Residente in Reggio Emilia, Via Principale 5.', 'CITY:Reggio Emilia', 'STREET:Via Principale 5')
  trova('Contratto del 3 maggio 2020. Edil S.p.A. ha pagato.', 'DATE:3 maggio 2020', 'ORG:Edil S.p.A.')
  trova('L’imputato, di anni 45, con auto AB 123 CD.', 'AGE:di anni 45', 'TARGA:AB 123 CD')
  ok('durate, leggi e sentenze citate, formule e modi di dire restano in chiaro; nomi stranieri, firme, minori e città riconosciuti')

  // ---------- Anagrafica: contatto trovato dal nome della pratica
  const testi = pe.testoPraticheContatti([{ id: 1, titolo: 'Eredità Bonacini', numero: '2026/014', rg: '55/2026', cliente_id: 7, controparte_id: 9 }])
  assert.ok(/eredita bonacini/.test(testi.get(7)) && /2026\/014/.test(testi.get(9)) && !testi.get(8), JSON.stringify([...testi]))
  ok('contatti trovati dal titolo, dal numero e dal R.G. delle pratiche collegate')

  // ---------- Word: stesse misure dell'anteprima
  const { genera } = require('../electron/documento'), { leggiZip, creaZip } = require('../electron/zip')
  const riga = (t) => ({ testo: t, dimensione: 'normale', allineamento: 'centro' })
  const tab = { tipo: 'table', celle: [[[{ t: 'A' }], [{ t: 'B' }]]] }
  const doc = { titolo: 'Prova', font: 'Arial', margini: { sopra: 20, sotto: 15, lati: 20 }, intestazione: [riga('Studio Ferrari')], footer: [riga('Piè')], corpo: [{ tipo: 'p', intero: true, runs: [{ t: 'Modena, 21 dicembre 2026' }], spazioPrima: 11.5, spazioDopo: 25.5 }, tab, { tipo: 'p', runs: [{ t: 'testo' }] }] }
  const parte = (d, p) => leggiZip(genera('docx', d)).leggi(p).toString()
  assert.match(parte(doc, 'word/header1.xml'), /<w:pBdr>(?:(?!<w:p>).)*<\/w:p><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="397" w:lineRule="exact"\/>(?:(?!<w:p>).)*<\/w:p><\/w:hdr>$/, 'sotto la linea 7 mm esatti')
  assert.match(parte(doc, 'word/settings.xml'), /compatibilityMode"[^>]*w:val="15"/)
  assert.ok(parte(doc, '[Content_Types].xml').includes('/word/settings.xml') && parte(doc, 'word/_rels/document.xml.rels').includes('settings.xml'))
  assert.match(parte(doc, 'word/document.xml'), /w:top="1134"[^>]*w:bottom="850"[^>]*w:header="1134" w:footer="850"/, 'intestazione e piè di pagina ai margini, come nel PDF')
  assert.match(parte(doc, 'word/styles.xml'), /<w:spacing w:after="120" w:line="313" w:lineRule="auto"\/>/)
  const griglia = (x) => [...x.matchAll(/<w:gridCol w:w="(\d+)"/g)].reduce((s, m) => s + Number(m[1]), 0)
  const uno = griglia(parte(doc, 'word/document.xml')), due = griglia(parte({ ...doc, colonne: 2 }, 'word/document.xml'))
  assert.ok(uno > 9600 && uno <= 9638 && due <= (9638 - 510) / 2 && due > 4500, `tabella larga quanto la colonna: ${uno} e ${due}`)
  assert.match(parte({ ...doc, colonne: 2 }, 'word/document.xml'), /<w:spacing w:before="0" w:after="0" w:line="23" w:lineRule="exact"\/>(?:(?!<w:p>).)*<\/w:p><w:sectPr>/, 'la sezione finale vuota non aggiunge una riga')
  const rtf = genera('rtf', { ...doc, colonne: 2 }).toString('latin1')
  assert.ok(Math.max(...[...rtf.matchAll(/\\cellx(\d+)/g)].map((m) => Number(m[1]))) <= 4564 && rtf.includes('\\sl-397\\slmult0'))
  assert.match(leggiZip(genera('odt', { ...doc, colonne: 2 })).leggi('content.xml').toString(), /table:style-name="TabColonna"/)
  assert.match(fs.readFileSync('src/lib/documento.ts', 'utf8'), /\.luogo-data\.in-alto\{margin:0 0 9mm;padding-top:4mm\}/, 'anteprima e PDF: i 4 mm non si fondono con lo spazio sotto l’intestazione')
  ok('Word, OpenDocument e RTF: data a distanza esatta dalla linea, margini del PDF, interlinea dell’anteprima, tabelle dentro la colonna')

  // ---------- anteprime
  const af = require('../electron/anteprima-file')
  const scrivi = (nome, x) => { const f = path.join(out, nome); fs.writeFileSync(f, x); return f }
  const hDoc = af.contenuto('scripts/fixtures/anteprima/lettera.doc')
  assert.ok(/Lettera di prova/.test(hDoc) && /Città, perché, € 1\.200 – «prova»/.test(hDoc) && /Vedi il sito\./.test(hDoc) && !/HYPERLINK/.test(hDoc) && /Compenso\t1\.000/.test(hDoc) && /日本/.test(hDoc), hDoc)
  const rec = (tipo, ...d) => { const b = Buffer.concat(d); return Buffer.concat([u16(tipo, b.length), b]) }
  const bof = (t) => rec(0x809, u16(0x600, t, 0, 0), u32(0, 0)), eof = rec(0x0a)
  const str = (s) => Buffer.concat([u16(s.length), Buffer.from([0]), Buffer.from(s, 'latin1')])
  // la seconda stringa condivisa è spezzata tra SST e CONTINUE, e nel secondo pezzo passa a 2 byte per carattere
  const sst = rec(0xfc, u32(2, 2), str('Descrizione'), u16(8), Buffer.from([0]), Buffer.from('Comp', 'latin1')), cont = rec(0x3c, Buffer.from([1]), Buffer.from('enso', 'utf16le'))
  const globali = (pos) => Buffer.concat([bof(5), rec(0xe0, u16(0, 0), Buffer.alloc(16)), rec(0xe0, u16(0, 14), Buffer.alloc(16)), rec(0x85, u32(pos), Buffer.from([0, 0, 6, 0]), Buffer.from('Foglio')), sst, cont, eof])
  const pos = globali(0).length
  const foglio = Buffer.concat([bof(16), rec(0xfd, u16(0, 0, 0), u32(0)), rec(0xfd, u16(1, 0, 0), u32(1)), rec(0x203, u16(1, 1, 0), f64(1234.5)), rec(0x27e, u16(1, 2, 0), u32((150 << 2) | 3)), rec(0x203, u16(1, 3, 1), f64(46377)), rec(0x06, u16(2, 0, 0), Buffer.from([0, 0, 0, 0, 0, 0, 255, 255]), Buffer.alloc(8)), rec(0x207, str('risultato')), eof])
  const hXls = af.contenuto(scrivi('conti.xls', creaOle({ Workbook: Buffer.concat([globali(pos), foglio]) })))
  assert.ok(/<h3>Foglio<\/h3>/.test(hXls) && /<td>Compenso<\/td><td>1234,5<\/td><td>1,5<\/td><td>21\/12\/2026<\/td>/.test(hXls) && /risultato/.test(hXls), hXls)
  assert.throws(() => af.contenuto(scrivi('chiuso.xls', creaOle({ Workbook: Buffer.concat([bof(5), rec(0x2f, u16(1)), eof]) }))), /protetto da password/)
  const pr = (vi, tipo, d) => Buffer.concat([u16(vi, tipo), u32(d.length), d])
  const ppt = pr(15, 1000, pr(15, 4080, Buffer.concat([pr(0, 1011, Buffer.alloc(20)), pr(0, 4000, Buffer.from('Prima <slide>', 'utf16le')), pr(0, 4008, Buffer.from('punto uno\rpunto due', 'latin1')), pr(0, 1011, Buffer.alloc(20)), pr(0, 4000, Buffer.from('Seconda', 'utf16le'))])))
  const hPpt = af.contenuto(scrivi('slide.ppt', creaOle({ 'PowerPoint Document': ppt })))
  assert.ok(/Diapositiva 1<\/span><h3>Prima &lt;slide&gt;<\/h3><p>punto uno<\/p><p>punto due<\/p>/.test(hPpt) && /Diapositiva 2<\/span><h3>Seconda/.test(hPpt), hPpt)
  const t16 = (s) => Buffer.from(s, 'utf16le')
  const hMsg = af.contenuto(scrivi('mail.msg', creaOle({ '__substg1.0_0037001F': t16('Oggetto'), '__substg1.0_0C1A001F': t16('Lara Ferrari'), '__substg1.0_0E04001F': t16('Mario'), '__substg1.0_1000001F': t16('Buongiorno,\r\n<b>ciao</b>'), '__attach_version1.0_#00000000/__substg1.0_3707001F': t16('atto.pdf') })))
  assert.ok(/<h3>Oggetto<\/h3>/.test(hMsg) && /Lara Ferrari/.test(hMsg) && /&lt;b&gt;ciao/.test(hMsg) && /Allegati:<\/b> atto\.pdf/.test(hMsg), hMsg)
  ok('anteprima di Word, Excel, PowerPoint 97-2003 e dei messaggi di Outlook; file protetti segnalati')

  // busta firmata CAdES: con lunghezze definite e con lunghezze indefinite e contenuto a pezzi
  const der = (tag, d) => Buffer.concat([Buffer.from(d.length < 128 ? [tag, d.length] : [tag, 0x82, d.length >> 8, d.length & 255]), d]), ind = (tag, d) => Buffer.concat([Buffer.from([tag, 0x80]), d, Buffer.alloc(2)])
  const oid = (h) => der(6, Buffer.from(h, 'hex')), signed = oid('2a864886f70d010702'), data = oid('2a864886f70d010701'), testa = [der(2, Buffer.from([1])), der(0x31, Buffer.alloc(0))]
  const md = Buffer.from('# Firmato\n\n- voce'.padEnd(300, ' x'))
  const busta = der(0x30, Buffer.concat([signed, der(0xa0, der(0x30, Buffer.concat([...testa, der(0x30, Buffer.concat([data, der(0xa0, der(4, md))]))])))]))
  const pezzi = ind(0x30, Buffer.concat([signed, ind(0xa0, ind(0x30, Buffer.concat([...testa, ind(0x30, Buffer.concat([data, ind(0xa0, ind(0x24, Buffer.concat([der(4, md.subarray(0, 200)), der(4, md.subarray(200))])))]))])))]))
  for (const b of [busta, pezzi, Buffer.from(busta.toString('base64'))]) assert.ok(af.contenuto(scrivi('nota.md.p7m', b)).includes('<h1>Firmato</h1>'))
  assert.ok(/firma non viene verificata/.test(af.pagina(path.join(out, 'nota.md.p7m'), 'nota.md.p7m')))
  assert.equal(af.leggi(scrivi('atto.pdf.p7m', der(0x30, Buffer.concat([signed, der(0xa0, der(0x30, Buffer.concat([...testa, der(0x30, Buffer.concat([data, der(0xa0, der(4, Buffer.from('%PDF-1.7')))]))])))])))).ext, '.pdf')
  assert.throws(() => af.contenuto(scrivi('solo.md.p7m', der(0x30, Buffer.concat([signed, der(0xa0, der(0x30, Buffer.concat([...testa, der(0x30, data)])))])))), /solo la firma/)
  assert.ok(af.contenuto(scrivi('finto.doc', '{\\rtf1\\ansi Ciao\\par}')).includes('Ciao'), '«.doc» che è un RTF')
  assert.ok(af.contenuto(scrivi('modello.dotx', genera('docx', doc))).includes('Studio Ferrari'))
  assert.ok(af.contenuto(scrivi('archivio.zip', creaZip([{ nome: 'atti/<uno>.pdf', dati: Buffer.from('x') }]))).includes('<li>atti/&lt;uno&gt;.pdf</li>'))
  assert.ok(af.contenuto(scrivi('logo.svg', '<svg onload="alert(1)"/>')).startsWith('<img alt="" src="data:image/svg+xml;base64,'))
  assert.ok(af.contenuto(scrivi('impostazioni.ini', '[a]\nb=1')).startsWith('<pre>'), 'estensione ignota ma testo')
  assert.throws(() => af.contenuto(scrivi('dati.bin', Buffer.from([1, 2, 0, 4, 5]))), /non disponibile/)
  ok('anteprima di file firmati, RTF rinominati, modelli Word, archivi, SVG e testo; dati binari segnalati')

  // file rovinati: sempre un errore, mai un blocco
  const doc0 = fs.readFileSync('scripts/fixtures/anteprima/lettera.doc'), xls0 = fs.readFileSync(path.join(out, 'conti.xls'))
  const t0 = Date.now(); let seme = 7; const caso = (k) => { seme = (seme * 1103515245 + 12345) % 2147483648; return seme % k }
  for (const base of [doc0, xls0, busta, pezzi]) for (let i = 0; i < 300; i++) {
    const b = Buffer.from(i % 3 ? base : base.subarray(0, caso(base.length)))
    for (let k = 0; k < 4 && b.length; k++) b[caso(i % 2 ? b.length : Math.min(b.length, 700))] = caso(256)
    const f = scrivi(base === busta || base === pezzi ? 'x.txt.p7m' : 'x.doc', b)
    try { af.contenuto(f) } catch (e) { assert.ok(e instanceof Error) }
  }
  assert.ok(Date.now() - t0 < 30000, `${Date.now() - t0} ms`)
  ok('1.200 file rovinati a caso: nessun blocco')
} finally { fs.rmSync(out, { recursive: true, force: true }) }

// ---------- file costruiti apposta per bloccare le espressioni regolari ----------
{
  const { rtfTesto } = require('../electron/anteprima-file.js')
  const t0 = Date.now()
  rtfTesto('{\\fonttbl'.repeat(80000)); rtfTesto('{\\*'.repeat(80000))
  assert.ok(Date.now() - t0 < 2000, `${Date.now() - t0} ms`)
  assert.equal(rtfTesto('{\\rtf1{\\fonttbl{\\f0 Arial;}}Buongiorno\\par Saluti}'), 'Buongiorno\nSaluti')
  const { messaggioMsg } = require('../electron/ole.js')
  const msg = (html) => messaggioMsg({ nomi: [], leggi: (n) => (n === '__substg1.0_10130102' ? Buffer.from(html) : null) }).corpo
  const t1 = Date.now()
  msg('<style'.repeat(80000)); msg('<'.repeat(500000))
  assert.ok(Date.now() - t1 < 2000, `${Date.now() - t1} ms`)
  assert.equal(msg('<style>p{}</style><p>Ciao <b>Lara</b></p>').trim(), 'Ciao Lara')
  ok('RTF e messaggi costruiti apposta: nessun blocco')
}
