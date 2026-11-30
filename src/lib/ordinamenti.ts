import type { Anagrafica, Pratica } from '../types'
import { leggiPersone } from './persone'

export const confrontaAlfanumerico = new Intl.Collator('it', { numeric: true, sensitivity: 'base' }).compare

export function ordinePratiche(forense: boolean, contatti: ReadonlyMap<number, Anagrafica>) {
  const chiavi = new Map<number, string>()
  const chiave = (p: Pratica) => {
    if (!forense) return p.titolo.trim()
    const esistente = chiavi.get(p.id)
    if (esistente !== undefined) return esistente
    const cliente = contatti.get(p.cliente_id ?? 0) ||
      leggiPersone(p).filter(x => x.ruolo === 'cliente').map(x => contatti.get(x.id)).find(Boolean)
    const nome = cliente?.denominazione.trim() || p.titolo.split(/\/|\s+(?:[-–—]|c\.)\s+/i)[0].trim() || p.titolo
    chiavi.set(p.id, nome)
    return nome
  }
  return (a: Pratica, b: Pratica) => confrontaAlfanumerico(chiave(a), chiave(b)) ||
    confrontaAlfanumerico(a.titolo, b.titolo) || a.id - b.id
}

export function ordineContatti(a: Anagrafica, b: Anagrafica, campo: 'nome' | 'cognome') {
  const chiave = (contatto: Anagrafica) => {
    const denominazione = contatto.denominazione.trim()
    if (contatto.tipo === 'azienda') return denominazione
    const parole = denominazione.split(/\s+/)
    return contatto[campo]?.trim() || (campo === 'nome' ? parole[0] : parole.at(-1) || denominazione)
  }
  return confrontaAlfanumerico(chiave(a), chiave(b)) ||
    confrontaAlfanumerico(a.denominazione, b.denominazione) || a.id - b.id
}
