'use strict'
// 1.0.7: accordo al maschile o al femminile nei modelli Word («Il/La sottoscritto/a» → «Il sottoscritto» o «La sottoscritta»).
// Stesse regole di src/lib/genere.ts (le prove controllano che coincidano).

const COPPIE = [
  ['Il', 'La'], ['il', 'la'], ['Lo', 'La'], ['lo', 'la'], ['Del', 'Della'], ['del', 'della'], ['dello', 'della'], ['Al', 'Alla'], ['al', 'alla'],
  ['allo', 'alla'], ['dal', 'dalla'], ['dallo', 'dalla'], ['nel', 'nella'], ['nello', 'nella'], ['Un', 'Una'], ['un', 'una'], ['uno', 'una'],
  ['egli', 'ella'], ['Egli', 'Ella'], ['lui', 'lei'], ['Lui', 'Lei'], ['Sig.', 'Sig.ra'], ['Signor', 'Signora'], ['Signore', 'Signora'], ['signor', 'signora'],
  ['Dott.', 'Dott.ssa'], ['Dottore', 'Dottoressa'], ['dottore', 'dottoressa'], ['Prof.', 'Prof.ssa'], ['Ing.', 'Ing.'],
]
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const fonteCoppia = `(?<![\\p{L}\\p{N}.])(?:${[...COPPIE].sort((a, b) => b[0].length + b[1].length - a[0].length - a[1].length).map(([m, f]) => `${esc(m)}\\/${esc(f)}`).join('|')})(?![\\p{L}\\p{N}])`
const fonteDesinenza = '(?<![\\p{L}\\p{N}])(\\p{L}+?)([oe])\\/a(?![\\p{L}\\p{N}])'

function accordaGenere(t, g) {
  if (g !== 'M' && g !== 'F') return t
  return String(t).replace(new RegExp(fonteCoppia, 'gu'), (x) => { const i = x.indexOf('/'); return g === 'F' ? x.slice(i + 1) : x.slice(0, i) })
    .replace(new RegExp(fonteDesinenza, 'gu'), (_x, radice, vocale) => radice + (g === 'F' ? 'a' : vocale))
}
/** Regole per docx.elabora: sostituiscono le forme «maschile/femminile» anche se il testo è diviso in più pezzi. */
const regoleGenere = (g) => (g === 'M' || g === 'F' ? [{ id: '§genere', varianti: [{ re: new RegExp(fonteCoppia, 'gu'), nuovo: (x) => accordaGenere(x, g) }, { re: new RegExp(fonteDesinenza, 'gu'), nuovo: (x) => accordaGenere(x, g) }] }] : [])

module.exports = { accordaGenere, regoleGenere, COPPIE }
