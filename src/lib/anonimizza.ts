// Anonimizzazione reversibile dei dati personali, sul computer dell'utente.
//
// La rete di espressioni regolari e checksum (CF anche omocodico, IBAN con il formato di stampa a gruppi,
// partita IVA, carte con il Luhn e la scadenza attaccata, telefoni, targhe, URL, IP, codici degli atti) e
// la fusione dei candidati derivano da rizzo-pii di Simone Rizzo — Rizzo AI Academy (licenza MIT,
// https://github.com/Rizzo-AI-Academy/rizzo-pii). Il testo della licenza è in THIRD_PARTY_NOTICES.md.
//
// Rizzo PII affianca le regex con un modello linguistico da 0,3 miliardi di parametri. TIO non lo include
// (occuperebbe più di 1 GB) e lo sostituisce con ciò che un gestionale sa già: i nomi, i codici e i recapiti
// di clienti e controparti dell'archivio, le formule degli atti italiani («nato a… il…», «residente in…»,
// titoli come Avv. o Sig.ra), i nomi propri più diffusi e la propagazione di ogni nome trovato a tutte le
// sue occorrenze, anche col solo cognome.
import { eLuogo } from './comuni'

export type Tag =
  | 'FULLNAME' | 'ORG' | 'CF' | 'PIVA' | 'IBAN' | 'CREDITCARDNUMBER' | 'EMAIL' | 'TELEPHONENUM'
  | 'STREET' | 'ZIPCODE' | 'CITY' | 'PROVINCE' | 'DATE' | 'TIME' | 'AGE' | 'AMOUNT' | 'TARGA'
  | 'ID_DOC' | 'DOCID' | 'CATASTO' | 'URL' | 'IPADDR' | 'GENDER' | 'ACCOUNT'

export type Fonte = 'regex' | 'contesto' | 'archivio' | 'nomi' | 'manuale' | 'propagazione'

/** Etichette in italiano, nell'ordine in cui compaiono nella legenda. */
export const TAGS: { tag: Tag; nome: string; esempio: string }[] = [
  { tag: 'FULLNAME', nome: 'Nomi di persona', esempio: 'Mario Rossi' },
  { tag: 'ORG', nome: 'Società e studi', esempio: 'Edilnord S.r.l.' },
  { tag: 'CF', nome: 'Codici fiscali', esempio: 'RSSMRA85H12F205Y' },
  { tag: 'PIVA', nome: 'Partite IVA', esempio: '12345678903' },
  { tag: 'IBAN', nome: 'IBAN', esempio: 'IT60 X054 2811 1010 …' },
  { tag: 'CREDITCARDNUMBER', nome: 'Carte di pagamento', esempio: '4111 1111 1111 1111' },
  { tag: 'EMAIL', nome: 'Email e PEC', esempio: 'm.rossi@pec.it' },
  { tag: 'TELEPHONENUM', nome: 'Telefoni', esempio: '+39 333 1234567' },
  { tag: 'STREET', nome: 'Indirizzi', esempio: 'Via Garibaldi n. 10' },
  { tag: 'ZIPCODE', nome: 'CAP', esempio: '41121' },
  { tag: 'CITY', nome: 'Città di nascita e residenza', esempio: 'Modena' },
  { tag: 'PROVINCE', nome: 'Province', esempio: '(MO)' },
  { tag: 'DATE', nome: 'Date', esempio: '12/06/1985' },
  { tag: 'TIME', nome: 'Orari', esempio: 'ore 15:30' },
  { tag: 'AGE', nome: 'Età', esempio: 'di anni 45' },
  { tag: 'AMOUNT', nome: 'Importi', esempio: '€ 12.500,00' },
  { tag: 'TARGA', nome: 'Targhe', esempio: 'AB 123 CD' },
  { tag: 'ID_DOC', nome: 'Documenti d’identità', esempio: 'C.I. CA12345AB' },
  { tag: 'DOCID', nome: 'Numeri di atti e protocolli', esempio: 'R.G. 1234/2024' },
  { tag: 'CATASTO', nome: 'Dati catastali', esempio: 'foglio 12, particella 345' },
  { tag: 'URL', nome: 'Siti web', esempio: 'www.esempio.it' },
  { tag: 'IPADDR', nome: 'Indirizzi IP', esempio: '192.168.1.10' },
  { tag: 'GENDER', nome: 'Sesso', esempio: 'di sesso maschile' },
  { tag: 'ACCOUNT', nome: 'Nomi utente e password', esempio: 'password: …' },
]
export const NOME_TAG = Object.fromEntries(TAGS.map((t) => [t.tag, t.nome])) as Record<Tag, string>
/** Parola del segnaposto, in italiano: [NOME_COMPLETO_1], [DATA_1]… (solo lettere senza accenti e trattini bassi, per l'IA e il ripristino). */
export const SEGNAPOSTO: Record<Tag, string> = {
  FULLNAME: 'NOME_COMPLETO', ORG: 'SOCIETA', CF: 'CODICE_FISCALE', PIVA: 'PARTITA_IVA', IBAN: 'IBAN', CREDITCARDNUMBER: 'CARTA_PAGAMENTO',
  EMAIL: 'EMAIL', TELEPHONENUM: 'TELEFONO', STREET: 'INDIRIZZO', ZIPCODE: 'CAP', CITY: 'CITTA', PROVINCE: 'PROVINCIA', DATE: 'DATA', TIME: 'ORARIO',
  AGE: 'ETA', AMOUNT: 'IMPORTO', TARGA: 'TARGA', ID_DOC: 'DOCUMENTO_IDENTITA', DOCID: 'NUMERO_ATTO', CATASTO: 'DATI_CATASTALI', URL: 'SITO_WEB', IPADDR: 'INDIRIZZO_IP', GENDER: 'SESSO', ACCOUNT: 'CREDENZIALE',
}
const segnaposto = (tag: Tag, n: number) => `[${SEGNAPOSTO[tag]}_${n}]`

export interface Entita { tag: Tag; start: number; end: number; score: number; validata: boolean; fonte: Fonte; chiave?: string }
export interface Segmento { t: string; tag?: Tag; ph?: string; fonte?: Fonte; validata?: boolean; chiave?: string }
export interface Voce { testo: string; tag: Tag }
/** 1.0.8: un dato trovato (una persona, un codice, una data…) con tutte le forme in cui compare: è la riga dell'elenco da scegliere. */
export interface VoceTrovata { chiave: string; tag: Tag; testo: string; forme: string[]; n: number; fonte: Fonte; attiva: boolean; ph?: string }
export interface Risultato {
  segmenti: Segmento[]
  testo: string
  mappa: Record<string, string>
  conteggi: Partial<Record<Tag, number>>
  entita: number
  uniche: number
  /** tutti i dati trovati, anche quelli lasciati in chiaro, nell'ordine del testo */
  voci: VoceTrovata[]
}
export interface Opzioni {
  esclusi?: Iterable<Tag>
  /** voci note (archivio di TIO): sempre anonimizzate, in ogni forma in cui compaiono */
  archivio?: Voce[]
  /** aggiunte a mano dall'utente */
  manuali?: Voce[]
  /** valori che l'utente ha deciso di lasciare in chiaro (confronto senza maiuscole e spazi) */
  ignorati?: Iterable<string>
  /** come `ignorati`, ma per voce intera (`VoceTrovata.chiave`): la persona resta in chiaro in ogni forma in cui compare */
  chiaviIgnorate?: Iterable<string>
  /** false: anonimizzazione definitiva, senza dizionario di ripristino */
  reversibile?: boolean
}

// ------------------------------------------------------------------ checksum (da rizzo-pii)

export function ibanOk(s: string): boolean {
  const c = s.replace(/[\s.-]/g, '').toUpperCase()
  if (c.length < 15 || c.length > 34 || !/^[A-Z0-9]+$/.test(c)) return false
  const r = c.slice(4) + c.slice(0, 4)
  let resto = 0
  for (const ch of r) {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of v) resto = (resto * 10 + Number(d)) % 97
  }
  return resto === 1
}

export function pivaOk(p: string): boolean {
  const d = p.replace(/\D/g, '')
  if (d.length !== 11) return false
  let t = 0
  for (let i = 0; i < 10; i++) {
    const c = Number(d[i])
    if (i % 2 === 0) t += c
    else { const x = c * 2; t += x > 9 ? x - 9 : x }
  }
  return (10 - (t % 10)) % 10 === Number(d[10])
}

const CF_DISPARI: Record<string, number> = {
  0: 1, 1: 0, 2: 5, 3: 7, 4: 9, 5: 13, 6: 15, 7: 17, 8: 19, 9: 21, A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17,
  I: 19, J: 21, K: 2, L: 4, M: 18, N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12, T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
}
export function cfOk(s: string): boolean {
  const c = s.trim().toUpperCase()
  if (!/^[A-Z0-9]{16}$/.test(c)) return false
  let t = 0
  for (let i = 0; i < 15; i++) {
    const ch = c[i]
    t += i % 2 === 0 ? CF_DISPARI[ch] : /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 65
  }
  return String.fromCharCode(65 + (t % 26)) === c[15]
}

export function luhnOk(s: string): boolean {
  const d = s.replace(/\D/g, '')
  if (d.length < 13 || d.length > 19) return false
  let tot = 0, alt = false
  for (let i = d.length - 1; i >= 0; i--) {
    let n = Number(d[i])
    if (alt) { n *= 2; if (n > 9) n -= 9 }
    tot += n; alt = !alt
  }
  return tot % 10 === 0
}

// ------------------------------------------------------------------ rete regex (da rizzo-pii)

