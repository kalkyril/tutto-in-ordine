import { destinatarioParcella } from './destinatario'
import type { Anagrafica, Ora, Parcella, Pratica, Settings, Spesa } from '../types'
import { parse } from './dates'
import { fmtNum } from './format'
import { valoreOra } from './attivita'

export const incassatoNetto = (p: Parcella) => p.stato === 'pagata' ? p.netto : p.stato === 'emessa' ? Math.min(p.netto, Math.max(0, p.incassato || 0)) : 0
export const residuo = (p: Parcella) => Math.max(0, Math.round((p.netto - incassatoNetto(p)) * 100) / 100)

const num = (n: number) => (Math.round((n || 0) * 100) / 100).toFixed(2).replace('.', ',')
// una cella che inizia con = + - @ verrebbe interpretata da Excel come formula: si antepone un apice
const testo = (s: unknown) => { let t = String(s ?? '').replace(/\r?\n/g, ' ').trim(); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t }
const dataIt = (s?: string | null) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '')

const TIPO: Record<string, string> = { preventivo: 'Preventivo', parcella: 'Parcella', proforma: 'Nota pro forma', nota_credito: 'Nota di credito' }

/** Prima nota / registro dei documenti dell'anno in CSV (separatore «;», decimali con virgola, apribile con Excel). */
export function primaNotaCsv(parcelle: Parcella[], anagrafica: Map<number, Anagrafica>, pratiche: Map<number, Pratica>, anno: number, nomeDocumento = 'Parcella'): string {
  const intest = ['Numero', 'Data', 'Tipo', 'Stato', 'Cliente', 'Codice fiscale', 'Partita IVA', 'Pratica', 'Oggetto', 'Compensi', 'Spese generali', 'CPA', 'Imponibile', 'IVA', 'Spese esenti art. 15', 'Bollo', 'Ritenuta', 'Totale', 'Netto a pagare', 'Data pagamento']
  const righe = parcelle.filter((p) => p.anno === anno).sort((a, b) => a.data.localeCompare(b.data) || a.progressivo - b.progressivo).map((p) => {
    const c = destinatarioParcella(p, anagrafica), pr = p.pratica_id ? pratiche.get(p.pratica_id) : undefined
    const annullata = p.stato === 'annullata'
    // la nota di credito compensa la fattura stornata: importi negativi
    const v = (n: number) => (annullata ? num(0) : num(p.tipo === 'nota_credito' ? -n : n))
    return [p.numero, dataIt(p.data), p.tipo === 'parcella' ? nomeDocumento : TIPO[p.tipo] || p.tipo, p.stato, c?.denominazione, c?.codice_fiscale, c?.partita_iva, pr ? `${pr.numero ? pr.numero + ' ' : ''}${pr.titolo}` : '', p.oggetto,
      v(p.compensi), v(p.spese_generali), v(p.cpa), v(p.imponibile), v(p.iva), v(p.spese_esenti), v(p.bollo), v(p.ritenuta), v(p.totale), v(p.netto), dataIt(p.data_pagamento)].map((x, i) => (i >= 9 && i <= 18 ? String(x) : testo(x))).join(';')
  })
  const tot = parcelle.filter((p) => p.anno === anno && (p.tipo === 'parcella' || p.tipo === 'nota_credito') && p.stato !== 'annullata' && p.stato !== 'bozza')
  const somma = (k: keyof Parcella) => tot.reduce((s, p) => s + (Number(p[k]) || 0) * (p.tipo === 'nota_credito' ? -1 : 1), 0)
  const riga = ['', '', '', '', '', '', '', '', 'TOTALE parcelle emesse e pagate', ...(['compensi', 'spese_generali', 'cpa', 'imponibile', 'iva', 'spese_esenti', 'bollo', 'ritenuta', 'totale', 'netto'] as (keyof Parcella)[]).map((k) => num(somma(k))), ''].join(';')
  return '﻿' + [intest.join(';'), ...righe, riga].join('\r\n') + '\r\n'
}

/** 1.0.4: rata attesa di un documento di vendita (piano di pagamento). */
export interface RataBase { id: number; parcella_id: number; data: string; importo: number }
export interface RataAperta { id: number | null; data: string; importo: number; numero: number; di: number }
/**
 * Le rate ancora da incassare: l'incassato copre le rate in ordine di data; il residuo del documento che le rate non
 * coprono (piano più corto del netto) va alla scadenza normale (`id` null). Le rate non superano mai il residuo.
 */
