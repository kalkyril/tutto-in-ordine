'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { test } = require('node:test')
const db = require('../electron/db')
const backup = require('../electron/backup')
const { creaArchivio } = require('../electron/archivio-xlsx')
const { leggiZip } = require('../electron/zip')

test('archivio XLSX: tre righe per pratica, celle unite, testo letterale e numeri', () => {
  const zip = leggiZip(creaArchivio([
    { numero: '2026/005', titolo: '=Titolo & <srl>', ore: 1.5, compenso: 125.55, descrizione: ' prima riga \r\nÈ la seconda _x000A_ ' },
    { numero: '2024/010', titolo: 'Pratica 2', ore: 0, compenso: 0, descrizione: '' },
  ]))
  const foglio = zip.leggi('xl/worksheets/sheet1.xml').toString()
  assert.deepEqual([...foglio.matchAll(/<row r="(\d+)"/g)].map(m => Number(m[1])), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual([...foglio.matchAll(/<mergeCell ref="([^"]+)"/g)].map(m => m[1]), ['A3:D3', 'A6:D6'])
  assert.match(foglio, /<row r="4"\/><row r="5"/)
  assert.match(foglio, /<c r="B2" s="2" t="inlineStr"><is><t xml:space="preserve">=Titolo &amp; &lt;srl&gt;/)
  assert.match(foglio, /<c r="C2" s="3"><v>1\.5<\/v>/)
  assert.match(foglio, /<c r="D2" s="3"><v>125\.55<\/v>/)
  assert.match(foglio, / prima riga \nÈ la seconda _x005F_x000A_ /)
  assert.match(zip.leggi('xl/workbook.xml').toString(), /name="Archivio"/)
  assert.throws(() => creaArchivio([{ numero: '2026/005', titolo: 'Test', ore: 0, compenso: 0, descrizione: 'a'.repeat(32768) }]), /2026\/005.*limite/)
})

test('schema 6 ripristinabile e raccolta di prompt lunghi inclusa nel backup', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tio-106-'))
  const dir = path.join(root, 'dati')
  try {
    db.open(dir)
    const contatto = db.save('anagrafica', { denominazione: 'Anna De Luca' })
    db.close()
    const vecchio = new DatabaseSync(path.join(dir, 'mngmnt.db'))
    vecchio.exec('DROP TABLE prompt; ALTER TABLE anagrafica DROP COLUMN nome; ALTER TABLE anagrafica DROP COLUMN cognome; PRAGMA user_version=6')
    vecchio.close()
    assert.equal(backup.inspect(dir).valido, true)
    db.open(dir)
    assert.equal(db.SCHEMA_VERSION, 7)
    assert.equal(db.get('anagrafica', contatto.id).denominazione, 'Anna De Luca')
    assert.equal(db.get('anagrafica', contatto.id).cognome, null)
    assert.equal(db.save('anagrafica', { id: contatto.id, nome: 'Anna', cognome: 'De Luca' }).cognome, 'De Luca')
    const corpo = '  Integra la descrizione.\n'.repeat(10000)
    for (let i = 0; i < 75; i++) db.save('prompt', { titolo: 'Prompt ' + i, corpo: i ? 'Testo' : corpo })
    assert.equal(db.list('prompt').length, 75)
    assert.throws(() => db.save('prompt', { titolo: 'Senza corpo', corpo: '   ' }), /corpo/)
    const copia = backup.run(root)
    const primo = db.list('prompt', {}, 'id ASC')[0]
    db.remove('prompt', primo.id)
    backup.restore(copia)
    assert.equal(db.get('prompt', primo.id).corpo, corpo)
  } finally {
    db.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
