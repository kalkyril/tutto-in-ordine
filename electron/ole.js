'use strict'
// 1.0.8: lettura del contenuto dei formati di Office 97-2003 (.doc, .xls, .ppt) e dei messaggi di Outlook (.msg) per
// l'anteprima. Sono contenitori OLE (Compound File Binary) con dentro flussi binari documentati da Microsoft (MS-CFB,
// MS-DOC, MS-XLS, MS-PPT, MS-OXMSG). Sola lettura: si estraggono testo e tabelle; macro e oggetti incorporati non vengono
// mai aperti. Ogni posizione letta dal file è controllata e ogni ciclo ha un limite: un file rovinato dà un errore, non un blocco.

const FIRMA = 'd0cf11e0a1b11ae1'
const MAX_FLUSSO = 64 * 1024 * 1024
const MAX_TESTO = 2_000_000
const latino = new TextDecoder('windows-1252')
const eOle = (buf) => buf.length >= 512 && buf.subarray(0, 8).toString('hex') === FIRMA
const PROTETTO = 'Il file è protetto da password: usa «Apri»'
const rovinato = () => new Error('Il file è danneggiato o incompleto')

/** Flussi del contenitore: nomi con il percorso («__attach…/__substg…») e lettura. */
function apriOle(buf) {
  if (!eOle(buf)) throw new Error('Il file non è un documento di Office valido')
  const v = buf.readUInt16LE(26), ss = 1 << buf.readUInt16LE(30), mini = 1 << buf.readUInt16LE(32)
  if (![3, 4].includes(v) || ![512, 4096].includes(ss) || mini !== 64) throw rovinato()
  const nSettori = Math.ceil(buf.length / ss)
  const settore = (n) => { const a = (n + 1) * ss; if (n > nSettori || a >= buf.length) throw rovinato(); return buf.subarray(a, a + ss) }
  const perSettore = ss / 4
  const difat = []
  for (let i = 0; i < 109; i++) { const x = buf.readUInt32LE(76 + i * 4); if (x < 0xfffffffa) difat.push(x) }
  for (let n = buf.readUInt32LE(68), giri = 0; n < 0xfffffffa; giri++) {
    if (giri > nSettori) throw rovinato()
    const s = settore(n); if (s.length < ss) throw rovinato()
    for (let i = 0; i < perSettore - 1; i++) { const x = s.readUInt32LE(i * 4); if (x < 0xfffffffa) difat.push(x) }
    n = s.readUInt32LE(ss - 4)
  }
  if (difat.length > nSettori) throw rovinato()
  const fat = []
  for (const n of difat) { const s = settore(n); for (let i = 0; i + 4 <= s.length; i += 4) fat.push(s.readUInt32LE(i)) }
  const catena = (inizio, tabella, pezzo, max) => {
    const out = []; let tot = 0
    for (let n = inizio, giri = 0; n < 0xfffffffa; giri++) {
      if (giri > tabella.length || n >= tabella.length) throw rovinato()
      const p = pezzo(n); out.push(p); tot += p.length
      if (tot >= max) break
      n = tabella[n]
    }
    return Buffer.concat(out)
  }
  const dir = catena(buf.readUInt32LE(48), fat, settore, MAX_FLUSSO)
  const voci = []
  for (let i = 0; i + 128 <= dir.length && voci.length < 20000; i += 128) {
    const l = Math.min(64, dir.readUInt16LE(i + 64))
    voci.push({ nome: dir.toString('utf16le', i, i + Math.max(0, l - 2)), tipo: dir[i + 66], sx: dir.readUInt32LE(i + 68), dx: dir.readUInt32LE(i + 72), figlio: dir.readUInt32LE(i + 76), inizio: dir.readUInt32LE(i + 116), dim: dir.readUInt32LE(i + 120) })
  }
  if (!voci.length) throw rovinato()
  const flussi = new Map(), viste = new Set()
  const pila = [[voci[0].figlio, '']]
  while (pila.length) {
    const [i, prefisso] = pila.pop()
    if (i >= voci.length || viste.has(i)) continue
    viste.add(i); const e = voci[i]
    pila.push([e.sx, prefisso], [e.dx, prefisso])
    if (e.tipo === 1) pila.push([e.figlio, `${prefisso}${e.nome}/`])
    else if (e.tipo === 2) flussi.set(prefisso + e.nome, e)
  }
  let miniFat = null, miniFlusso = null
  const leggi = (nome) => {
    const e = flussi.get(nome); if (!e) return null
    if (e.dim > MAX_FLUSSO) throw new Error('File troppo grande per l’anteprima: usa «Apri»')
    if (!e.dim) return Buffer.alloc(0)
    if (e.dim >= buf.readUInt32LE(56)) return catena(e.inizio, fat, settore, e.dim).subarray(0, e.dim)
    if (!miniFat) {
      const m = catena(buf.readUInt32LE(60), fat, settore, MAX_FLUSSO); miniFat = []
      for (let i = 0; i + 4 <= m.length; i += 4) miniFat.push(m.readUInt32LE(i))
      miniFlusso = catena(voci[0].inizio, fat, settore, MAX_FLUSSO)
    }
    return catena(e.inizio, miniFat, (n) => { if (n * 64 >= miniFlusso.length) throw rovinato(); return miniFlusso.subarray(n * 64, n * 64 + 64) }, e.dim).subarray(0, e.dim)
  }
  return { nomi: [...flussi.keys()], leggi }
}