export function rateAperte(rate: RataBase[], residuoDoc: number, incassato: number, scadenzaNormale: string): RataAperta[] {
  const ordinate = [...rate].sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id)
  let copre = Math.round(incassato * 100), resta = Math.round(residuoDoc * 100)
  const out: RataAperta[] = []
  ordinate.forEach((r, i) => {
    let c = Math.round(r.importo * 100); const preso = Math.min(c, copre); c -= preso; copre -= preso
    c = Math.min(c, resta); resta -= c
    if (c > 0) out.push({ id: r.id, data: r.data.slice(0, 10), importo: c / 100, numero: i + 1, di: ordinate.length })
  })
  if (resta > 0) out.push({ id: null, data: scadenzaNormale, importo: resta / 100, numero: 0, di: ordinate.length })
  return out
}
export interface Sollecito { parcella: Parcella; cliente?: ReturnType<typeof destinatarioParcella>; giorni: number; scadenza: string
  /** 1.0.4: con un piano di pagamento, la rata più vecchia ancora aperta e l'importo già scaduto */
  rata?: string; importo?: number }
/** Parcelle emesse e non ancora pagate: giorni dalla scadenza (data di emissione + termine di pagamento), dalla più vecchia. */
export function solleciti(parcelle: Parcella[], anagrafica: Map<number, Anagrafica>, oggi = new Date(), terminiGiorni = 30, rate: RataBase[] = []): Sollecito[] {
  const o = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate())
  const ymd = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  // rate raggruppate una volta per documento (come movimenti() in pagamenti.ts), non rilette per ogni documento aperto
  const ratePer = new Map<number, RataBase[]>()
  for (const r of rate) { const l = ratePer.get(r.parcella_id); if (l) l.push(r); else ratePer.set(r.parcella_id, [r]) }
  return parcelle.filter((p) => p.tipo === 'parcella' && p.stato === 'emessa' && residuo(p) > 0).map((p) => {
    const d = parse(p.data, 0) || o
    let sc = p.scadenza_pagamento ? parse(p.scadenza_pagamento, 0) || d : new Date(d.getFullYear(), d.getMonth(), d.getDate() + terminiGiorni)
    const base = { parcella: p, cliente: destinatarioParcella(p, anagrafica) }
    const piano = ratePer.get(p.id) || []
    if (piano.length) {
      // piano di pagamento: conta la rata aperta più vecchia; l'importo è ciò che è già scaduto (o la prossima rata)
      const aperte = rateAperte(piano, residuo(p), incassatoNetto(p), ymd(sc)), prima = aperte[0]
      sc = parse(prima.data, 0) || sc
      const scadute = aperte.filter((x) => x.data <= ymd(o)).reduce((s, x) => s + x.importo, 0)
      return { ...base, giorni: Math.round((o.getTime() - sc.getTime()) / 86400000), scadenza: ymd(sc), rata: prima.id ? `rata ${prima.numero} di ${prima.di}` : undefined, importo: Math.round((scadute || prima.importo) * 100) / 100 }
    }
    return { ...base, giorni: Math.round((o.getTime() - sc.getTime()) / 86400000), scadenza: ymd(sc) }
  }).sort((a, b) => b.giorni - a.giorni)
}

/** Testo cortese di sollecito (da rileggere e adattare prima dell'invio). */
export function testoSollecito(s: Sollecito, st: Settings['studio']): { oggetto: string; corpo: string } {
  const p = s.parcella, nome = s.cliente?.denominazione || ''
  const importo = `€ ${fmtNum(s.importo ?? residuo(p))}`
  const ritardo = s.giorni > 0
  return {
    oggetto: `Promemoria di pagamento — nota n. ${p.numero}`,
    corpo: [`Gentile ${nome || 'cliente'},`, '',
      `con la presente Le ricordo che la nota n. ${p.numero} del ${dataIt(p.data)}${p.oggetto ? ` (${p.oggetto.replace(/\s+/g, ' ').trim()})` : ''}, ${s.rata ? `per la ${s.rata} (${importo})` : `dell'importo di ${importo}`}, ${ritardo ? `risulta ancora da saldare (scadenza ${dataIt(s.scadenza)})` : `scade il ${dataIt(s.scadenza)}`}.`,
      ...(st?.iban ? ['', `Le coordinate per il pagamento sono: ${st.iban}.`] : []),
      '', 'Se ha già provveduto, La prego di ignorare questo messaggio e di inviarmi, se possibile, la contabile.', '', 'Cordiali saluti',
      st?.titolare || st?.nome || ''].join('\n'),
  }
}

