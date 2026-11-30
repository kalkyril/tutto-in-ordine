import type { Nota, Ora, Pratica } from '../types'
import { valoreOra } from './attivita'

export interface RigaArchivio {
  numero: string
  titolo: string
  ore: number
  compenso: number
  descrizione: string
}

export function annoPratica(p: Pratica) {
  return p.data_apertura?.match(/^\d{4}(?=-)/)?.[0] ||
    p.numero?.match(/^\d{4}(?=\/)/)?.[0] ||
    p.created_at?.match(/^\d{4}(?=-)/)?.[0] || ''
}

export function righeArchivio(pratiche: Pratica[], ore: Ora[], note: Nota[]): RigaArchivio[] {
  const perPratica = new Map(pratiche.map(p => [p.id, { minuti: 0, compenso: 0, note: [] as string[] }]))
  for (const o of ore) {
    const totale = perPratica.get(o.pratica_id)
    if (!totale) continue
    totale.minuti += o.minuti
    totale.compenso += valoreOra(o)
  }
  for (const n of note) perPratica.get(n.pratica_id)?.note.push(n.testo)
  return pratiche.map(p => {
    const totale = perPratica.get(p.id)!
    return {
      numero: p.numero || '',
      titolo: p.titolo,
      ore: totale.minuti / 60,
      compenso: Math.round((totale.compenso + Number.EPSILON) * 100) / 100,
      descrizione: [p.descrizione, ...totale.note].filter(t => t?.trim()).join('\n\n'),
    }
  })
}