// ------------------------------------------------------------------ Word 97-2003

/** Paragrafi del documento; le celle delle tabelle sono separate da tabulazioni, le righe da a capo. */
function testoDoc(ole) {
  const w = ole.leggi('WordDocument')
  if (!w || w.length < 0x1aa || w.readUInt16LE(0) !== 0xa5ec) throw new Error('Il file non sembra un documento Word valido')
  const segni = w.readUInt16LE(10)
  if (segni & 0x100) throw new Error(PROTETTO)
  if (w.readUInt16LE(2) < 0xc1) throw new Error('Documento Word precedente al 1997: usa «Apri»')
  const t = ole.leggi(segni & 0x200 ? '1Table' : '0Table'); if (!t) throw rovinato()
  let p = w.readUInt32LE(0x1a2); const fine = p + w.readUInt32LE(0x1a6)
  if (fine > t.length) throw rovinato()
  while (p < fine && t[p] === 1) p += 3 + t.readUInt16LE(p + 1)
  if (p + 5 > fine || t[p] !== 2) throw rovinato()
  const n = Math.floor((t.readUInt32LE(p + 1) - 4) / 12); p += 5
  if (n < 1 || p + n * 12 + 4 > t.length) throw rovinato()
  let s = ''
  // soltanto il corpo (ccpText): note, intestazioni e commenti vengono dopo nello stesso flusso
  const corpo = w.readUInt32LE(0x4c)
  for (let i = 0; i < n && s.length < MAX_TESTO; i++) {
    const a = t.readUInt32LE(p + i * 4), b = Math.min(corpo, t.readUInt32LE(p + (i + 1) * 4))
    if (b <= a) continue
    const fc = t.readUInt32LE(p + (n + 1) * 4 + i * 8 + 2), compresso = fc & 0x40000000, da = compresso ? (fc & 0x3fffffff) >>> 1 : fc & 0x3fffffff
    const byte = (b - a) * (compresso ? 1 : 2)
    if (da + byte > w.length) throw rovinato()
    s += compresso ? latino.decode(w.subarray(da, da + byte)) : w.toString('utf16le', da, da + byte)
  }
  // campi: tra \x13 e \x14 c'è il codice (non si mostra), tra \x14 e \x15 il risultato
  let out = '', nascosto = 0; const campi = []
  for (const c of s.slice(0, MAX_TESTO)) {
    if (c === '\x13') { campi.push(true); nascosto++; continue }
    if (c === '\x14') { if (campi[campi.length - 1]) { campi[campi.length - 1] = false; nascosto-- } continue }
    if (c === '\x15') { if (campi.pop()) nascosto--; continue }
    if (!nascosto) out += c
  }
  return out.replace(/\x07\x07/g, '\n').replace(/\x07/g, '\t').replace(/[\r\x0b\x0c\x0e]/g, '\n').replace(/\x1e/g, '-').replace(/[\x00-\x08\x0f-\x1f]/g, '')
}