/** Righe raggruppate per pratica, nell'ordine in cui arrivano (le somme restano identiche al centesimo). */
function perPratica<T extends { pratica_id: number | null }>(righe: T[]): Map<number | null, T[]> {
  const m = new Map<number | null, T[]>()
  for (const r of righe) { const l = m.get(r.pratica_id); if (l) l.push(r); else m.set(r.pratica_id, [r]) }
  return m
}

export interface RedditivitaPratica { pratica: Pratica; minuti: number; valoreOre: number; spese: number; fatturato: number; incassato: number; daIncassare: number; oreNonFatturate: number }
/** Per ogni pratica: ore, valore delle ore, spese anticipate, fatturato e incassato; utile per capire quali pratiche rendono. */
export function redditivita(pratiche: Pratica[], ore: Ora[], spese: Spesa[], parcelle: Parcella[]): RedditivitaPratica[] {
  // righe raggruppate una volta per pratica: con migliaia di pratiche non si rileggono tutte le righe per ognuna
  const orePer = perPratica(ore), spesePer = perPratica(spese)
  const fattPer = perPratica(parcelle.filter((x) => x.tipo === 'parcella' && (x.stato === 'emessa' || x.stato === 'pagata')))
  return pratiche.map((pratica) => {
    const o = orePer.get(pratica.id) || [], s = spesePer.get(pratica.id) || [], f = fattPer.get(pratica.id) || []
    return {
      pratica, minuti: o.reduce((t, x) => t + x.minuti, 0), valoreOre: o.reduce((t, x) => t + valoreOra(x), 0), spese: s.reduce((t, x) => t + x.importo, 0),
      fatturato: f.reduce((t, x) => t + x.imponibile, 0), incassato: f.reduce((t, x) => t + (x.netto ? x.imponibile * incassatoNetto(x) / x.netto : 0), 0), daIncassare: f.filter((x) => x.stato === 'emessa').reduce((t, x) => t + residuo(x), 0),
      oreNonFatturate: o.filter((x) => !x.parcella_id).reduce((t, x) => t + valoreOra(x), 0),
    }
  }).filter((r) => r.minuti || r.spese || r.fatturato).sort((a, b) => b.fatturato - a.fatturato || b.valoreOre - a.valoreOre)
}

export const csvPratiche = (righe: RedditivitaPratica[]) => '﻿' + [['Pratica', 'Titolo', 'Ore', 'Valore ore', 'Spese anticipate', 'Fatturato (imponibile)', 'Incassato (imponibile)', 'Da incassare', 'Ore non ancora fatturate (valore)'].join(';'),
  ...righe.map((r) => [testo(r.pratica.numero), testo(r.pratica.titolo), num(r.minuti / 60), num(r.valoreOre), num(r.spese), num(r.fatturato), num(r.incassato), num(r.daIncassare), num(r.oreNonFatturate)].join(';'))].join('\r\n') + '\r\n'

/** Una riga per voce, da verificare e adattare al proprio servizio fiscale. Nessuna trasmissione. */
export function datiFatturazioneCsv(documenti: Parcella[], anagrafica: Map<number, Anagrafica>): string {
  const header=['Documento TIO','Data','Tipo','Cliente','CF','Partita IVA','Indirizzo','CAP','Città','Provincia','PEC','Email','Oggetto','Tipo voce','Descrizione voce','Quantità','Importo unitario','Contributo','Contributo %','IVA %','Ritenuta %','Bollo','Netto documento']
  const rows=documenti.flatMap(p=>{const c=destinatarioParcella(p, anagrafica);return (p.voci||[]).map(v=>[p.numero,p.data,TIPO[p.tipo],c?.denominazione,c?.codice_fiscale,c?.partita_iva,c?.indirizzo,c?.cap,c?.citta,c?.provincia,c?.pec,c?.email,p.oggetto,v.tipo,v.descrizione,num(v.quantita),num(v.importo),p.contributo_nome||'CPA',num(p.cpa_perc),num(p.iva_perc),num(p.rit_perc),num(p.bollo),num(p.netto)].map(testo).join(';'))})
  return '\uFEFF'+[header.join(';'),...rows].join('\r\n')+'\r\n'
}