type Validatore = ((s: string) => boolean) | null
/** Telefono scritto con barre, trattini o gruppi: da 8 a 11 cifre dopo il prefisso internazionale, e non una data. */
function telefonoOk(s: string): boolean {
  if (/^\d{1,2}[-./]\d{1,2}[-./]\d{2,4}$/.test(s.trim())) return false
  const cifre = s.replace(/^\s*(?:\+|00)39/, '').replace(/\D/g, '')
  return cifre.length >= 8 && cifre.length <= 11
}
/** «AB 123 CD» sì, «di 100 mq» e «da 120 kg» no: con gli spazi servono le maiuscole, e le targhe non usano I, O, Q, U. */
function targaOk(s: string): boolean {
  const l = s.replace(/[^A-Za-z]/g, '')
  if (/[ioqu]/i.test(l) || (/[\s-]/.test(s) && l !== l.toUpperCase())) return false
  return !(/^(?:DA|HA|LE|ED|AD)/i.test(l) && /(?:KG|KM|CM|MM|ML|GB|MB|HA)$/i.test(l))
}
// [tag, regex, validatore, strict]: strict scarta il candidato se il checksum fallisce
const RILEVATORI: [Tag, RegExp, Validatore, boolean][] = [
  ['EMAIL', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, null, true],
  // chiocciola scritta per esteso per sfuggire ai filtri: «mario.rossi[at]gmail.com»
  ['EMAIL', /[A-Za-z0-9._%+-]+\s?(?:\[at\]|\(at\)|\[chiocciola\]|\(chiocciola\))\s?[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi, null, true],
  ['CF', /\b[A-Za-z]{6}\d{2}[A-Za-z]\d{2}[A-Za-z]\d{3}[A-Za-z]\b/g, cfOk, false],
  // omocodia: le cifre diventano lettere (0→L … 9→V); la forma da sola è generica, quindi checksum obbligatorio
  ['CF', /\b[A-Za-z]{6}[\dLMNPQRSTUVlmnpqrstuv]{2}[A-Za-z][\dLMNPQRSTUVlmnpqrstuv]{2}[A-Za-z][\dLMNPQRSTUVlmnpqrstuv]{3}[A-Za-z]\b/g, cfOk, true],
  ['IBAN', /\b[A-Za-z]{2}\d{2}[A-Za-z0-9]{11,30}\b/g, ibanOk, true],
  ['CREDITCARDNUMBER', /(?<!\d)\d(?:[ .-]?\d){12,18}(?!\d)/g, luhnOk, true],
  ['PIVA', /(?<!\d)\d{11}(?!\d)/g, pivaOk, true],
  ['TELEPHONENUM', /(?<![\w.])(?:\+39[\s.-]?)?(?:3\d{2}[\s.-]?\d{3}[\s.-]?\d{3,4}|0\d{1,3}[\s.-]?\d{5,8})(?!\w)/g, null, true],
  // telefoni con barra, trattini o a gruppi («02/12345678», «333-12 34 567», «0039 347 1234567») e numeri verdi
  ['TELEPHONENUM', /(?<![\w.,/-])(?:(?:\+|00)39[\s.-]?)?(?:3\d{2}|0\d{1,3})[\s./-]?\d{2,4}(?:[\s.-]?\d{2,4}){1,3}(?![\w/]|[.,-]\d)/g, telefonoOk, true],
  ['TELEPHONENUM', /(?<![\w.])(?:800|803)[\s.-]?\d{2,3}[\s.-]?\d{3,4}(?!\w)/g, null, true],
  // coordinate bancarie diverse dall'IBAN: conto corrente, ABI, CAB, CIN, BIC/SWIFT
  ['IBAN', /\b(?:c\/c|conto\s+corrente)(?:\s+(?:bancario|postale))?\s*(?:n\.?|nr\.?|num\.?|numero)?\s*°?\s*:?\s*\d{5,12}\b/gi, null, true],
  ['IBAN', /\b(?:ABI|CAB)\s*:?\s*\d{5}\b|\bCIN\s*:?\s*[A-Z]\b/g, null, true],
  ['IBAN', /\b(?:BIC|SWIFT)(?:\s*\/\s*(?:BIC|SWIFT))?\s*:?\s*[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?\b/g, null, true],
  // codice fiscale numerico di enti e società e partita IVA dichiarati dalla sigla: valgono anche se il codice di controllo non torna (refuso)
  ['CF', /(?<=(?<![\p{L}])(?:c\.\s?f\.|cod(?:ice|\.)\s+fisc(?:ale|\.)?)\s*:?\s*)\d{11}(?!\d)/giu, null, true],
  ['PIVA', /(?<=(?<![\p{L}])(?:p\.?\s?iva|partita\s+iva)\s*:?\s*)(?:IT\s?)?\d{11}(?!\d)/giu, null, true],
  ['AMOUNT', /\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?\s?(?:€|EUR\b|euro\b)|(?<![\d.,])\d{1,7}(?:,\d{1,2})?\s?(?:€|EUR\b|euro\b)|(?:€|EUR\b|euro\b)\s?\d{4,9}(?:,\d{1,2})?(?![\d.])|(?<![\p{L}])(?:lire|£|\$|USD\b|CHF\b)\s?\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})?/giu, null, true],
  // somma scritta senza valuta dopo la parola che la annuncia: «importo di 2.340,50»
  ['AMOUNT', /(?<![\p{L}])(?:importo|somma|prezzo|corrispettivo|canone|compenso|saldo|acconto|totale|caparra|risarcimento)(?:\s+[\p{L}]+){0,3}?\s+(?:di|pari\s+a[d]?|:)\s*\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)/giu, null, true],
  ['AMOUNT', /(?:€|EUR\b|euro\b)\s?\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})?|\d{1,3}(?:\.\d{3})*,\d{2}\s?(?:€|EUR\b|euro\b)/gi, null, true],
  ['TARGA', /\b[A-Za-z]{2}[\s-]?\d{3}[\s-]?[A-Za-z]{2}\b/g, targaOk, true],
  // targhe di vecchio tipo e di moto, riconoscibili dalla parola che le introduce; numero di telaio (17 caratteri)
  ['TARGA', /(?<![\p{L}])(?:targa(?:t[oaie])?|tg\.)\s*:?\s*[A-Z]{2}[\s-]?[A-Z0-9]?\d{4,6}\b|(?<![\p{L}])(?:motociclo|ciclomotore|motoveicolo|scooter)(?:\s+targat[oa])?\s+[A-Z]{2}[\s-]?\d{5}\b/giu, null, true],
  ['TARGA', /(?<![\p{L}])(?:telaio|VIN)\s*(?:n\.?\s*)?:?\s*[A-HJ-NPR-Z0-9]{17}\b/giu, null, true],
  ['URL', /(?:https?|ftp):\/\/[^\s<>"']+|www\.[A-Za-z0-9\-._~%]+\.[A-Za-z]{2,}(?:\/[^\s<>"']*)?|\b(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+(?:it|com|net|org|eu|info|io|dev|app|gov|edu|cloud|online|site|blog)\b(?:\/[^\s<>"']*)?/gi, null, true],
  ['IPADDR', /\b(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}(?:\/(?:3[0-2]|[12]?\d))?(?:\s*-\s*(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})?\b/g, null, true],
  // la sigla rende riconoscibile il numero dell'atto: senza, «1234/2024» potrebbe essere una frazione o un articolo
  ['DOCID', /\b(?:R\.?\s?G\.?\s*N\.?\s?R\.?|R\.?\s?G\.?(?=[\s\d])|RG|Prot\.?|protocollo|Rep\.?|repertorio|Racc\.?|raccolta|sentenza|decreto(?:\s+ingiuntivo)?|ordinanza|fattura|polizza|CIG|CUP|matricola)(?:\s*(?:n\.?|num\.?|nro\.?|numero)\s*°?)?\s*:?\s*\d{1,8}(?:[/-]\d{2,4})?\b/gi, null, true],
  // altri numeri che individuano una persona o un rapporto: sinistro, polizza, contratto, REA, matricola, codice cliente o SDI
  ['DOCID', /(?<![\p{L}])(?:sinistro|polizza|contratto|pratica|R\.?E\.?A\.?|matricola(?:\s+(?:INPS|INAIL))?|posizione\s+(?:INPS|INAIL)|tessera(?!\s+sanitaria)|codice\s+(?:cliente|utente|SDI|destinatario|univoco)|SDI)(?:\s*(?:n\.?|nr\.?|num\.?|numero)\s*°?)?\s*:?\s*(?:[A-Z]{2}[-\s]?\d{3,9}|\d{2,14}(?:[/-]\d{2,8})?|(?=[A-Z0-9]*\d)[A-Z0-9]{7})\b/gu, null, true],
  // «iscritta al n. 2231/2024 R.G.»: la sigla dopo il numero
  ['DOCID', /\b(?:n\.?|nr\.?|num\.?|numero)\s*°?\s*\d{1,8}[/-]\d{2,4}(?=\s*(?:R\.?\s?G\.?|RG|r\.g\.)(?![A-Za-z]))/gi, null, true],
  ['DATE', /(?<!\d)(?:0?[1-9]|[12]\d|3[01])[/.-](?:0?[1-9]|1[0-2])[/.-](?:19|20)\d{2}(?:\s+\d{1,2}[:.]\d{2})?(?!\d)/g, null, true],
  // anno a due cifre («12.06.85») e data in formato ISO («2024-03-15»)
  ['DATE', /(?<![\d/.-]|\bartt?\.\s?|\bn\.\s?|§\s?|\bcomma\s)(?:0?[1-9]|[12]\d|3[01])([/.-])(?:0?[1-9]|1[0-2])\1\d{2}(?![\d/.-])/g, null, true],
  ['DATE', /(?<![\d-])(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?![\d-])/g, null, true],
  // sesso dichiarato e credenziali di accesso
  ['GENDER', /(?<![\p{L}])(?:di\s+)?(?:sesso|genere)\s*:?\s*(?:maschile|femminile|maschio|femmina|M|F)(?![\p{L}])/giu, null, true],
  // solo il valore viene nascosto: l'etichetta («password:», «nome utente:») resta leggibile
  ['ACCOUNT', /(?<=(?<![\p{L}])(?:password|passwd|pwd|passcode|PIN|PUK)\s*(?::|=|è)\s*)\S{3,60}(?<![.,;])|(?<=(?<![\p{L}])(?:password|passwd|pwd)\s+)(?=\S*[\d!@#$%^&*_+-])\S{4,60}(?<![.,;])/giu, null, true],
  ['ACCOUNT', /(?<=(?<![\p{L}])(?:nome\s+utente|username|user\s?id|login|skype|SPID|telegram|instagram|facebook)\s*(?::|=)\s*|(?<![\p{L}])(?:username|user\s?id|skype|SPID)\s+|(?<![\p{L}])(?:utente|account|user)\s*(?::|=)\s*)@?(?=[A-Za-z0-9._-]*[A-Za-z])[A-Za-z0-9._-]{3,40}(?<![.,;])/giu, null, true],
  ['ACCOUNT', /(?<![\w@./])@(?=[A-Za-z0-9_.]*[A-Za-z])[A-Za-z0-9_](?:[A-Za-z0-9_.]{1,28}[A-Za-z0-9_])\b/g, null, true],
  // coordinate geografiche dell'Italia (latitudine 35-47, longitudine 6-18): individuano un indirizzo
  ['STREET', /(?<![\d.])(?:3[5-9]|4[0-7])\.\d{4,7}\s*°?\s*N?\s*[,;]\s*(?:[6-9]|1[0-8])\.\d{4,7}(?:\s*°?\s*E)?(?!\d)/g, null, true],
]
// forma senza checksum: in fusione non prevale su un candidato più specifico
const REGEX_DEBOLI = new Set<Tag>(['DATE'])
const URL_CODA = '.,;:!?)]}»"\''

// ISO 13616: lunghezza dell'IBAN per paese, serve a capire dove finisce quando è stampato a gruppi
const IBAN_LEN: Record<string, number> = Object.fromEntries(('AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BI27 BR29 BY28 CH21 CR22 CY28 CZ24 '
  + 'DE22 DJ27 DK18 DO28 EE20 EG29 ES24 FI18 FK18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HN28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 '
  + 'JO30 KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 LY25 MC27 MD24 ME22 MK19 MN20 MR27 MT31 MU30 NI28 NL18 NO15 OM23 PK24 PL28 PS29 '
  + 'PT25 QA29 RO24 RS22 RU33 SA24 SC31 SD18 SE24 SI19 SK24 SM27 SO23 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20 YE30')
  .split(' ').map((c) => [c.slice(0, 2), Number(c.slice(2))]))
const alnumAscii = (c: string | undefined) => !!c && /^[A-Za-z0-9]$/.test(c)

/** IBAN scritto a gruppi («IT60 X054 2811 …»): si consumano esattamente i caratteri previsti per il paese. */
function rilevaIbanStampato(testo: string): Entita[] {
  const out: Entita[] = []
  for (const m of testo.matchAll(/(?<![A-Za-z0-9])[A-Za-z]{2}\d{2}/g)) {
    const n = IBAN_LEN[m[0].slice(0, 2).toUpperCase()]
    let i = m.index!
    if (!n) continue
    const start = i
    let chars = 0, sep = 0, run = 0, aCapo = 0, gruppi = false
    while (i < testo.length && chars < n) {
      const c = testo[i]
      if (alnumAscii(c)) { chars++; run++; sep = 0 }
      else if (sep < 3 && run <= 5 && (c === '.' || c === '-' || /\s/.test(c))) {
        sep++; run = 0; gruppi = true
        if (/\s/.test(c) && c !== ' ' && c !== '\t' && c !== ' ' && ++aCapo > 1) break
      } else break
      i++
    }
    if (chars < n || alnumAscii(testo[i])) continue
    if (gruppi) {
      const g = testo.slice(start, i).split(/[\s.-]+/).filter(Boolean)
      if (new Set(g.slice(0, -1).map((x) => x.length)).size > 1 || g[g.length - 1].length > g[0].length) continue
    }
    if (ibanOk(testo.slice(start, i))) out.push({ tag: 'IBAN', start, end: i, score: 1, validata: true, fonte: 'regex' })
  }
  return out
}

/** La scadenza attaccata alla carta («4111 1111 1111 1111 12/26») farebbe fallire il Luhn: si riprova senza. */
function cartaSenzaScadenza(testo: string, start: number, end: number): [number, boolean] {
  const s = testo.slice(start, end)
  const cifre = [...s].flatMap((c, i) => (/\d/.test(c) ? [i] : []))
  for (const n of [19, 18, 17, 16, 15, 14, 13]) {
    const coda = cifre.length - n
    if (coda <= 0 || coda > 4) continue
    const taglio = cifre[n - 1] + 1
    const resto = s.slice(taglio).replace(/\D/g, '')
    if (' .-'.includes(s[taglio]) && resto.length >= 2 && Number(resto.slice(0, 2)) >= 1 && Number(resto.slice(0, 2)) <= 12 && luhnOk(s.slice(0, taglio))) return [start + taglio, true]
  }
  return [end, false]
}

export function rilevaRegex(testo: string): Entita[] {
  const out = rilevaIbanStampato(testo)
  for (const [tag, re, valida, strict] of RILEVATORI) {
    re.lastIndex = 0
    for (const m of testo.matchAll(re)) {
      let start = m.index!, end = start + m[0].length
      if (tag === 'URL') { while (end > start && URL_CODA.includes(testo[end - 1])) end--; if (end <= start) continue }
      let ok = valida ? valida(m[0]) : false
      if (!ok && tag === 'CREDITCARDNUMBER') [end, ok] = cartaSenzaScadenza(testo, start, end)
      if (valida && strict && !ok) continue
      out.push({ tag, start, end, score: ok ? 1 : 0.9, validata: ok, fonte: 'regex' })
    }
  }
  return out
}

// ------------------------------------------------------------------ contesto degli atti italiani (TIO)

const MAIUSC = 'A-ZÀ-ÖØ-Ý'
const MINUSC = 'a-zß-öø-ÿ'
// una parola di nome: «Rossi», «D'Amico», «ROSSI», «De» dentro un cognome composto
const PAROLA = `(?:[${MAIUSC}][${MINUSC}]+(?:['’][${MAIUSC}][${MINUSC}]+)?|[${MAIUSC}]['’][${MAIUSC}][${MINUSC}]+|[${MAIUSC}]{2,}(?:['’][${MAIUSC}]+)?|[${MAIUSC}]['’][${MAIUSC}]{2,})`
const PARTICELLA = `(?:De|Di|Del|Della|Dei|Da|Dal|Dalla|La|Lo|Li|Van|Von|D['’])`
// le parole di un nome restano sulla stessa riga: «ROSSI MARIO» a capo «Nome …» non è un nome solo
const SP = '[^\\S\\n]'
const NOME = `${PAROLA}(?:${SP}+(?:${PARTICELLA}${SP}*)?${PAROLA}){0,3}`
// parole con l'iniziale maiuscola che non sono nomi: aprono frasi e titoli degli atti
const NON_NOMI = new Set(('Il La Lo Le Gli I Un Una Uno Con Per Del Della Dei Delle Nel Nella Sul Sulla Al Alla Ai Alle Dal Dalla Da In Di Che Se Ma E Ed O '
  + 'Tribunale Corte Giudice Procura Repubblica Ufficio Ministero Comune Regione Provincia Stato Cassazione Appello Tar Consiglio Agenzia Entrate '
  + 'Oggetto Spett Spettabile Egregio Gentile Gent Caro Cara Premesso Considerato Ritenuto Visto Vista Visti PQM Firma Data Luogo Pagina Allegato Allegati '
  + 'Ricorso Atto Citazione Comparsa Memoria Sentenza Decreto Ordinanza Verbale Udienza Contratto Procura Mandato Diffida Lettera Preventivo Fattura '
  + 'Euro Iva IVA Cap CAP Via Viale Piazza Corso Largo Tel Fax Email Mail PEC Cod Codice Fiscale Partita Nato Nata Residente Domiciliato Domiciliata '
  + 'Lunedì Martedì Mercoledì Giovedì Venerdì Sabato Domenica Gennaio Febbraio Marzo Aprile Maggio Giugno Luglio Agosto Settembre Ottobre Novembre Dicembre '
  + 'Avv Avvocato Dott Dottor Dottoressa Sig Signor Signora Sigra Ing Arch Geom Rag Prof Notaio Studio Legale Società Srl Spa Snc Sas Ditta '
  + 'Foro Ordine Collegio Camera Sezione Cancelleria Ricorrente Resistente Attore Attrice Convenuto Convenuta Parte Parti Cliente Controparte Sottoscritto Sottoscritta Imputato Imputata Teste Testimone '
  + 'Nome Cognome Nominativo Generalità Indirizzo Residenza Domicilio Telefono Cellulare Professione Qualifica Sesso Cittadinanza Nazionalità Firmatario Delegante Delegato '
  + 'Presidente Relatore Istruttore Tutelare Monocratico Collegiale Onorario Escusso Unico Unica Generale Generali Speciale Ordinario Ordinaria Straordinaria Straordinario Tecnico Tecnica Legali Giudiziario Giudiziale Stragiudiziale '
  + 'Domanda Istanza Eccezione Riconvenzionale Istruttoria Istruttorio Fase Conclusioni Motivi Motivo Fatto Diritto Merito Rito Grado Procedimento Processo Esecuzione Esecutivo Pignoramento Precetto Appellante Appellato Appellata Opponente Opposto Opposta Reclamante Creditore Debitore Locatore Locatrice Conduttore Conduttrice Venditore Venditrice Acquirente Committente Appaltatore Amministratore Amministratrice Assemblea Condominiale Condomino Condomini Rappresentante Legge Decreto Regolamento Codici Deontologico Forense '
  + 'Dichiarazione Certificato Visura Camerale Modello Stato Famiglia Documento Documenti Relazione Perizia Consulenza Consulente Assicurazione Assicurazioni Polizza Danno Danni Risarcimento Richiesta Risposta Accertare Dichiarare Condannare Rigettare Accogliere Responsabilità Inadempimento Risoluzione Rescissione Registro Imprese Catasto Livello Permessi Retribuiti Lavoro Collettivo Nazionale Regionale Provinciale Comunale Europea Europeo Unione Parlamento Governo Direttore Direzione Dirigente Responsabile Segretario Segreteria Protocollo '
  + 'Buon Buona Buone Buongiorno Buonasera Distinti Cordiali Saluti Fede Egr Preg Pregiatissimo Pregiatissima Stimato Stimata Ringrazio Confermo Allego Invio Ricevuta Bonifico Bancario Bancaria Corrente Conto Rata Rate Mutuo Numero Verde Numeri Posta Certificata Suo Sua Suoi Sue Vostro Vostra Nostro Nostra Questo Questa Quello Quella Prima Seconda Terza Terzo Quarto Quinto Ultimo Ultima Nuovo Nuova Nuovi Tutti Tutte Ogni Altro Altra Come Dove Quando Quindi Inoltre Pertanto Infine Anche Non Si Ci Vi Mi Su Tra Fra Sono Era Ha Hanno '
  + 'Google Microsoft Apple Facebook Instagram Whatsapp WhatsApp Skype Zoom Word Excel Teams Drive '
  + 'Totale Importo Compenso Spese Onorari Netto Saldo Acconto Nota Note Articolo Art Legge Codice Civile Penale Dlgs DPR Gazzetta Ufficiale Italia Italiana').split(' '))
/** Parole comuni che seguono un nome proprio che è anche una parola comune: «Primo Piano», «Rosa Bianca», «Stella Polare». */
const NOMI_AMBIGUI = new Set('Primo Secondo Santo Natale Romano Rosa Viola Stella Alba Celeste Gloria Grazia Vera Regina Palma Candida Felice Fedele Gemma Aurora Vittoria Marina Franca Norma Bianca Flora Iris Domenica'.split(' '))
const DOPO_AMBIGUI = new Set(('Piano Comma Capoverso Punto Lotto Semestre Trimestre Soccorso Periodo Anno Turno Tempo Classe Quadro Capitolo Paragrafo Bianca Rossa Polare Alpina Cristiano Cristiana Impero Regia '
  + 'Canina Antico Marea Chiaro Scuro Militare Giudiziaria Giuridica Privata Pubblica Costituzionale Transitoria').split(' '))
const parolaNome = (w: string) => !NON_NOMI.has(w.replace(/['’.]/g, '')) && !NON_NOMI.has(w.charAt(0) + w.slice(1).toLowerCase())

// i nomi propri più diffusi in Italia (ISTAT): un nome seguito da una parola maiuscola è quasi sempre una persona
const NOMI_PROPRI = new Set(('Mario Giuseppe Giovanni Antonio Luigi Francesco Angelo Vincenzo Pietro Salvatore Carlo Franco Domenico Bruno Paolo Michele Giorgio Aldo '
  + 'Sergio Luciano Roberto Stefano Andrea Marco Alessandro Matteo Lorenzo Leonardo Gabriele Riccardo Davide Federico Simone Luca Giacomo Tommaso '
  + 'Edoardo Filippo Emanuele Daniele Fabio Massimo Maurizio Claudio Enrico Alberto Gianluca Gianni Giancarlo Gianfranco Massimiliano Alessio Nicola '
  + 'Cristian Christian Diego Emilio Enzo Ettore Fabrizio Flavio Gino Guido Ivan Jacopo Manuel Marcello Mattia Mauro Mirko Nicolò Niccolò Omar Raffaele '
  + 'Renato Renzo Rocco Samuele Sandro Silvio Umberto Valerio Vittorio Walter Alfredo Arturo Cesare Dario Elia Ernesto Fausto Gabriel Gregorio Ignazio '
  + 'Lino Lucio Marino Nello Orazio Osvaldo Pasquale Piero Pierluigi Pierpaolo Rino Romano Rosario Ruggero Severino Tiziano Ugo Valentino Vito Gaetano Carmine Ciro Gennaro Biagio Calogero Corrado Cosimo Saverio '
  + 'Maria Anna Giuseppina Rosa Angela Giovanna Teresa Lucia Carmela Caterina Francesca Antonietta Carla Elena Concetta Rita Margherita Franca Paola '
  + 'Sofia Giulia Aurora Alice Ginevra Emma Giorgia Greta Beatrice Anna Chiara Martina Sara Elisa Federica Silvia Valentina Alessandra Laura Barbara '
  + 'Cristina Daniela Elisabetta Emanuela Erica Erika Fabiana Gabriella Giada Ilaria Irene Lisa Lorena Luisa Manuela Marta Michela Monica Nadia Noemi '
  + 'Patrizia Raffaella Roberta Sabrina Serena Simona Stefania Tiziana Veronica Vittoria Viola Arianna Camilla Bianca Matilde Ludovica Rebecca Nicole '
  + 'Adele Agnese Alba Alessia Amalia Angelica Annalisa Antonella Assunta Benedetta Bruna Carolina Cecilia Claudia Clara Debora Denise Diana Donatella '
  + 'Eleonora Enrica Ester Eva Fiorella Flavia Gemma Gianna Gloria Grazia Ines Ivana Jessica Letizia Liliana Linda Lucrezia Maddalena Marina Marisa '
  + 'Ezio Ottavio Ottavia Adriano Adriana Alberto Alfonso Amedeo Amerigo Annibale Antonino Aurelio Bartolomeo Benedetto Bernardo Camillo Carmelo Celestino Ciro Clemente Costantino Damiano Danilo Dino Domenica Donato Duilio Egidio Elio Eligio Elvio Emiliano Ennio Eraldo Ermanno Eugenio Ezequiele Fedele Felice Ferdinando Ferruccio Filiberto Fiorenzo Franco Fulvio Gerardo Germano Giacinto Gianmarco Gianpaolo Giampiero Gigi Gilberto Giordano Giosuè Girolamo Giuliano Giulio Graziano Guglielmo Igor Italo Leandro Lelio Leone Leopoldo Livio Loris Luciano Ludovico Manfredi Marcello Mariano Martino Mattia Mirco Moreno Natale Nazzareno Nevio Nino Olindo Oreste Orlando Ottaviano Palmiro Patrizio Pio Primo Quirino Raimondo Remo Riccardo Rinaldo Roberto Rodolfo Rolando Romeo Romolo Rubens Sabatino Santo Sebastiano Secondo Settimio Silvano Siro Stelio Taddeo Teodoro Tito Tullio Ubaldo Uberto Ulisse Valter Vasco Venanzio Vinicio Virgilio Zeno Ada Agata Agostina Albina Alda Alessia Alma Amelia Angiola Annamaria Annunziata Antonia Arabella Aurelia Bettina Brigida Camelia Candida Carlotta Carmen Catia Celeste Clelia Clotilde Concetta Cinzia Costanza Dalila Delia Desirée Dina Dora Edda Elda Elisa Elvira Emilia Enza Ermelinda Ersilia Eugenia Fabiola Fernanda Filomena Fiorenza Flora Fortunata Fulvia Gabriela Gaia Gelsomina Giacomina Gilda Gina Giuliana Giulietta Graziella Iolanda Isabella Ida Immacolata Ines Iris Isa Lea Leila Lia Licia Lidia Lina Livia Loredana Lucia Luciana Lucilla Luigia Maila Mara Marcella Mariangela Marianna Mariagrazia Mariarosa Marilena Marina Matilde Melissa Milena Mina Mirta Nadia Natalia Natalina Nerina Nives Norma Olga Olimpia Ombretta Orietta Ottavia Palma Pia Pierina Priscilla Regina Rina Romina Rosalba Rosaria Rosella Rosetta Rosina Sabina Samanta Samantha Santina Selene Sibilla Silvana Simonetta Sveva Teodora Tina Tiziana Ursula Valeria Vanda Vania Velia Vincenza Viviana Zaira Zita '
  + 'Mirella Miriam Nicoletta Ornella Pamela Piera Rachele Renata Rossana Rossella Sandra Sonia Stella Susanna Tania Vanessa Vera Virginia Wanda Ilenia Lara Paolo '
  // nomi stranieri frequenti tra chi vive in Italia
  + 'Battista Giambattista Ahmed Ahmad Mohamed Mohammed Muhammad Mahmoud Mustafa Ali Hassan Hussein Ibrahim Karim Khalid Omar Youssef Yusuf Abdel Abdul Said Rachid Samir Tarek Hamid Amine Bilal Fatima Aisha Khadija Amina Layla Leyla Nadia Zineb Samira Naima Malika Yasmine Meriem '
  + 'Ion Ioan Vasile Gheorghe Florin Mihai Marius Adrian Bogdan Catalin Constantin Cosmin Dragos Dumitru Nicolae Radu Razvan Sorin Stefan Viorel Ionela Mihaela Mirela Simona Andreea Alina Elisabeta Florentina Georgeta Ioana Liliana Loredana Raluca Roxana '
  + 'Arben Artan Besnik Dritan Ermal Gentian Ilir Klodian Agron Blerina Elona Entela Mimoza Olena Oksana Oleksandr Volodymyr Iryna Natalia Svetlana Tetiana Ludmila Halyna Ivanna Sergiu Dmitri Igor Vladimir Olga Tatiana Ekaterina Aleksandra Agnieszka Katarzyna Malgorzata Krzysztof Piotr Tomasz Pawel '
  + 'Carlos Juan Jose José Luis Miguel Jorge Javier Pedro Pablo Diego Fernando Rafael Joao João Paulo Thiago Ana Carmen Isabel Juana Luz Rosario Singh Kaur Gurpreet Harpreet Rajesh Sanjay Priya Chen Wang Zhang Mamadou Moussa Ousmane Abdou Cheikh Fatou Aminata Blessing Emmanuel Samuel Joseph John James Michael David Peter Thomas Robert Richard William Charles George Kevin Brian Jennifer Elizabeth Sarah Emily Anne Marie Pierre Jean Jacques Michel François Hans Klaus Jürgen Wolfgang Heinz').split(' '))
const inMaiuscolo = (w: string) => w.charAt(0) + w.slice(1).toLowerCase()
const eNomeProprio = (w: string) => NOMI_PROPRI.has(inMaiuscolo(w))

// titoli e ruoli che precedono un nome di persona
const TITOLO = String.raw`(?:sig(?:\.|nor|nora|\.ra|\.na)?|sigg\.|dott(?:\.|or|ore|oressa|\.ssa)?|dr\.?|avv(?:\.|\.to|ocato|ocatessa|ocata)?|ing(?:\.|egnere)?|arch(?:\.|itetto)?|geom(?:\.|etra)?|rag(?:\.|ioniere)?|prof(?:\.|essore|essoressa|\.ssa)?|p\.\s?i\.|per\.\s?ind\.|notaio|on\.|giudice|g\.i\.|g\.o\.p\.|consigliere|ctu|c\.t\.u\.|teste|testimone|perito|il\s+sottoscritto|la\s+sottoscritta|io\s+sottoscritt[oa]|sottoscritt[oa])`
// il titolo si riconosce senza badare alle maiuscole, il nome che segue no: «dott. Rossi», non «dott. vista»
// «sig.ra G. Verdi»: una o due iniziali puntate prima del cognome fanno parte del nome
// In due passi: prima il titolo senza badare alle maiuscole, poi il nome con le maiuscole giuste. Un solo schema con
// «(?i:…)» salta «Sig.ra» (S maiuscola) nei testi che contengono caratteri fuori da Latin-1, come l'apostrofo tipografico.
const RE_TITOLO_SOLO = new RegExp(String.raw`(?<![\p{L}])(?:${TITOLO})${SP}+`, 'giu')
const RE_NOME_DOPO = new RegExp(String.raw`(?:[${MAIUSC}]\.${SP}?){0,2}${NOME}`, 'yu')
const RE_INIZIALI_DOPO = new RegExp(String.raw`[${MAIUSC}]\.${SP}?[${MAIUSC}]\.`, 'yu')
// persona indicata con le sole iniziali: «il minore L.B.», «la sig.ra A. R.»
const RE_INIZIALI_PRIMA = new RegExp(String.raw`(?<![\p{L}])(?:minore|minori|figli[oa]|bambin[oa]|ragazz[oa]|paziente|sig\.(?:ra|na)?|signor[a]?|imputat[oa]|indagat[oa]|persona\s+offesa)${SP}+`, 'giu')
// «Rossi, Mario»: cognome, virgola, nome proprio
const RE_COGNOME_NOME = new RegExp(String.raw`(?<![\p{L}])(${PAROLA}),${SP}(${PAROLA})(?![\p{L}])`, 'gu')
// «Mario Rossi, nato a», «ROSSI MARIO (C.F. …», «Rossi Mario, residente in»
const RE_PRIMA_DI = new RegExp(String.raw`(${NOME})(?=\s*,?\s*(?:\(?\s*(?:c\.?\s?f\.?|cod(?:ice|\.)\s+fisc(?:ale|\.)?)|nat[oa](?:\/[ao])?\s+(?:a|il|in)\b|resident[ei]\b|domiciliat[oa]\b|c\.f\.))`, 'gu')
const RE_LUOGO = new RegExp(String.raw`\b(?:[nN]at[oa](?:\/[ao])?|NAT[OA]|[rR]esident[ei]|RESIDENTE|[dD]omiciliat[oa]|DOMICILIAT[OA]|[eE]lettivamente\s+domiciliat[oa]|[aA]bita(?:no|nte|nti)?|[vV]iv(?:e|ono)|[cC]on\s+sede(?:\s+legale)?|[sS]it[oa]|[uU]bicat[oa])\s+(?:a|in|ad|A|IN|AD)\s+((?:[${MAIUSC}][${MINUSC}'’]+|[${MAIUSC}]{2,})(?:(?:${SP}|-)(?:sul|sulla|di|del|della|in|al|San|Santa|S\.|[${MAIUSC}][${MINUSC}'’]+|[${MAIUSC}]{2,})){0,3})(?:\s*\(([A-Z]{2})\))?`, 'gu')
const RE_CAP_CITTA = new RegExp(String.raw`(?<!\d)(\d{5})\s*[-–]?\s*((?:[${MAIUSC}][${MINUSC}'’]+|[${MAIUSC}]{2,})(?:(?:${SP}|-)(?:sul|sulla|di|del|della|San|Santa|[${MAIUSC}][${MINUSC}'’]+|[${MAIUSC}]{2,})){0,3})(?:\s*\(([A-Z]{2})\))?`, 'gu')
// tipo di strada, nome (fino a 6 parole) e civico: si preferisce la lettura che arriva fino al numero («via Emilia Est 220»,
// non solo «via Emilia»); senza numero, il nome più breve
const VIA_NOME = String.raw`(?:dei|degli|delle|del|della|dello|di|de|da|al|alla|alle|ai|in|sul|sulla|San|Santa|Sant['’]|S\.|[${MAIUSC}0-9][\p{L}0-9'’.]*)`, VIA_ULTIMA = String.raw`(?:[${MAIUSC}0-9][\p{L}0-9'’.]*)`, VIA_CIVICO = String.raw`\s*,?\s*(?:n\.?\s*°?|nr\.?|num\.?|civ\.?|civico)?\s*\d+[A-Za-z]?(?:\/\s?[A-Za-z0-9]+)?`
const RE_VIA = new RegExp(String.raw`(?<![\p{L}])(?i:via|viale|v\.le|piazza|p\.zza|p\.za|piazzale|p\.le|corso|c\.so|largo|vicolo|vico|strada|contrada|c\.da|località|loc\.|borgo|lungomare|lungotevere|galleria|salita|traversa|frazione|fraz\.)\s+(?:(?:${VIA_NOME}\s*){0,6}?${VIA_ULTIMA}${VIA_CIVICO}|(?:${VIA_NOME}\s*){0,6}?${VIA_ULTIMA})`, 'gu')
const RE_ORG = new RegExp(String.raw`((?:(?:[${MAIUSC}0-9][\p{L}0-9&'’.-]*|&|e|di|del|della|dei|delle|de)${SP}+){0,5}[${MAIUSC}0-9][\p{L}0-9&'’.-]*)\s*,?\s*(?:S\.?\s?[rR]\.?\s?[lL]\.?(?:\s?[sS]\.?)?(?:\s+(?:unipersonale|UNIPERSONALE))?|S\.?\s?[pP]\.?\s?[aA]\.?|S\.?\s?[nN]\.?\s?[cC]\.?|S\.?\s?[aA]\.?\s?[sS]\.?|S\.?\s?[sS]\.?|S\.?\s?[cC]\.?\s?[aA]\.?\s?[rR]\.?\s?[lL]\.?|(?:[Ss]oc|SOC)\.?\s*(?:[Cc]oop|COOP)\.?(?:\s+a\s+r\.?\s?l\.?)?|[Ss]ociet[àa]\s+[Cc]ooperativa|SOCIET[ÀA]\s+COOPERATIVA|s\.r\.l\.(?:s\.)?|s\.p\.a\.|s\.n\.c\.|s\.a\.s\.|s\.s\.|srls?|snc|sas|onlus|o\.n\.l\.u\.s\.|ETS|APS)(?![\p{L}])`, 'gu')
const RE_ORG_PREFISSO = new RegExp(String.raw`(?<![\p{L}])(?:Studio\s+(?:Legale|Notarile|Associato|Tecnico|Commerciale|Medico|Dentistico)|Banca|Ditta|Impresa|Associazione|Fondazione|Cooperativa|Società|Agenzia\s+(?:Immobiliare|Viaggi)|Condominio|Ospedale|Clinica|Casa\s+di\s+Cura|Istituto|Farmacia|Hotel|Albergo|Parrocchia|Scuola|Liceo|Azienda\s+Agricola|Officina|Autofficina|Carrozzeria|Ristorante|Trattoria|Pizzeria|Bar)\s+(?:(?:${PARTICELLA}\s*)?${PAROLA}|&)(?:\s+(?:(?:(?:${PARTICELLA}|di|del|della|dei|delle|dell['’]|d['’])\s*)?${PAROLA}|&|e(?=\s+[${MAIUSC}]))){0,4}`, 'gu')
const RE_ETA = /\b(?:di|dell['’]età\s+di|età(?:\s+di)?|anni|età:)\s*(\d{1,3})\s*(?:anni)?\b|\b(\d{1,3})\s*(?:-?\s*enne|anni\s+compiuti)\b/giu
const RE_ETA_DI_ANNI = /\bdi\s+anni\s+(\d{1,3})\b/giu
const RE_ORA = /\b(?:ore|alle|dalle|dalle\s+ore|alle\s+ore|h\.?)\s*((?:[01]?\d|2[0-3])[:.][0-5]\d)\b/giu
const MESI = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre'
const MESI_BREVI = 'gen|feb|mar|apr|mag|giu|lug|ago|set|sett|ott|nov|dic'
const RE_DATA_TESTO = new RegExp(String.raw`\b(?:[1-9]|0[1-9]|[12]\d|3[01])(?:°|º)?\s+(?:(?:${MESI})|(?:${MESI_BREVI})\.?)\s+(?:(?:19|20)\d{2}|['’]\d{2})\b`, 'giu')
// giorno e mese senza l'anno («il 5 marzo») e anno di nascita («nato nel 1985», «classe 1985»)
const RE_GIORNO_MESE = new RegExp(String.raw`\b(?:[1-9]|0[1-9]|[12]\d|3[01])(?:°|º)?\s+(?:${MESI})\b(?!\s+(?:19|20)\d{2})`, 'giu')
const RE_ANNO_NASCITA = /(?<![\p{L}])(?:nat[oaie](?:\/[ao])?|classe)\s+(?:nel(?:l['’]anno)?\s+)?((?:19|20)\d{2})\b/giu
const RE_CAP_SOLO = /(?<![\p{L}])C\.?A\.?P\.?\s*:?\s*(\d{5})(?!\d)/gu
const RE_PROVINCIA_DI = new RegExp(String.raw`(?<![\p{L}])(?:[Pp]rov\.|[Pp]rovincia|PROVINCIA|PROV\.)\s+(?:di|DI|d['’]|D['’])\s*((?:[${MAIUSC}][${MINUSC}'’]+)(?:${SP}+(?:nell['’]|di|del|della|[${MAIUSC}][${MINUSC}'’]+)){0,2})`, 'gu')
const RE_ID_DOC = new RegExp(String.raw`(?i:carta\s+d['’]\s?identit[àa]|c\.\s?i\.|c\.i\.e\.|passaporto|patente(?:\s+di\s+guida)?|tessera\s+sanitaria|permesso\s+di\s+soggiorno|documento(?:\s+di\s+riconoscimento)?)\s*(?i:(?:n\.|n°|nr\.?|num\.?|numero)\s*)?:?\s*([A-Z]{1,3}\s?\d{4,8}\s?[A-Z]{0,2}|\d{6,20}[A-Z]?|(?=[A-Z]*\d)[A-Z0-9]{8,10})\b`, 'gu')
const RE_CATASTO = /\b(?:foglio|fg\.?)\s*(?:n\.?\s*)?\d+\s*,?\s*(?:(?:particella|particelle|mappale|mappali|map\.?|part\.?|p\.lla|p\.lle|num\.?)\s*(?:n\.?\s*)?\d+(?:\s*(?:e|,)\s*\d+)*)\s*,?\s*(?:(?:subalterno|subalterni|sub\.?)\s*(?:n\.?\s*)?\d+(?:\s*(?:e|,)\s*\d+)*)?/giu

/** Candidati riconosciuti dalle formule ricorrenti di atti, lettere e contratti italiani. */
const RE_UFFICIO_DI = /(?:prov\.|tribunale|corte(?:\s+d['’]appello)?|giudice(?:\s+di\s+pace)?|procura|foro|tar|prefettura|questura|comune|provincia|regione|camera|ufficio|sezione|cancelleria|universit[àa]|ospedale|asl|ausl|diocesi)(?:\s+[\p{L}]+){0,3}\s+(?:di|d['’])\s*$/iu
// parenti nominati per nome: «mio fratello Davide», «la moglie Anna Rossi»
const RE_PARENTE = new RegExp(String.raw`(?<![\p{L}])(?:padre|madre|fratello|sorella|figlio|figlia|marito|moglie|nonno|nonna|zio|zia|cugino|cugina|nipote|cognato|cognata|suocero|suocera|compagno|compagna|convivente|genitore)${SP}*,?${SP}+(${NOME})`, 'gu')
// luogo di un fatto: «è mancato il 3 agosto 2026 a Sassuolo», «contratto stipulato a Carpi»
const RE_LUOGO_FATTO = new RegExp(String.raw`(?<![\p{L}])(?:decedut[oa]|mort[oa]|mancat[oa]|scompars[oa]|avvenut[oa]|accadut[oa]|celebrat[oa]|stipulat[oa]|sottoscritt[oa]|firmat[oa]|verificatosi|verificatasi)(?![\p{L}])[^.;\n]{0,45}?${SP}(?:a|ad|in)${SP}+((?:[${MAIUSC}][${MINUSC}'’]+|[${MAIUSC}]{2,})(?:${SP}+(?:sul|di|del|San|[${MAIUSC}][${MINUSC}'’]+)){0,2})`, 'gu')
// luogo di un bene: «la casa di Fiorano Modenese», «il terreno a Carpi», «il cantiere di Sassuolo»
const RE_LUOGO_BENE = new RegExp(String.raw`(?<![\p{L}])(?:casa|immobile|appartamento|terreno|villa|abitazione|fabbricato|capannone|negozio|stabilimento|cantiere|filiale|podere|fondo)${SP}+(?:di|a|ad|in)${SP}+((?:[${MAIUSC}][${MINUSC}'’]+)(?:${SP}+(?:sul|di|del|nell['’]|San|[${MAIUSC}][${MINUSC}'’]+)){0,2})`, 'gu')

// ruolo o rapporto prima di un nome scritto senza titolo: «il lavoratore Ahmed El Mansouri», «figlio di Elena e di Karim Haddad»
const RE_RUOLO_PERSONA = new RegExp(String.raw`(?<![\p{L}])(?:minor[ei]|lavorat(?:ore|rice)|dipendente|paziente|imputat[oa]|indagat[oa]|ricorrente|resistente|convenut[oa]|debit(?:ore|rice)|credit(?:ore|rice)|condutt(?:ore|rice)|locat(?:ore|rice)|erede|vedov[oa]|coniuge|figli[oae]${SP}+di|intestat[oaie]${SP}+a|nei${SP}+confronti${SP}+di|a${SP}+nome${SP}+di|per${SP}+conto${SP}+di)${SP}+(${NOME})(?:${SP}+e${SP}+(?:di${SP}+)?(${NOME}))?`, 'gu')
// firma in calce: «Cordiali saluti Paola», «In fede Giovanni Battista Reverberi»
const RE_FIRMA = new RegExp(String.raw`(?<![\p{L}])(?:[Ss]aluti|SALUTI|[Ff]ede|FEDE|[Ff]\.to|[Ff]irmato)[,.:]?\s+(${NOME})`, 'gu')
const RE_ORG_DOPO = new RegExp(String.raw`(?<![\p{L}])(?:ditta(?:${SP}+individuale)?|società|impresa(?:${SP}+individuale)?)${SP}+((?:${PAROLA}|&)(?:${SP}+(?:${PAROLA}|&)){0,3})`, 'gu')
/** Prefissi seguiti soltanto da parole generiche («Studio Legale Associato», «Scuola Primaria») non individuano nessuno. */
const ORG_GENERICHE = new Set('Associato Associati Associata Legale Tecnico Professionale Primaria Secondaria Superiore Media Materna Elementare Pubblica Privata Agricola Italiana Nazionale Comprensivo Popolare Civile Maggiore Sportiva Culturale Temporanea Cooperativa Semplice'.split(' '))
// numeri di anni che sono durate e pene, non età
const DURATA_PRIMA = /(?<![\p{L}])(?:durata|periodo|termine|contratto|locazione|reclusione|pena|condann\p{L}*|arresto|garanzia|rinnov\p{L}*|mutuo|finanziamento|prescrizion\p{L}*|decadenza|entro|decorrenza|anzianità|esperienza|interdizione|sospensione|comodato|affitto|vincolo|piano|ogni|oltre|ultimi|primi|prossimi|successivi|scadenza|validità|ritardo|distanza)(?![\p{L}])[^.;\n]{0,18}$/iu
const PENA_DOPO = /^\s*(?:e\s+(?:mesi|giorni)\s+\S+\s*)?(?:di\s+(?:reclusione|arresto|lavoro|contratto|locazione|garanzia|servizio|esperienza)|dal(?:la)?\s|dopo|prima)/iu
// «in via principale», «in via istruttoria»: formule, non strade
const VIA_FORMULE = /^(?:principale|subordinata|gradata|preliminare|pregiudiziale|istruttoria|riconvenzionale|cautelare|urgente|esclusiva|definitiva|provvisoria|telematica|amministrativa|giudiziale|giudiziaria|stragiudiziale|equitativa|incidentale|ulteriore|ordinaria|straordinaria|breve|generale|autonoma|alternativa|bonaria|transattiva|esecutiva|residuale|prioritaria|preventiva|eccezionale|analogica|interpretativa|diretta|mediata)(?![\p{L}])/iu
// estremi di leggi e precedenti: sono pubblici e servono a capire il testo
const NORMA_PRIMA = /(?<![\p{L}.])(?:legge|L\.|D\.?\s?(?:Lgs|Lg|L|M|P\.?\s?R|P\.?\s?C\.?\s?M)\.?|decreto(?:-|\s+)legge|decreto\s+(?:legislativo|ministeriale)|regio\s+decreto|R\.\s?D\.|regolamento(?:\s+\(?(?:UE|CE)\)?)?|direttiva(?:\s+\(?(?:UE|CE)\)?)?|(?:provvedimento|linee\s+guida|parere)\s+del\s+Garante|circolare)(?:\s*(?:n\.?)?\s*\d[\d/.A-Z]{0,11}){0,2}\s*,?\s*(?:del(?:l['’])?|in\s+data)?\s*$/iu
const PRECEDENTE_PRIMA = /(?:(?<![\p{L}])(?:Cass(?:\.|azione)|Corte\s+(?:cost(?:\.|ituzionale)|di\s+giustizia|EDU)|C\.\s?Cost\.|Cons(?:\.|iglio)\s+(?:di\s+)?Stato|CGUE|Sez\.\s?Un\.))(?:[\s.,()/°\dIVXn-]|civ(?:ile)?|pen(?:ale)?|sez(?:ione|ioni)?|unite|un|lav(?:oro)?|sent(?:enza)?|ord(?:inanza)?|dell?|SS|UU)*$/iu
/** Le prime parole di `v` che formano il nome di un comune («Modena Via Roma» → «Modena»), o '' se non ce n'è uno. */
function comuneIniziale(v: string): string {
  const parti = [...v.matchAll(/\S+/g)]
  for (let i = parti.length; i > 0; i--) { const t = v.slice(0, parti[i - 1].index! + parti[i - 1][0].length); if (eLuogo(t)) return t }
  return ''
}

export function rilevaContesto(testo: string): Entita[] {
  const out: Entita[] = []
  const add = (tag: Tag, start: number, end: number, score = 0.85, fonte: Fonte = 'contesto') => { if (end > start) out.push({ tag, start, end, score, validata: false, fonte }) }
  // il nome resta dentro la span solo dalla prima parola che è davvero un nome
  const nome = (m: RegExpMatchArray, gruppo: number, score: number) => {
    const v = m[gruppo]; if (!v) return
    let s = m.index! + m[0].lastIndexOf(v)
    const parole = v.split(/\s+/)
    let i = 0
    while (i < parole.length && !parolaNome(parole[i])) { s += parole[i].length; while (/\s/.test(testo[s] || '')) s++; i++ }
    // dal primo nome fino alla prima parola che non lo è: «Bianchi del Foro» si ferma a «Bianchi»
    const fine = parole.slice(i).findIndex((w) => !parolaNome(w) && !new RegExp(`^${PARTICELLA}$`, 'u').test(w))
    let resto = fine < 0 ? parole.slice(i) : parole.slice(i, i + fine)
    while (resto.length && !parolaNome(resto[resto.length - 1])) resto = resto.slice(0, -1)
    // la span copre esattamente il testo originale, con gli stessi spazi e a capo
    if (resto.length) add('FULLNAME', s, trovaFine(testo, s, resto.length), score)
  }
  // titolo (maiuscole libere) e, subito dopo, il nome (maiuscole giuste)
  const dopo = (prima: RegExp, poi: RegExp, fai: (m: RegExpMatchArray) => void) => {
    for (const t of testo.matchAll(prima)) {
      poi.lastIndex = t.index! + t[0].length
      const n = poi.exec(testo); if (!n) continue
      fai(Object.assign([t[0] + n[0], n[0]], { index: t.index, input: testo }) as unknown as RegExpMatchArray)
    }
  }
  const citta = (v: string, inizio: number, score: number) => add('CITY', inizio, inizio + (comuneIniziale(v) || v).length, score)
  // senza titolo il nome vale se contiene un nome proprio, o se sono almeno due parole che possono essere nome e cognome
  for (const m of testo.matchAll(RE_RUOLO_PERSONA)) for (const g of [1, 2]) {
    const v = m[g]; if (!v) continue
    const p = v.split(/\s+/)
    if (parolaNome(p[0]) && (eNomeProprio(p[0]) || (p.length > 1 && (eNomeProprio(p[1]) || (g === 1 && parolaNome(p[1]) && !/^[A-ZÀ-Ý]{2,}$/.test(p[0]) && !eLuogo(v)))))) nome(m, g, 0.8)
  }
  for (const m of testo.matchAll(RE_FIRMA)) if (eNomeProprio(m[1].split(/\s+/)[0])) nome(m, 1, 0.8)
  for (const m of testo.matchAll(RE_ORG_DOPO)) if (parolaNome(m[1].split(/\s+/)[0]) && !ORG_GENERICHE.has(inMaiuscolo(m[1].split(/\s+/)[0]))) { const c = m.index! + m[0].length - m[1].length; add('ORG', c, c + m[1].length, 0.75) }
  dopo(RE_TITOLO_SOLO, RE_NOME_DOPO, (m) => nome(m, 1, 0.9))
  for (const m of testo.matchAll(RE_PRIMA_DI)) nome(m, 1, 0.8)
  dopo(RE_INIZIALI_PRIMA, RE_INIZIALI_DOPO, (m) => { const s = m.index! + m[0].length - m[1].length; add('FULLNAME', s, s + m[1].length, 0.85) })
  for (const m of testo.matchAll(RE_COGNOME_NOME)) {
    const cap = (w: string) => w.charAt(0) + w.slice(1).toLowerCase()
    if (NOMI_PROPRI.has(cap(m[2])) && parolaNome(m[1]) && !NOMI_PROPRI.has(cap(m[1]))) add('FULLNAME', m.index!, m.index! + m[0].length, 0.75, 'nomi')
  }
  for (const m of testo.matchAll(RE_LUOGO_BENE)) {
    const v = m[1], prima = v.split(/\s/)[0]
    if (!parolaNome(prima) || NOMI_PROPRI.has(prima)) continue // «la casa di Mario» è una persona, non un luogo
    // «casa di Riposo», «fondo di Garanzia»: dopo «di» vale solo il nome di un comune
    if (/\sdi\s+$/.test(m[0].slice(0, m[0].lastIndexOf(v))) && !comuneIniziale(v)) continue
    citta(v, m.index! + m[0].lastIndexOf(v), 0.7)
  }
  for (const m of testo.matchAll(RE_PROVINCIA_DI)) { const s = m.index! + m[0].lastIndexOf(m[1]); add('PROVINCE', s, s + m[1].length, 0.9) }
  for (const m of testo.matchAll(RE_CAP_SOLO)) { const s = m.index! + m[0].lastIndexOf(m[1]); add('ZIPCODE', s, s + 5, 0.85) }
  for (const m of testo.matchAll(RE_GIORNO_MESE)) add('DATE', m.index!, m.index! + m[0].length, 0.7)
  for (const m of testo.matchAll(RE_ANNO_NASCITA)) { const s = m.index! + m[0].lastIndexOf(m[1]); add('DATE', s, s + 4, 0.8) }
  for (const m of testo.matchAll(RE_PARENTE)) if (parolaNome(m[1].split(/\s/)[0])) nome(m, 1, 0.8)
  for (const m of testo.matchAll(RE_LUOGO_FATTO)) {
    const v = m[1]; if (!parolaNome(v.split(/\s/)[0]) || /^(?:Via|Viale|Piazza|Corso|Largo|Vicolo|Strada|Località)$/.test(v.split(/\s/)[0])) continue
    citta(v, m.index! + m[0].lastIndexOf(v), 0.75)
  }
  // nome proprio comune + parola maiuscola, in entrambi gli ordini
  // Si riparte dalla parola successiva quando la coppia non è un nome: «In Fede Giovanni Rossi» non deve perdere il nome.
  const coppia = new RegExp(String.raw`(?<![\p{L}])(${PAROLA})${SP}+(${PAROLA})(?![\p{L}])(?:${SP}+(${PAROLA})(?![\p{L}]))?`, 'gu')
  const tutteMaiuscole = (w: string) => /^[A-ZÀ-Ý'’]{2,}$/.test(w)
  for (let m = coppia.exec(testo); m; m = coppia.exec(testo)) {
    const [a, b, c] = [m[1], m[2], m[3]], s = m.index, inizioB = s + m[0].indexOf(b, a.length)
    coppia.lastIndex = inizioB
    const prima = testo.slice(Math.max(0, s - 40), s)
    // «TRIBUNALE DI REGGIO EMILIA», «Comune di San Giovanni»: il nome di un luogo dopo un ufficio non è una persona
    if (RE_UFFICIO_DI.test(prima)) { coppia.lastIndex = s + m[0].length; continue }
    // «Santa Maria Nuova», «Monte San Pietro», «Regione Emilia Romagna»: intitolazioni e luoghi
    if (/(?<![\p{L}])(?:San|Santa|Santo|Sant['’]|Monte|Villa|Palazzo|Porta|Ponte|Parco|Regione|REGIONE|Costa|Isola)\s*$/u.test(prima) || /^(?:San|Santa|Santo)$/i.test(a)) continue
    const primo = eNomeProprio(a) && parolaNome(a), secondo = eNomeProprio(b) && parolaNome(b)
    if (primo && NOMI_AMBIGUI.has(inMaiuscolo(a)) && (DOPO_AMBIGUI.has(inMaiuscolo(b)) || !parolaNome(b))) continue
    if (!((primo && parolaNome(b)) || (secondo && parolaNome(a)))) continue
    if (eLuogo(`${a} ${b}`) || (c && eLuogo(`${a} ${b} ${c}`))) { coppia.lastIndex = inizioB + b.length; continue }
    // «Risponde Giulia Bianchi»: con un nome proprio al secondo posto seguito da un cognome, la parola prima non fa parte del nome
    if (!primo && c && parolaNome(c) && !tutteMaiuscole(a)) continue
    let e = inizioB + b.length, ultimo = b
    // la terza parola vale se è un altro nome o ha le stesse maiuscole: «Anna Maria Rossi», «MARIO DE ROSSI»
    if (c && parolaNome(c) && (eNomeProprio(c) || tutteMaiuscole(c) === tutteMaiuscole(b))) { e = s + m[0].length; ultimo = c }
    const seguito = (re: RegExp) => { const x = re.exec(testo.slice(e, e + 40)); if (!x || (x[1] && !parolaNome(x[1]))) return false; e += x[0].length; ultimo = x[1] || ''; return true }
    seguito(new RegExp(String.raw`^${SP}+${PARTICELLA}${SP}*${PAROLA}`, 'u'))
    // finché l'ultima parola è un nome proprio, il cognome deve ancora arrivare: «Giovanni Maria Battista Reverberi»
    for (let k = 0; k < 2 && ultimo && eNomeProprio(ultimo); k++) if (!seguito(new RegExp(String.raw`^${SP}+(${PAROLA})(?![\p{L}])`, 'u'))) break
    add('FULLNAME', s, e, 0.75, 'nomi')
    coppia.lastIndex = e
  }
  for (const m of testo.matchAll(RE_LUOGO)) {
    const v = m[1]; const s = m.index! + m[0].indexOf(v, m[0].search(/\s(?:a|in|ad)\s/) + 1)
    if (!parolaNome(v.split(/\s/)[0]) && !/^(?:Via|Viale|Piazza|Corso)$/.test(v.split(/\s/)[0])) continue
    if (/^(?:Via|Viale|Piazza|Corso|Largo|Vicolo|Strada|Località)\b/.test(v)) continue
    citta(v, s, 0.85)
    if (m[2]) { const p = m.index! + m[0].lastIndexOf('(' + m[2]); add('PROVINCE', p + 1, p + 3, 0.85) }
  }
  for (const m of testo.matchAll(RE_CAP_CITTA)) {
    const s = m.index!
    // «12500 Euro», «10000 Copie»: cinque cifre e una parola qualsiasi non sono CAP e città
    // (senza un indirizzo o una virgola prima, la parola deve essere un comune: «20000 Pezzi» no)
    if (!parolaNome(m[2].split(/\s/)[0]) || (!comuneIniziale(m[2]) && !m[3] && !/(?:^|[,;(\n–-]|\d|CAP)\s*$/.test(testo.slice(Math.max(0, s - 8), s)))) continue
    add('ZIPCODE', s, s + 5, 0.85)
    citta(m[2], s + m[0].indexOf(m[2], 5), 0.8)
    if (m[3]) { const p = s + m[0].lastIndexOf('(' + m[3]); add('PROVINCE', p + 1, p + 3, 0.85) }
  }
  for (const m of testo.matchAll(RE_VIA)) {
    // «via email», «in via preliminare»: dopo il tipo di strada serve una parola maiuscola o un numero
    // «via dei Mille», «via del Lavoro»: le preposizioni non contano, conta la parola che segue
    const dopo = m[0].replace(/^\S+\s+/, '').replace(/^(?:(?:dei|degli|delle|del|della|dello|di|de|da|al|alla|alle|ai)\s+)+/, '')
    if (!/^[\p{Lu}0-9]/u.test(dopo) || /^(?:PEC|SMS|E-?mail|Email)\b/i.test(dopo) || (/^via\s/i.test(m[0]) && !/\d/.test(m[0]) && VIA_FORMULE.test(dopo))) continue
    let fine = m.index! + m[0].trimEnd().replace(/[,.]$/, '').length
    // senza numero civico il nome continua finché ci sono maiuscole: «Località San Faustino», «via Emilia Est»
    if (!/\d/.test(m[0]) && testo[fine] !== ',' && testo[fine] !== '.') for (let k = 0; k < 3; k++) {
      const x = new RegExp(String.raw`^${SP}+(${PAROLA})(?![\p{L}])`, 'u').exec(testo.slice(fine, fine + 40))
      if (!x || !parolaNome(x[1])) break
      fine += x[0].length
    }
    add('STREET', m.index!, fine, 0.85)
    // «via Giardini 455 a Modena», «via Roma 7, Ferrara»: la città subito dopo l'indirizzo (senza CAP)
    const dopoVia = new RegExp(String.raw`^(?:${SP}+(?:a|in)${SP}+|${SP}*,${SP}*)((?:[${MAIUSC}][${MINUSC}'’]+|[${MAIUSC}]{2,})(?:${SP}+(?:sul|di|del|San|[${MAIUSC}][${MINUSC}'’]+)){0,2})(?![\p{L}\d])`, 'u').exec(testo.slice(fine, fine + 60))
    if (dopoVia && parolaNome(dopoVia[1].split(/\s/)[0]) && !/^(?:Via|Viale|Piazza|Corso|Largo|Vicolo|Strada|Località|Tel|Telefono|Email|PEC|C|P|Codice|Partita|In|Il|La|Lo|Le|Gli|I)$/.test(dopoVia[1].split(/\s/)[0])) {
      citta(dopoVia[1], fine + dopoVia[0].length - dopoVia[1].length, 0.75)
    }
  }
  // luogo e data in testa o in calce alla lettera: «Modena, 4 novembre 2026», «Bologna, lì 12/03/2026»
  for (const m of testo.matchAll(new RegExp(String.raw`(?:^|\n)${SP}*((?:[${MAIUSC}][${MINUSC}'’]+|[${MAIUSC}]{2,})(?:${SP}+(?:sul|di|del|San|[${MAIUSC}][${MINUSC}'’]+)){0,2}),${SP}*(?:lì${SP}+|li${SP}+)?(?=\d{1,2}(?:°|${SP}+[${MINUSC}]+${SP}+\d{4}|[./-]\d{1,2}[./-]\d{2,4}))`, 'gu'))) {
    const v = m[1]; if (!parolaNome(v.split(/\s/)[0])) continue
    const c = m.index! + m[0].indexOf(v); add('CITY', c, c + v.length, 0.75)
  }
  // la stessa formula in mezzo alla riga, solo con un comune e «lì»: «Distinti saluti. Modena, lì 12 maggio 2024»
  for (const m of testo.matchAll(new RegExp(String.raw`(?<![\p{L}])(${PAROLA}(?:${SP}+(?:sul|di|del|${PAROLA})){0,2}),${SP}*l[iì]${SP}+(?=\d)`, 'gu'))) if (eLuogo(m[1])) add('CITY', m.index!, m.index! + m[1].length, 0.8)
  for (const m of testo.matchAll(RE_ORG)) {
    const v = m[0]; let s = m.index!
    // l'inizio della ragione sociale: la prima parola maiuscola dopo eventuali parole comuni
    const parole = m[1].split(/\s+/)
    let k = 0
    // «…del 3 maggio 2020. Edil S.p.A.»: una parola che chiude la frase precedente non fa parte della ragione sociale
    const taglio = parole.slice(0, -1).map((w) => /(?:\d|[\p{Ll}]{4,})\.$/u.test(w)).lastIndexOf(true)
    while (k < parole.length - 1 && (k <= taglio || !/^[\p{Lu}0-9&]/u.test(parole[k]) || (NON_NOMI.has(parole[k]) && !/^Società (?:Agricola|Cooperativa|Semplice|Immobiliare|Sportiva|Consortile|Finanziaria)$/.test(`${parole[k]} ${parole[k + 1]}`)))) { s += parole[k].length; while (/\s/.test(testo[s] || '')) s++; k++ }
    add('ORG', s, m.index! + v.length, 0.85)
  }
  for (const m of testo.matchAll(RE_ORG_PREFISSO)) if (m[0].split(/\s+/).slice(1).map((w) => w.replace(/^(?:dell|d|l)['’]/i, '')).some((w) => parolaNome(w) && !ORG_GENERICHE.has(inMaiuscolo(w)) && /^\p{Lu}/u.test(w))) add('ORG', m.index!, m.index! + m[0].length, 0.8)
  const durata = (m: RegExpMatchArray) => DURATA_PRIMA.test(testo.slice(Math.max(0, m.index! - 45), m.index!)) || PENA_DOPO.test(testo.slice(m.index! + m[0].length, m.index! + m[0].length + 40))
  for (const m of testo.matchAll(RE_ETA_DI_ANNI)) if (!durata(m)) add('AGE', m.index!, m.index! + m[0].length, 0.85)
  for (const m of testo.matchAll(RE_ETA)) {
    if (/^di\s/i.test(m[0]) && !/anni/i.test(m[0])) continue // «di 5» da solo non è un'età
    if (/^anni\s/i.test(m[0]) || (/^di\s/i.test(m[0]) && durata(m))) continue
    add('AGE', m.index!, m.index! + m[0].length, 0.8)
  }
  for (const m of testo.matchAll(RE_ORA)) { const s = m.index! + m[0].lastIndexOf(m[1]); add('TIME', s, s + m[1].length, 0.85) }
  for (const m of testo.matchAll(RE_DATA_TESTO)) add('DATE', m.index!, m.index! + m[0].length, 0.85)
  for (const m of testo.matchAll(RE_ID_DOC)) { const s = m.index! + m[0].lastIndexOf(m[1]); add('ID_DOC', s, s + m[1].length, 0.9) }
  for (const m of testo.matchAll(RE_CATASTO)) if (/(?:particell|mappal|map|part|p\.ll|num)/i.test(m[0])) add('CATASTO', m.index!, m.index! + m[0].trimEnd().replace(/[,]$/, '').length, 0.9)
  return out
}

/** Fine della span che copre `n` parole a partire da `s`, mantenendo gli spazi originali. */
function trovaFine(testo: string, s: number, n: number): number {
  let i = s
  for (let k = 0; k < n; k++) {
    while (i < testo.length && /\s/.test(testo[i])) i++
    while (i < testo.length && !/\s/.test(testo[i])) i++
  }
  while (i > s && /[,;:.)]/.test(testo[i - 1]) && !/^[A-Z]\.$/.test(testo.slice(i - 2, i))) i--
  return i
}

// ------------------------------------------------------------------ voci note: archivio e aggiunte manuali

const normalizza = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('it')
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Forme in cui una voce nota può comparire: spazi e a capo liberi; per IBAN, carte, telefoni e codici anche i separatori. */
function reVoce(v: Voce): RegExp | null {
  const t = v.testo.trim()
  if (t.length < 3) return null
  const flessibile = ['IBAN', 'CREDITCARDNUMBER', 'TELEPHONENUM', 'PIVA', 'CF'].includes(v.tag)
  const corpo = flessibile
    ? [...t.replace(/[\s.-]/g, '')].map(escRe).join(String.raw`[\s.-]?`)
    : t.split(/\s+/).map(escRe).join(String.raw`\s+`)
  return new RegExp(String.raw`(?<![\p{L}\p{N}])${corpo}(?![\p{L}\p{N}])`, 'giu')
}

function rilevaVoci(testo: string, voci: Voce[], fonte: Fonte, score: number): Entita[] {
  const out: Entita[] = []
  for (const v of voci) {
    const re = reVoce(v); if (!re) continue
    const chiave = `${v.tag}:${normalizza(v.testo)}`
    for (const m of testo.matchAll(re)) out.push({ tag: v.tag, start: m.index!, end: m.index! + m[0].length, score, validata: true, fonte, chiave })
  }
  return out
}

/** Per ogni persona trovata: le altre occorrenze del nome completo, il solo cognome e l'ordine «Cognome Nome». */
function propaga(testo: string, scelte: Entita[]): Entita[] {
  const out: Entita[] = []
  const viste = new Set<string>()
  for (const e of scelte) {
    if (e.tag !== 'FULLNAME' && e.tag !== 'ORG') continue
    const valore = testo.slice(e.start, e.end).replace(/\s+/g, ' ').trim()
    const chiave = e.chiave || `${e.tag}:${normalizza(valore)}`
    if (viste.has(chiave)) continue
    viste.add(chiave)
    const forme = [valore]
    if (e.tag === 'FULLNAME') {
      const parole = valore.split(' ').filter((w) => parolaNome(w))
      if (parole.length >= 2) {
        forme.push([...parole.slice(1), parole[0]].join(' '), [parole[parole.length - 1], ...parole.slice(0, -1)].join(' '))
        // il solo cognome, se è una parola distintiva e non un nome proprio comune
        const cognome = parole.find((w, i) => i > 0 && w.length >= 4 && !NOMI_PROPRI.has(w.charAt(0) + w.slice(1).toLowerCase()))
          ?? (parole.length === 2 && !NOMI_PROPRI.has(parole[0]) && parole[0].length >= 4 ? parole[0] : undefined)
        if (cognome) forme.push(cognome)
        // il solo nome proprio («Martina» in calce), se è un nome diffuso
        if (NOMI_PROPRI.has(parole[0].charAt(0) + parole[0].slice(1).toLowerCase())) forme.push(parole[0])
      }
    }
    for (const f of new Set(forme)) {
      const re = new RegExp(String.raw`(?<![\p{L}\p{N}])${f.split(' ').map(escRe).join(String.raw`\s+`)}(?![\p{L}\p{N}])`, 'gu')
      for (const m of testo.matchAll(re)) {
        // il cognome da solo vale solo con l'iniziale maiuscola: «Rossi», non «rossi»
        if (f !== valore && !/^\p{Lu}/u.test(m[0])) continue
        let inizio = m.index!
        // «Ermes Gualdi» dove era già noto «Gualdi»: la parola maiuscola prima del cognome è il nome (non a inizio frase)
        if (e.tag === 'FULLNAME' && !f.includes(' ')) {
          const da = Math.max(0, inizio - 40)
          const prima = new RegExp(String.raw`([,;:(«"]|[\p{Ll}\d])${SP}+([${MAIUSC}][${MINUSC}'’]+)${SP}+$`, 'u').exec(testo.slice(da, inizio))
          if (prima && parolaNome(prima[2]) && !NON_NOMI.has(prima[2])) inizio = da + prima.index + prima[0].indexOf(prima[2], prima[1].length)
        }
        out.push({ tag: e.tag, start: inizio, end: m.index! + m[0].length, score: 0.7, validata: false, fonte: 'propagazione', chiave })
      }
    }
  }
  return out
}

// ------------------------------------------------------------------ fusione (da rizzo-pii) e risultato

const priorita: Record<Fonte, number> = { manuale: 5, archivio: 4, regex: 3, contesto: 2, nomi: 1, propagazione: 0 }
const interna = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c)

/** Scelta greedy senza sovrapposizioni: checksum valido, fonte, punteggio, lunghezza. Poi allineamento alle parole. */
function fondi(tutti: Entita[], testo: string): Entita[] {
  // un candidato contenuto in uno più ampio della stessa categoria cede il posto: «R.G. 987/2026» copre anche la sigla
  const fine: Partial<Record<Tag, number>> = {}
  const cand = [...tutti].sort((a, b) => a.start - b.start || b.end - a.end).filter((e) => {
    if ((fine[e.tag] ?? -1) >= e.end) return false
    fine[e.tag] = Math.max(fine[e.tag] ?? -1, e.end); return true
  })
  const ordine = cand.sort((a, b) =>
    Number(b.validata) - Number(a.validata)
    || (priorita[b.fonte] - (REGEX_DEBOLI.has(b.tag) && b.fonte === 'regex' ? 2 : 0)) - (priorita[a.fonte] - (REGEX_DEBOLI.has(a.tag) && a.fonte === 'regex' ? 2 : 0))
    || b.score - a.score || (b.end - b.start) - (a.end - a.start))
  const tenute: Entita[] = []
  for (const e of ordine) {
    let lo = 0, hi = tenute.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tenute[mid].start <= e.start) lo = mid + 1; else hi = mid }
    if ((lo && tenute[lo - 1].end > e.start) || (lo < tenute.length && tenute[lo].start < e.end)) continue
    tenute.splice(lo, 0, { ...e })
  }
  for (const e of tenute) {
    while (e.start < e.end && /\s/.test(testo[e.start])) e.start++
    while (e.end > e.start && /\s/.test(testo[e.end - 1])) e.end--
    // una parola tagliata a metà lascerebbe in chiaro un pezzo ricostruibile: nel dubbio si maschera di più
    while (e.start > 0 && interna(testo[e.start - 1]) && interna(testo[e.start])) e.start--
    while (e.end < testo.length && interna(testo[e.end]) && interna(testo[e.end - 1])) e.end++
  }
  const ok = tenute.filter((e) => e.end > e.start).sort((a, b) => a.start - b.start || b.end - a.end)
  const unite: Entita[] = []
  for (const e of ok) {
    const u = unite[unite.length - 1]
    if (u && e.start < u.end) { u.end = Math.max(u.end, e.end); continue }
    if (u && e.start === u.end && e.tag === u.tag) { u.end = e.end; continue }
    unite.push(e)
  }
  return unite
}

/** Trova i dati personali e prepara il testo anonimizzato con segnaposto reversibili ([NOME_COMPLETO_1], [CODICE_FISCALE_1]…). */
export function anonimizza(testo: string, o: Opzioni = {}): Risultato {
  const esclusi = new Set(o.esclusi || [])
  const ignorati = new Set([...(o.ignorati || [])].map(normalizza))
  const reversibile = o.reversibile !== false
  const manuali = rilevaVoci(testo, o.manuali || [], 'manuale', 1)
  const chiaviIgnorate = new Set(o.chiaviIgnorate || [])
  // date e numeri di leggi e sentenze citate non sono dati personali (un R.G. o una data del fascicolo sì)
  const citazione = (e: Entita) => {
    if (e.tag !== 'DATE' && e.tag !== 'DOCID') return false
    const prima = testo.slice(Math.max(0, e.start - 90), e.start)
    return e.tag === 'DATE' ? NORMA_PRIMA.test(prima) || PRECEDENTE_PRIMA.test(prima) : /^(?:sentenza|ordinanza|n)/i.test(testo.slice(e.start, e.end)) && PRECEDENTE_PRIMA.test(prima)
  }
  const base = [...manuali, ...rilevaVoci(testo, o.archivio || [], 'archivio', 1), ...[...rilevaRegex(testo), ...rilevaContesto(testo)].filter((e) => !citazione(e))]
  // le voci lasciate in chiaro si tolgono solo alla fine: tolte prima, al loro posto comparirebbe un dato diverso trovato
  // nello stesso punto («Mario Rossi» dopo aver lasciato in chiaro «Mario Rossi S.r.l.»)
  const primo = fondi(base, testo)
  const trovate = fondi([...base, ...propaga(testo, primo)], testo)

  // la stessa persona ha un solo segnaposto: «Mario Rossi», «ROSSI MARIO», «sig. Rossi»
  const parole = (v: string) => normalizza(v).split(' ').filter((w) => w.length > 1)
  const persona = (v: string) => 'FULLNAME:' + [...parole(v)].sort().join(' ')
  const alias = new Map<string, string | null>()
  for (const e of trovate) {
    if (e.tag !== 'FULLNAME') continue
    const p = parole(testo.slice(e.start, e.end)); if (p.length < 2) continue
    for (const w of p) if (w.length >= 4 && !NOMI_PROPRI.has(w.charAt(0).toUpperCase() + w.slice(1))) alias.set(w, alias.has(w) && alias.get(w) !== persona(testo.slice(e.start, e.end)) ? null : persona(testo.slice(e.start, e.end)))
  }
  const chiaveDi = (e: Entita, valore: string) => {
    if (e.tag !== 'FULLNAME' || (e.fonte === 'manuale' && !e.chiave)) return e.chiave && e.fonte !== 'manuale' ? e.chiave : `${e.tag}:${normalizza(valore)}`
    const p = parole(valore)
    return p.length === 1 && alias.get(p[0]) ? alias.get(p[0])! : persona(valore)
  }
  // stesso valore (o stessa persona) → stesso segnaposto
  const contatori: Partial<Record<Tag, number>> = {}, visti = new Map<string, string>(), mappa: Record<string, string> = {}
  const conteggi: Partial<Record<Tag, number>> = {}
  const segmenti: Segmento[] = []
  const anon: string[] = []
  let pos = 0, entita = 0
  const voci = new Map<string, VoceTrovata>()
  for (const e of trovate) {
    const valore = testo.slice(e.start, e.end)
    const chiave = chiaveDi(e, valore)
    const attiva = !esclusi.has(e.tag) && !chiaviIgnorate.has(chiave) && !ignorati.has(normalizza(valore))
    const forma = valore.replace(/\s+/g, ' ')
    const voce = voci.get(chiave) || voci.set(chiave, { chiave, tag: e.tag, testo: forma, forme: [], n: 0, fonte: e.fonte, attiva: false }).get(chiave)!
    voce.n++; if (!voce.forme.includes(forma)) voce.forme.push(forma)
    if (forma.length > voce.testo.length) voce.testo = forma
    if (!attiva) continue
    voce.attiva = true; entita++
    let ph = visti.get(chiave)
    if (!ph) {
      contatori[e.tag] = (contatori[e.tag] || 0) + 1
      ph = segnaposto(e.tag, contatori[e.tag]!)
      visti.set(chiave, ph)
      if (reversibile) mappa[ph] = valore.replace(/\s+/g, ' ')
    }
    voce.ph = ph
    if (e.start > pos) { segmenti.push({ t: testo.slice(pos, e.start) }); anon.push(testo.slice(pos, e.start)) }
    segmenti.push({ t: valore, tag: e.tag, ph, fonte: e.fonte, validata: e.validata, chiave })
    anon.push(ph)
    conteggi[e.tag] = (conteggi[e.tag] || 0) + 1
    pos = e.end
  }
  if (pos < testo.length) { segmenti.push({ t: testo.slice(pos) }); anon.push(testo.slice(pos)) }
  return { segmenti, testo: anon.join(''), mappa, conteggi, entita, uniche: visti.size, voci: [...voci.values()] }
}

/** Rimette i valori originali al posto dei segnaposto, anche se l'IA li ha riscritti senza parentesi o con spazi. */
export function ripristina(testo: string, mappa: Record<string, string>): { testo: string; sostituiti: number; mancanti: string[] } {
  let sostituiti = 0
  const usati = new Set<string>()
  // l'IA può riscrivere [NOME_COMPLETO_1] come «NOME COMPLETO_1» o «[NOME COMPLETO 1]»: spazi e trattini bassi valgono uguale
  const out = testo.replace(/\[\s*([A-Z][A-Z_ ]*?)[_ ](\d+)\s*\]|(?<![\w[])([A-Z][A-Z_]*?(?: [A-Z][A-Z_]*?)?)_(\d+)(?![\w\]])/g, (tutto, t1, n1, t2, n2) => {
    const ph = `[${String(t1 || t2).trim().replace(/ +/g, '_')}_${n1 || n2}]`
    if (!(ph in mappa)) return tutto
    sostituiti++; usati.add(ph)
    return mappa[ph]
  })
  return { testo: out, sostituiti, mancanti: Object.keys(mappa).filter((k) => !usati.has(k)) }
}

/** Istruzioni da anteporre al testo quando lo si incolla in un assistente di intelligenza artificiale. */
export const ISTRUZIONI_IA = 'Nel testo che segue i dati personali sono stati sostituiti da segnaposto tra parentesi quadre, come [NOME_COMPLETO_1] o [CODICE_FISCALE_1]. '
  + 'Quando rispondi riporta i segnaposto esattamente come sono scritti, senza tradurli, modificarli o inventare i valori: li ripristinerò io sul mio computer.\n\n'

/** Voci note ricavate dall'archivio: clienti, controparti, pratiche e, se richiesto, lo studio. */
export function vociArchivio(d: {
  anagrafica: { tipo?: string | null; denominazione?: string | null; codice_fiscale?: string | null; partita_iva?: string | null; email?: string | null; pec?: string | null; telefono?: string | null; indirizzo?: string | null; citta?: string | null; cap?: string | null }[]
  pratiche: { rg?: string | null; giudice?: string | null }[]
  studio?: Record<string, any> | null
}): Voce[] {
  const v: Voce[] = []
  const add = (testo: string | null | undefined, tag: Tag) => { const t = (testo || '').trim(); if (t.length >= 3) v.push({ testo: t, tag }) }
  const persona = (nome: string | null | undefined, azienda: boolean) => {
    const n = (nome || '').trim(); if (!n) return
    add(n, azienda ? 'ORG' : 'FULLNAME')
  }
  for (const a of d.anagrafica) {
    persona(a.denominazione, a.tipo === 'azienda')
    add(a.codice_fiscale, 'CF'); add(a.partita_iva, 'PIVA'); add(a.email, 'EMAIL'); add(a.pec, 'EMAIL'); add(a.telefono, 'TELEPHONENUM'); add(a.indirizzo, 'STREET')
  }
  for (const p of d.pratiche) { add(p.rg, 'DOCID'); persona((p.giudice || '').replace(/^(?:dott\.?(?:ssa)?|dr\.?|giudice)\s+/i, ''), false) }
  if (d.studio) {
    const s = d.studio
    persona(s.nome, /\b(?:studio|associat|società|s\.?\s?r\.?\s?l|s\.?\s?p\.?\s?a|s\.?\s?n\.?\s?c|s\.?\s?a\.?\s?s|ditta|impresa)\b/i.test(s.nome || '')); add(s.titolare, 'FULLNAME'); add(s.cf, 'CF'); add(s.piva, 'PIVA'); add(s.email, 'EMAIL'); add(s.pec, 'EMAIL'); add(s.telefono, 'TELEPHONENUM'); add(s.indirizzo, 'STREET'); add(s.iban, 'IBAN')
  }
  // più lunghe prima: «Mario Rossi S.r.l.» prevale su «Mario Rossi»
  return v.sort((a, b) => b.testo.length - a.testo.length)
}

/**
 * Segnaposto coerenti su più documenti (Anonimizza in blocco): la stessa persona o lo stesso codice ha lo stesso segnaposto in
 * tutti i file della pratica, e una sola chiave di ripristino vale per tutti.
 */
export class Uniformatore {
  private contatori: Partial<Record<Tag, number>> = {}
  private chiavi = new Map<string, string>()
  mappa: Record<string, string> = {}
  applica(r: Risultato): Risultato {
    const conteggi: Partial<Record<Tag, number>> = {}
    const segmenti = r.segmenti.map((s) => {
      if (!s.tag) return s
      const chiave = s.chiave || `${s.tag}:${normalizza(s.t)}`
      let ph = this.chiavi.get(chiave)
      if (!ph) {
        this.contatori[s.tag] = (this.contatori[s.tag] || 0) + 1
        ph = segnaposto(s.tag, this.contatori[s.tag]!)
        this.chiavi.set(chiave, ph)
        if (s.ph && s.ph in r.mappa) this.mappa[ph] = r.mappa[s.ph]
      }
      conteggi[s.tag] = (conteggi[s.tag] || 0) + 1
      return { ...s, ph }
    })
    const mappa = Object.fromEntries(segmenti.filter((s) => s.tag && s.ph && s.ph in this.mappa).map((s) => [s.ph!, this.mappa[s.ph!]]))
    return { ...r, segmenti, testo: segmenti.map((s) => (s.tag ? s.ph : s.t)).join(''), mappa, conteggi }
  }
}
