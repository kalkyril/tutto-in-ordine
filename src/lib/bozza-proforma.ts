import type { Parcella } from '../types'

/** Copia i dati commerciali, lasciando numerazione, incassi e collegamenti contabili al nuovo documento. */
export function datiBozzaProforma(p: Parcella) {
  return {
    cliente_id: p.cliente_id, pratica_id: p.pratica_id,
    oggetto: p.oggetto, note: p.note,
    sg_perc: p.sg_perc, cpa_perc: p.cpa_perc, iva_perc: p.iva_perc, rit_perc: p.rit_perc, bollo: p.bollo,
    contributo_nome: p.contributo_nome, contributo_ritenuta: p.contributo_ritenuta,
  }
}
