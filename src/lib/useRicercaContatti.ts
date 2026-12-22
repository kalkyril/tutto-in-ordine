import { useMemo } from 'react'
import type { Anagrafica, Pratica } from '../types'
import { normalizzaRicerca, testoRicercaContatto } from './recapiti'
import { testoPraticheContatti } from './persone'

/** Con `pratiche` (1.0.8) un contatto si trova anche dal titolo, dal numero o dal numero di R.G. delle pratiche a cui è collegato. */
export function useRicercaContatti(contatti: Anagrafica[], q: string, pratiche?: Pratica[]) {
  const indice = useMemo(() => {
    const collegate = testoPraticheContatti(pratiche || [])
    return contatti.map(contatto => ({ contatto, testo: `${testoRicercaContatto(contatto)} ${collegate.get(contatto.id) || ''}` }))
  }, [contatti, pratiche])
  return useMemo(() => {
    const termini = normalizzaRicerca(q).split(/\s+/).filter(Boolean)
    return indice.filter(x => termini.every(t => x.testo.includes(t))).map(x => x.contatto)
  }, [indice, q])
}
