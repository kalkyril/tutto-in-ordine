// Lettura dei dati anagrafici da un codice fiscale, anche in caso di omocodia.

const MESI = 'ABCDEHLMPRST'
// omocodia: in caso di codici uguali l'Agenzia sostituisce le cifre, da destra, con queste lettere
const OMOCODIA = 'LMNPQRSTUV'
const cifra = (c: string) => (/\d/.test(c) ? c : String(OMOCODIA.indexOf(c)))

/** Data di nascita (AAAA-MM-GG) e sesso dal codice fiscale, se è ben formato; altrimenti null. `oggi` serve per il secolo. */
export function datiDaCodiceFiscale(cf: string | null | undefined, oggi = new Date()): { data: string; sesso: 'M' | 'F' } | null {
  const s = String(cf || '').toUpperCase().replace(/\s/g, '')
  if (!/^[A-Z]{6}[\dLMNPQRSTUV]{2}[ABCDEHLMPRST][\dLMNPQRSTUV]{2}[A-Z][\dLMNPQRSTUV]{3}[A-Z]$/.test(s)) return null
  const aa = Number(cifra(s[6]) + cifra(s[7])), mese = MESI.indexOf(s[8]) + 1
  let giorno = Number(cifra(s[9]) + cifra(s[10]))
  const sesso = giorno > 40 ? 'F' : 'M'
  if (giorno > 40) giorno -= 40
  // il secolo non è scritto: si sceglie l'anno più recente che non sia nel futuro
  const corrente = oggi.getFullYear() % 100
  const anno = (aa <= corrente ? 2000 : 1900) + aa
  const d = new Date(anno, mese - 1, giorno)
  if (d.getMonth() !== mese - 1 || d.getDate() !== giorno || d > oggi) return null
  return { data: `${anno}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`, sesso }
}
