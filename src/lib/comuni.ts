// Nomi dei comuni italiani (stesso archivio ANPR usato per il codice fiscale): servono ad Anonimizza per distinguere un
// luogo da una persona («Reggio Emilia», «Castelfranco Emilia») e per capire dove finisce il nome di una città.
import archivio from './luoghi-nascita.tsv?raw'

const normalizza = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
// nomi d'uso diversi da quelli ufficiali («Reggio nell'Emilia») e regioni con un nome di persona
const USO = ['Reggio Emilia', 'Reggio Calabria', 'Emilia Romagna', 'San Marino', 'Città del Vaticano']
let nomi: Set<string> | null = null
export function eLuogo(nome: string): boolean {
  if (!nomi) {
    nomi = new Set(USO.map(normalizza))
    for (const riga of archivio.split('\n')) { const i = riga.indexOf('\t'); if (i > 0) nomi.add(normalizza(riga.slice(0, i))) }
  }
  return nomi.has(normalizza(nome))
}