// ------------------------------------------------------------------ Excel 97-2003

const FORMATI_DATA = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47])
const due = (x) => String(x).padStart(2, '0')
function dataExcel(v, dal1904, id) {
  const d = new Date(Math.round((v - (dal1904 ? 24107 : 25569)) * 86400) * 1000); if (Number.isNaN(d.getTime())) return String(v)
  const giorno = `${due(d.getUTCDate())}/${due(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`, ora = `${due(d.getUTCHours())}:${due(d.getUTCMinutes())}`
  return v < 1 || [18, 19, 20, 21, 45, 46, 47].includes(id) ? ora : v % 1 ? `${giorno} ${ora}` : giorno
}
const numero = (v) => (Number.isFinite(v) ? String(Math.round(v * 1e10) / 1e10).replace('.', ',') : '')

/** Fogli: [{ nome, righe: string[][] }], con valori e risultati delle formule (al massimo `maxRighe` × `maxColonne`). */
function fogliXls(ole, { maxFogli = 10, maxRighe = 1001, maxColonne = 60 } = {}) {
  const w = ole.leggi('Workbook') || ole.leggi('Book'); if (!w) throw new Error('Il file non sembra un foglio Excel valido')
  const record = function* (da) {
    for (let p = da; p + 4 <= w.length;) { const tipo = w.readUInt16LE(p), l = w.readUInt16LE(p + 2); if (p + 4 + l > w.length) return; yield { tipo, d: w.subarray(p + 4, p + 4 + l) }; p += 4 + l }
  }
  const fogli = [], sst = [], xf = [], formati = new Map(); let dal1904 = false, blocchi = null, biff8 = true
  /** Stringa con lunghezza e indicatore (1 byte = 1 o 2 byte per carattere). */
  const corta = (d, p, n) => { if (!biff8) return latino.decode(d.subarray(p, p + n)); const largo = d[p] & 1; return largo ? d.toString('utf16le', p + 1, p + 1 + n * 2) : d.toString('latin1', p + 1, p + 1 + n) }
  for (const { tipo, d } of record(0)) {
    if (tipo === 0x809 && d.length >= 2) biff8 = d.readUInt16LE(0) === 0x600
    if (tipo === 0x2f) throw new Error(PROTETTO)
    if (tipo === 0x0a) break
    if (tipo === 0x3c && blocchi) { blocchi.push(d); continue }
    if (tipo === 0xfc) { blocchi = [d]; continue }
    if (tipo === 0x22) dal1904 = d.readUInt16LE(0) === 1
    if (tipo === 0x85 && d[5] === 0) fogli.push({ pos: d.readUInt32LE(0), nome: corta(d, 7, d[6]) })
    if (tipo === 0xe0) xf.push(d.readUInt16LE(2))
    if (tipo === 0x41e && biff8) formati.set(d.readUInt16LE(0), corta(d, 4, d.readUInt16LE(2)))
  }
  if (blocchi) leggiSst(blocchi, sst)
  const eData = (ixf) => { const id = xf[ixf]; return FORMATI_DATA.has(id) || /[dmyhg]/i.test((formati.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').replace(/general|standard/gi, '')) }
  const valore = (v, ixf) => (eData(ixf) ? dataExcel(v, dal1904, xf[ixf]) : numero(v))
  const rk = (n) => { let v; if (n & 2) v = n >> 2; else { const b = Buffer.alloc(8); b.writeInt32LE(n & ~3, 4); v = b.readDoubleLE(0) } return n & 1 ? v / 100 : v }
  return fogli.slice(0, maxFogli).map(({ pos, nome }) => {
    const righe = []; let attesa = null, livello = 0
    const metti = (r, c, v) => { if (r < maxRighe && c < maxColonne && v !== '') (righe[r] ||= [])[c] = v }
    for (const { tipo, d } of record(pos)) {
      if (tipo === 0x809) { livello++; continue }
      if (tipo === 0x0a) { if (--livello <= 0) break; continue }
      if (livello !== 1 || d.length < 6) { if (tipo !== 0x207) continue }
      if (tipo === 0x207) { if (attesa) metti(...attesa, corta(d, 2, d.readUInt16LE(0))); attesa = null; continue }
      const r = d.readUInt16LE(0), c = d.readUInt16LE(2), ixf = d.readUInt16LE(4)
      if (tipo === 0xfd && d.length >= 10) metti(r, c, sst[d.readUInt32LE(6)] ?? '')
      else if (tipo === 0x204 && d.length >= 8) metti(r, c, corta(d, 8, d.readUInt16LE(6)))
      else if (tipo === 0x203 && d.length >= 14) metti(r, c, valore(d.readDoubleLE(6), ixf))
      else if (tipo === 0x27e && d.length >= 10) metti(r, c, valore(rk(d.readInt32LE(6)), ixf))
      else if (tipo === 0xbd) for (let i = 0; 4 + i * 6 + 6 <= d.length - 2; i++) metti(r, c + i, valore(rk(d.readInt32LE(6 + i * 6)), d.readUInt16LE(4 + i * 6)))
      else if (tipo === 0x205 && d.length >= 8) metti(r, c, d[7] ? '#ERRORE' : d[6] ? 'VERO' : 'FALSO')
      else if (tipo === 0x06 && d.length >= 14) {
        if (d.readUInt16LE(12) !== 0xffff) metti(r, c, valore(d.readDoubleLE(6), ixf))
        else if (d[6] === 0) attesa = [r, c]
        else if (d[6] === 1) metti(r, c, d[8] ? 'VERO' : 'FALSO')
      }
    }
    return { nome, righe: Array.from(righe, (x) => Array.from(x || [], (v) => v ?? '')) }
  })
}

/** Tabella delle stringhe condivise: una stringa può continuare nel blocco seguente, che riparte con il suo indicatore. */
function leggiSst(blocchi, out) {
  let b = 0, p = 8
  const totale = blocchi[0].readUInt32LE(4)
  const avanza = () => { while (b < blocchi.length && p >= blocchi[b].length) { p -= blocchi[b].length; b++ } return b < blocchi.length }
  const byte = () => { if (!avanza()) throw rovinato(); return blocchi[b][p++] }
  const u16 = () => byte() | (byte() << 8)
  try {
    for (let i = 0; i < totale && i < 500000 && avanza(); i++) {
      let n = u16(); const segni = byte(); let largo = segni & 1
      const formati = segni & 8 ? u16() : 0, est = segni & 4 ? (u16() | (u16() << 16)) >>> 0 : 0
      let s = ''
      while (n > 0) {
        if (p >= blocchi[b].length) { b++; p = 0; if (b >= blocchi.length) throw rovinato(); largo = blocchi[b][p++] & 1 }
        const k = Math.min(n, Math.floor((blocchi[b].length - p) / (largo ? 2 : 1))); if (!k) throw rovinato()
        s += blocchi[b].toString(largo ? 'utf16le' : 'latin1', p, p + k * (largo ? 2 : 1)); p += k * (largo ? 2 : 1); n -= k
      }
      out.push(s); p += formati * 4 + est
    }
  } catch { /* tabella incompleta: valgono le stringhe già lette */ }
}

// ------------------------------------------------------------------ PowerPoint 97-2003

/** Testo delle diapositive: [[riga]], titoli e punti elenco e poi le caselle di testo. */
function diapositivePpt(ole) {
  const d = ole.leggi('PowerPoint Document'); if (!d) throw new Error('Il file non sembra una presentazione PowerPoint valida')
  const elenco = [], disegni = []
  const righe = (s) => s.split(/[\r\n\x0b]/).map((x) => x.replace(/[\x00-\x1f]/g, '').trim()).filter(Boolean)
  const visita = (da, a, dove, livello) => {
    let corrente = dove
    for (let p = da; p + 8 <= a;) {
      const vi = d.readUInt16LE(p), tipo = d.readUInt16LE(p + 2), l = d.readUInt32LE(p + 4), inizio = p + 8, fine = inizio + l
      if (fine > a) return
      if (tipo === 1011 && dove === elenco) { corrente = []; elenco.push(corrente) }
      else if (tipo === 4000 && Array.isArray(corrente) && corrente !== elenco) corrente.push(...righe(d.toString('utf16le', inizio, fine)))
      else if (tipo === 4008 && Array.isArray(corrente) && corrente !== elenco) corrente.push(...righe(latino.decode(d.subarray(inizio, fine))))
      else if ((vi & 15) === 15 && livello < 12) {
        if (tipo === 4080) { if (vi >> 4 === 0) visita(inizio, fine, elenco, livello + 1) }
        else if (tipo === 1006) { const x = []; disegni.push(x); visita(inizio, fine, x, livello + 1) }
        else if (tipo !== 1016 && tipo !== 1008) visita(inizio, fine, corrente, livello + 1) // non gli schemi e le note
      }
      p = fine
    }
  }
  visita(0, d.length, null, 0)
  if (!elenco.length && !disegni.length) throw new Error('Nessuna diapositiva trovata nel file')
  return Array.from({ length: Math.max(elenco.length, disegni.length) }, (_, i) => [...new Set([...(elenco[i] || []), ...(disegni[i] || [])])]).slice(0, 500)
}

// ------------------------------------------------------------------ messaggio di Outlook

/** Messaggio .msg: mittente, destinatari, oggetto, testo e nomi degli allegati (che non vengono aperti). */
function messaggioMsg(ole) {
  const campo = (id, pre = '') => { const u = ole.leggi(`${pre}__substg1.0_${id}001F`); if (u) return u.toString('utf16le').replace(/\0/g, ''); const a = ole.leggi(`${pre}__substg1.0_${id}001E`); return a ? latino.decode(a).replace(/\0/g, '') : '' }
  const allegati = [...new Set(ole.nomi.map((n) => n.match(/^__attach_version1\.0_#[0-9A-F]+\//i)?.[0]).filter(Boolean))].map((p) => campo('3707', p) || campo('3704', p) || campo('3001', p)).filter(Boolean)
  // espressioni lineari: un messaggio costruito apposta («<<<<…») non deve bloccare l'app
  let corpo = campo('1000')
  if (!corpo.trim()) { const h = ole.leggi('__substg1.0_10130102'); corpo = h ? h.toString('utf8').slice(0, MAX_TESTO).replace(/<(style|script)\b[\s\S]*?(?:<\/\1>|$)/gi, '').replace(/<br\s*\/?>|<\/(?:p|div|tr|li)>/gi, '\n').replace(/<[^<>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&') : campo('1013').replace(/<[^<>]*>/g, ' ') }
  return { oggetto: campo('0037'), da: [campo('0C1A'), campo('5D01') || campo('0C1F')].filter(Boolean).join(' – '), a: campo('0E04'), cc: campo('0E03'), corpo: corpo.slice(0, MAX_TESTO), allegati }
}

module.exports = { eOle, apriOle, testoDoc, fogliXls, diapositivePpt, messaggioMsg }
