'use strict'
const { creaZip } = require('./zip')

const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const pagina = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const relPacchetto = 'http://schemas.openxmlformats.org/package/2006/relationships'
const tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml'

const escape = testo => testo
  .replace(/_x[0-9a-f]{4}_/gi, sequenza => '_x005F_' + sequenza.slice(1))
  .replace(/[\x00-\x08\x0b-\x1f\ufffe\uffff]/g, carattere => '_x' + carattere.charCodeAt(0).toString(16).padStart(4, '0') + '_')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const testoCella = (cella, testo, stile = 0) => `<c r="${cella}" s="${stile}" t="inlineStr"><is><t xml:space="preserve">${escape(testo)}</t></is></c>`
const numeroCella = (cella, numero) => `<c r="${cella}" s="3"><v>${numero}</v></c>`
const descrizioneNormalizzata = testo => testo.replace(/\r\n?/g, '\n')

function creaArchivio(righe) {
  if (!Array.isArray(righe) || righe.length === 0) throw new Error('Seleziona almeno una pratica')
  if (righe.length > 349525) throw new Error('Troppe pratiche per un foglio Excel. Esporta una parte alla volta.')
  const dati = ['<row r="1">' + ['N. PRATICA', 'NOME PRATICA', 'N. ORE', 'COMPENSO'].map((titolo, i) => testoCella('ABCD'[i] + '1', titolo, 1)).join('') + '</row>']
  const unioni = []
  for (const [i, r] of righe.entries()) {
    if (!r || ![r.numero, r.titolo, r.descrizione].every(t => typeof t === 'string') ||
        ![r.ore, r.compenso].every(n => Number.isFinite(n) && n >= 0)) throw new Error('Dati dell’archivio non validi')
    const descrizione = descrizioneNormalizzata(r.descrizione)
    const linee = descrizione.split('\n')
    if ([r.numero, r.titolo, descrizione].some(t => t.length > 32767) || linee.length > 254) {
      throw new Error(`Il testo di «${r.numero || r.titolo.slice(0, 80)}» supera il limite di una cella Excel (32.767 caratteri o 253 a capo).`)
    }
    const n = 2 + i * 3, d = n + 1
    const altezzaTitolo = Math.min(409, Math.max(19, 15 * Math.ceil(r.titolo.length / 44) + 4))
    const altezzaDescrizione = Math.min(409, Math.max(30, 15 * linee.reduce((somma, linea) => somma + Math.max(1, Math.ceil(linea.length / 75)), 0) + 8))
    dati.push(`<row r="${n}" ht="${altezzaTitolo}" customHeight="1">${testoCella('A' + n, r.numero)}${testoCella('B' + n, r.titolo, 2)}${numeroCella('C' + n, r.ore)}${numeroCella('D' + n, r.compenso)}</row>`)
    dati.push(`<row r="${d}" ht="${altezzaDescrizione}" customHeight="1">${testoCella('A' + d, descrizione, 2)}</row><row r="${d + 1}"/>`)
    unioni.push(`<mergeCell ref="A${d}:D${d}"/>`)
  }
  return creaZip([
    { nome: '[Content_Types].xml', dati: `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${tipo}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/></Types>` },
    { nome: '_rels/.rels', dati: `<Relationships xmlns="${relPacchetto}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { nome: 'xl/workbook.xml', dati: `<workbook xmlns="${pagina}" xmlns:r="${rel}"><sheets><sheet name="Archivio" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { nome: 'xl/_rels/workbook.xml.rels', dati: `<Relationships xmlns="${relPacchetto}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>` },
    { nome: 'xl/styles.xml', dati: `<styleSheet xmlns="${pagina}">
      <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
      <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
      <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="4">
        <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
        <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
        <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
        <xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
      </cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
    </styleSheet>` },
    { nome: 'xl/worksheets/sheet1.xml', dati: `<worksheet xmlns="${pagina}"><cols><col min="1" max="1" width="15" customWidth="1"/><col min="2" max="2" width="56" customWidth="1"/><col min="3" max="4" width="16" customWidth="1"/></cols><sheetData>${dati.join('')}</sheetData><mergeCells count="${unioni.length}">${unioni.join('')}</mergeCells></worksheet>` },
  ].map(({ nome, dati }) => ({ nome, dati: xml + dati })))
}

module.exports = { creaArchivio }
