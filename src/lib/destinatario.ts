import type { Anagrafica, Parcella } from '../types'

export type Destinatario = Pick<Anagrafica, 'tipo' | 'denominazione' | 'indirizzo' | 'cap' | 'citta' | 'provincia' | 'codice_fiscale' | 'partita_iva' | 'pec' | 'email' | 'sdi'>

export function destinatarioLocale(p: Pick<Parcella, 'destinatario_locale'>): Destinatario | undefined {
  if (!p.destinatario_locale) return undefined
  try { return JSON.parse(p.destinatario_locale) || undefined } catch { return undefined }
}

export function destinatarioParcella(p: Parcella, rubrica: ReadonlyMap<number, Anagrafica>) {
  return p.cliente_id ? rubrica.get(p.cliente_id) : destinatarioLocale(p)
}
