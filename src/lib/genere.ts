// 1.0.7: accordo al maschile o al femminile dei testi dei modelli. «Il/La sottoscritto/a», «nato/a», «Sig./Sig.ra»,
// «del/della» diventano «Il sottoscritto», «nato»… oppure «La sottoscritta», «nata»… secondo il genere della persona
// (scelto in Anagrafica o ricavato dal codice fiscale). Senza genere il testo resta com'è. Stesse regole in
// electron/genere.js per i modelli Word: le prove controllano che coincidano.

export type Genere = 'M' | 'F'

/** Coppie «maschile/femminile» scritte per intero. */
export const COPPIE: [string, string][] = [
  ['Il', 'La'], ['il', 'la'], ['Lo', 'La'], ['lo', 'la'], ['Del', 'Della'], ['del', 'della'], ['dello', 'della'], ['Al', 'Alla'], ['al', 'alla'],
  ['allo', 'alla'], ['dal', 'dalla'], ['dallo', 'dalla'], ['nel', 'nella'], ['nello', 'nella'], ['Un', 'Una'], ['un', 'una'], ['uno', 'una'],
  ['egli', 'ella'], ['Egli', 'Ella'], ['lui', 'lei'], ['Lui', 'Lei'], ['Sig.', 'Sig.ra'], ['Signor', 'Signora'], ['Signore', 'Signora'], ['signor', 'signora'],
  ['Dott.', 'Dott.ssa'], ['Dottore', 'Dottoressa'], ['dottore', 'dottoressa'], ['Prof.', 'Prof.ssa'], ['Ing.', 'Ing.'],
]
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const RE_COPPIA = new RegExp(`(?<![\\p{L}\\p{N}.])(?:${[...COPPIE].sort((a, b) => b[0].length + b[1].length - a[0].length - a[1].length).map(([m, f]) => `${esc(m)}\\/${esc(f)}`).join('|')})(?![\\p{L}\\p{N}])`, 'gu')
/** Desinenze: «sottoscritto/a», «nato/a», «interessato/a», «signore/a». Non tocca «e/o», «1/a», «via/e». */
const RE_DESINENZA = /(?<![\p{L}\p{N}])(\p{L}+?)([oe])\/a(?![\p{L}\p{N}])/gu

/** Il testo accordato al genere; senza genere resta uguale. */
export function accordaGenere(t: string, g: Genere | '' | null | undefined): string {
  if (g !== 'M' && g !== 'F') return t
  return t.replace(RE_COPPIA, (x) => { const i = x.indexOf('/'); return g === 'F' ? x.slice(i + 1) : x.slice(0, i) })
    .replace(RE_DESINENZA, (_x, radice: string, vocale: string) => radice + (g === 'F' ? 'a' : vocale))
}
/** Il testo contiene forme da accordare? */
export const daAccordare = (t: string) => { RE_COPPIA.lastIndex = 0; RE_DESINENZA.lastIndex = 0; return RE_COPPIA.test(t) || RE_DESINENZA.test(t) }
