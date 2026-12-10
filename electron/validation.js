'use strict'
const fs = require('node:fs')
const path = require('node:path')

const ruoliPersona = new Set(['cliente', 'controparte', 'fornitore', 'collaboratore', 'altro'])

function id(value) {
  if (!(typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)))) throw new Error('Identificativo non valido')
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error('Identificativo non valido')
  return n
}

// I documenti interni non possono attraversare collegamenti simbolici.
function inside(base, relative) {
  if (typeof relative !== 'string' || !relative || relative.includes('\0') || path.isAbsolute(relative)) throw new Error('Percorso non valido')
  const root = path.resolve(base), target = path.resolve(root, relative)
  const rel = path.relative(root, target)
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw new Error('Percorso non valido')
  let current = root
  for (const part of ['', ...rel.split(path.sep)]) {
    current = path.join(current, part)
    try { if (fs.lstatSync(current).isSymbolicLink()) throw new Error('Collegamento simbolico non consentito nei documenti interni') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  return target
}

function date(value, key) {
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/)
  if (!m) throw new Error(`Data non valida: ${key}`)
  const [y, mo, d] = m.slice(1, 4).map(Number), check = new Date(Date.UTC(y, mo - 1, d))
  if (y < 1000 || check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || Number(m[4] || 0) > 23 || Number(m[5] || 0) > 59 || Number(m[6] || 0) > 59) throw new Error(`Data non valida: ${key}`)
}

function record(table, obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Dati non validi')
  if (table === 'prompt') {
    for (const campo of ['titolo', 'corpo']) {
      if (obj.id && !(campo in obj)) continue
      if (typeof obj[campo] !== 'string' || !obj[campo].replace(/\u0000/g, '').trim()) throw new Error(campo === 'titolo' ? 'Inserisci il titolo' : 'Inserisci il corpo del prompt')
    }
    if ('descrizione' in obj && typeof obj.descrizione !== 'string') throw new Error('Descrizione non valida')
  }
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined || value === '') continue
    if (key === 'id' || key.endsWith('_id')) id(value)
    if (['data', 'data_ora', 'data_apertura', 'data_chiusura', 'data_pagamento', 'scadenza_pagamento', 'scadenza', 'inizio', 'fine', 'validita', 'consegna', 'data_nascita'].includes(key)) date(value, key)
    if (['budget_ore', 'budget_importo'].includes(key) && (!Number.isFinite(Number(value)) || Number(value)<0)) throw new Error('Budget non valido')
    if (['minuti', 'tariffa_oraria', 'tariffa_totale', 'importo', 'quantita', 'valore', 'sg_perc', 'cpa_perc', 'iva_perc', 'rit_perc', 'bollo', 'compensi', 'spese_generali', 'cpa', 'imponibile', 'iva', 'spese_esenti', 'ritenuta', 'totale', 'netto', 'incassato', 'dimensione', 'promemoria_min'].includes(key)) {
      if (!Number.isFinite(Number(value)) || Number(value) < 0) throw new Error(`Il campo ${key} deve essere un numero non negativo`)
    }
    if (key === 'priorita' && ![0, 1, 2].includes(Number(value))) throw new Error('Priorità non valida')
    if (key === 'persone') { // altre persone della pratica: elenco di { id, ruolo }
      let l; try { l = JSON.parse(value) } catch { throw new Error('Formato non valido: persone') }
      if (!Array.isArray(l) || l.some((x) => !x || typeof x !== 'object' || !Number.isSafeInteger(x.id) || x.id <= 0 || !ruoliPersona.has(x.ruolo))) throw new Error('Formato non valido: persone')
    }
    if (key === 'indirizzi') { let l; try { l = JSON.parse(value) } catch { l = null } if (!Array.isArray(l) || l.length > 50 || l.some((x) => !x || typeof x !== 'object')) throw new Error('Formato non valido: indirizzi') }
    if (key === 'cf_automatico' && ![0, 1].includes(value)) throw new Error('Modalità del codice fiscale non valida')
    if (key === 'sesso' && !['M', 'F'].includes(value)) throw new Error('Genere non valido')
    if (key === 'destinatario_locale') {
      let d
      try { d = JSON.parse(value) } catch { /* validato sotto */ }
      if (!d || obj.cliente_id || !['persona', 'azienda'].includes(d.tipo) || typeof d.denominazione !== 'string' || !d.denominazione.trim() ||
          Object.values(d).some(v => typeof v !== 'string' || v.length > 300)) throw new Error('Dati del destinatario del documento non validi')
    }
    if (key === 'dati_preventivo') { let o; try { o = JSON.parse(value) } catch { o = null } if (!o || typeof o !== 'object' || Array.isArray(o) || String(value).length > 4000) throw new Error('Formato non valido: dati del preventivo') }
    if (key === 'anno' && (!Number.isInteger(Number(value)) || Number(value) < 1000 || Number(value) > 9999)) throw new Error('Anno non valido')
    if (key === 'progressivo') id(value)
    if (['promemoria', 'calcolo'].includes(key)) { try { const parsed = typeof value === 'string' ? JSON.parse(value) : value; if (key === 'promemoria' && (!Array.isArray(parsed) || parsed.some((x) => !Number.isFinite(x) || x < 0 || x > 525600))) throw new Error() } catch { throw new Error(`Formato non valido: ${key}`) } }
  }
  if (table === 'parcelle' && obj.tipo && !['parcella', 'preventivo', 'proforma', 'nota_credito'].includes(obj.tipo)) throw new Error('Tipo di documento non valido')
  if (table === 'parcelle' && obj.esito_preventivo && !['da_inviare','inviato','accettato','rifiutato'].includes(obj.esito_preventivo)) throw new Error('Esito del preventivo non valido')
}

module.exports = { id, inside, date, record, ruoliPersona }
