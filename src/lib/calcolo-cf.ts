import archivio from './luoghi-nascita.tsv?raw'

// ANPR, tabelle 2 e 3. Nome, provincia, codice catastale e validità inclusiva.
// https://www.anagrafenazionale.interno.it/area-tecnica/tabelle-di-decodifica/
const normalizza = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const luoghi = new Map<string, string[][]>()
function codiceLuogo(luogo: string, data: string) {
  if (!luoghi.size) {
    for (const riga of archivio.trimEnd().split('\n')) {
      const [nome, provincia, codice, dal, al] = riga.split('\t')
      const chiave = normalizza(nome)
      if (!luoghi.has(chiave)) luoghi.set(chiave, [])
      luoghi.get(chiave)!.push([provincia, codice, dal, al])
    }
  }
  const [, nome, prov] = /^(.*?)(?:\s*\(([A-Z]{2})\))?$/i.exec(luogo.trim()) || []
  const codici = new Set((luoghi.get(normalizza(nome || '')) || [])
    .filter(([p, , dal, al]) => (!prov || p === prov.toUpperCase()) && dal <= data && data <= al)
    .map(([, codice]) => codice))
  return codici.size === 1 ? [...codici][0] : ''
}

const dispari = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23]
const mesi = 'ABCDEHLMPRST'

/** Codice ordinario secondo il D.M. 23 dicembre 1976. L'omocodia viene attribuita dall'Agenzia. */
export function calcolaCodiceFiscale(nome: string, cognome: string, data: string, luogo: string, sesso?: string | null) {
  const d = new Date(data + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== data || d > new Date() || !['M', 'F'].includes(sesso || '')) return ''
  const codice = codiceLuogo(luogo, data)
  function lettere(s: string, perNome: boolean) {
    const n = normalizza(s)
    if (!/^[A-Z]+$/.test(n)) return ''
    const cons = n.replace(/[AEIOU]/g, '')
    if (perNome && cons.length >= 4) return cons[0] + cons[2] + cons[3]
    return (cons + n.replace(/[^AEIOU]/g, '') + 'XX').slice(0, 3)
  }
  const n = lettere(nome, true), c = lettere(cognome, false)
  if (!n || !c || !codice) return ''
  const giorno = d.getUTCDate() + (sesso === 'F' ? 40 : 0)
  const base = c + n + data.slice(2, 4) + mesi[d.getUTCMonth()] + String(giorno).padStart(2, '0') + codice
  let somma = 0
  for (const [i, carattere] of [...base].entries()) {
    const valore = carattere <= '9' ? Number(carattere) : carattere.charCodeAt(0) - 65
    somma += i % 2 ? valore : dispari[valore]
  }
  return base + String.fromCharCode(65 + somma % 26)
}
