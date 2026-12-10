// 1.0.7: dati del preventivo dell'avvocato, come nei redattori di preventivo più usati: procedimento, controparte, ufficio
// giudiziario, grado di complessità, polizza e informazioni al cliente (art. 13, comma 5, e art. 12 L. 247/2012).
import { esc, money } from './format'
import type { DettaglioCalcolo } from './compenso'

export type Complessita = 'bassa' | 'media' | 'alta'
export interface DatiPreventivo {
  controparte?: string; ufficio?: string; complessita?: Complessita
  /** compagnia e numero della polizza di responsabilità civile professionale */
  polizza?: string
  /** acconto richiesto all'accettazione, in euro (0 = nessuno) */
  acconto?: number
  /** informazioni al cliente e riga per l'accettazione nel PDF (predefinito sì) */
  informativa?: boolean
}
export const NOMI_COMPLESSITA: Record<Complessita, string> = { bassa: 'Bassa', media: 'Media', alta: 'Alta' }

export function leggiDatiPreventivo(p: { dati_preventivo?: string | null } | null | undefined): DatiPreventivo {
  if (!p?.dati_preventivo) return {}
  try { const j = JSON.parse(p.dati_preventivo); return j && typeof j === 'object' && !Array.isArray(j) ? j : {} } catch { return {} }
}
/** JSON da salvare con il documento; null se non c'è niente da ricordare. */
export function scriviDatiPreventivo(d: DatiPreventivo): string | null {
  const pulito: DatiPreventivo = {
    ...(d.controparte?.trim() && { controparte: d.controparte.trim() }), ...(d.ufficio?.trim() && { ufficio: d.ufficio.trim() }),
    ...(d.complessita && { complessita: d.complessita }), ...(d.polizza?.trim() && { polizza: d.polizza.trim() }),
    ...(Number(d.acconto) > 0 && { acconto: Math.round(Number(d.acconto) * 100) / 100 }), ...(d.informativa === false && { informativa: false }),
  }
  return Object.keys(pulito).length ? JSON.stringify(pulito) : null
}

/**
 * Parte del PDF del preventivo dell'avvocato: dati dell'incarico, dettaglio delle fasi, informazioni al cliente e
 * accettazione. Le fasi arrivano dal calcolo con i parametri forensi, se c'è.
 */
export function preventivoAvvocatoHtml(d: DatiPreventivo, o: { dettaglio: DettaglioCalcolo | null; totale: number; validita?: string | null; titolare?: string; luogoData?: string }): { dati: string; chiusura: string } {
  const righe = [
    d.controparte && ['Controparte', d.controparte], d.ufficio && ['Ufficio giudiziario', d.ufficio],
    o.dettaglio && ['Parametri', `${o.dettaglio.competenza}${o.dettaglio.valoreAffare ? ' · ' + o.dettaglio.valoreAffare : ''}`],
    d.complessita && ['Grado di complessità', NOMI_COMPLESSITA[d.complessita]],
  ].filter(Boolean) as string[][]
  const fasi = o.dettaglio?.fasi.length ? `<table class="fasi"><thead><tr><th>Fase</th><th class="n">Compenso</th></tr></thead><tbody>${o.dettaglio.fasi.map((f) => `<tr><td>${esc(f.nome)}</td><td class="n">${money(f.importo)}</td></tr>`).join('')}</tbody></table>` : ''
  const dati = righe.length || fasi ? `<section class="prev-dati">${righe.length ? `<dl>${righe.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}${fasi}</section>` : ''
  const info = d.informativa === false ? '' : `<section class="prev-info"><h2>Informazioni per il cliente</h2>
    <p>Il presente preventivo è redatto ai sensi dell’art. 13, comma 5, della legge 31 dicembre 2012, n. 247${d.complessita ? `: l’incarico presenta un grado di complessità <b>${esc(NOMI_COMPLESSITA[d.complessita].toLowerCase())}</b>` : ''}. I compensi sono determinati sulla base dei parametri del D.M. 10 marzo 2014, n. 55 (come aggiornati dal D.M. 13 agosto 2022, n. 147) e possono variare in relazione all’effettivo svolgimento delle fasi e all’andamento del procedimento; restano dovuti, se sostenuti, gli oneri non prevedibili oggi (per esempio consulenze tecniche, ulteriori notifiche, spese di trasferta).</p>
    ${d.polizza ? `<p>Polizza di responsabilità civile professionale (art. 12 L. 247/2012): ${esc(d.polizza)}.</p>` : ''}
    ${Number(d.acconto) > 0 ? `<p>All’accettazione è richiesto un acconto di <b>${money(Number(d.acconto))}</b>, che sarà detratto dal compenso finale.</p>` : ''}
    ${o.validita ? '' : '<p>Il preventivo è valido 30 giorni dalla data del documento.</p>'}</section>`
  const chiusura = d.informativa === false ? '' : `${info}<section class="prev-firme"><div><span>${esc(o.luogoData || '')}</span><span class="firma">${esc(o.titolare || 'L’avvocato')}</span></div><div><span>Per accettazione</span><span class="firma">Il cliente</span></div></section>`
  return { dati, chiusura }
}
