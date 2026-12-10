'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { app, dialog } = require('electron')
const { leggiZip } = require('../electron/zip')
const { clickTextReady } = require('./smoke-ui')

function attach({ getWindow, db }) {
  const wc = getWindow().webContents
  const js = codice => wc.executeJavaScript(codice, true)
  const click = (sel, testo) => clickTextReady(js, sel, testo)
  const attendi = async condizione => {
    const scadenza = Date.now() + 15000
    while (!(await js(condizione))) {
      if (Date.now() >= scadenza) throw new Error('Attesa scaduta: ' + condizione)
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  const compila = (selettore, valore) => js(`(() => {
    const el = document.querySelector(${JSON.stringify(selettore)})
    if (!el) throw new Error('Campo non trovato')
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(String(valore))})
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })()`)
  const prossimoControllo = () => console.log('PASS ' + ['Prompter sotto Editor PDF, ordinamento naturale e paginazione', 'creazione e riapertura di un prompt lungo', 'ordine pratiche per cliente, titolo proposto senza controparte e scheda Descrizione', 'selezione tra più anni e file Excel con ore, compenso e descrizione', 'Anagrafica ordinabile per nome e per cognome'][superate++])
  let superate = 0

  wc.once('did-finish-load', async () => {
    const showSaveDialog = dialog.showSaveDialog
    try {
      db.setSettings({ onboarding_fatto: true, profilo: 'avvocato' })
      const anna = db.save('anagrafica', { denominazione: 'Anna Verdi', nome: 'Anna', cognome: 'Verdi' })
      const zeno = db.save('anagrafica', { denominazione: 'Zeno Ammannati' })
      const prima = db.save('pratiche', { numero: '2025/001', titolo: 'Zeta fascicolo', stato: 'In corso', cliente_id: anna.id, data_apertura: '2025-03-21', descrizione: 'Descrizione dal fascicolo <anno 2025>' })
      db.save('pratiche', { numero: '2024/010', titolo: 'Alfa fascicolo', stato: 'In corso', cliente_id: zeno.id, data_apertura: '2024-04-17', preferita: 1 })
      db.save('pratiche', { numero: '2025/002', titolo: 'Non esportare', stato: 'In corso', data_apertura: '2025-09-01' })
      for (let i = 1; i <= 30; i++) db.save('pratiche', { numero: '2023/' + i, titolo: 'Pratica ' + i + ' ' + 'A'.repeat(100), stato: 'Archiviata', data_apertura: '2023-05-01' })
      db.save('ore', { pratica_id: prima.id, data: '2025-03-21', minuti: 90, tariffa_oraria: 100, descrizione: 'Studio' })
      db.save('ore', { pratica_id: prima.id, data: '2025-03-22', minuti: 0, tariffa_totale: 40, descrizione: 'Deposito' })
      db.save('note', { pratica_id: prima.id, testo: 'Appunto del diario' })
      for (let i = 70; i > 0; i--) db.save('prompt', { titolo: 'Prompt ' + i, descrizione: 'Esempio ' + i, corpo: 'Testo' })
      const arrivo = new Promise(resolve => wc.once('did-finish-load', resolve))
      wc.reload()
      await arrivo
      const out = path.join(db.getDataDir(), 'archivio.xlsx')
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: out })

      await click('.nav-item', 'Prompter')
      await attendi("document.querySelector('.list-pane .contact b')?.textContent === 'Prompt 1'")
      assert.equal(await js("document.querySelector('.nav-item[aria-current=page]').previousElementSibling.innerText.trim()"), 'Editor PDF')
      const dimensioni = getWindow().getSize()
      getWindow().setSize(980, 640)
      await attendi(`(() => {
        const lista = document.querySelector('.nav-list')
        const bordo = lista.getBoundingClientRect().bottom
        return innerHeight <= 640 && [...lista.querySelectorAll('.nav-item')].every(voce => voce.getBoundingClientRect().bottom <= bordo + 1)
      })()`)
      wc.setZoomFactor(1.25)
      await attendi(`(() => {
        const lista = document.querySelector('.nav-list').getBoundingClientRect()
        const attiva = document.querySelector('.nav-list [aria-current=page]').getBoundingClientRect()
        const pagine = document.querySelector('.prompter-page .pagination').getBoundingClientRect()
        return innerWidth < 900 && attiva.top >= lista.top - 1 && attiva.bottom <= lista.bottom + 1 && pagine.bottom <= innerHeight
      })()`)
      wc.setZoomFactor(1)
      getWindow().setSize(...dimensioni)
      assert.equal(await js("document.querySelectorAll('.list-pane .contact b')[9].textContent"), 'Prompt 10')
      await click('.pagination button', 'Successiva')
      await attendi("document.querySelector('.list-pane .contact b')?.textContent === 'Prompt 61'")
      prossimoControllo()

      const corpo = '  Riga lunga è & < >\n'.repeat(7500)
      await click('.page-head button', 'Nuovo prompt')
      await compila('.modal input', 'Voce di prova')
      await compila('.modal textarea', 'Descrizione del prompt')
      await compila('.modal textarea[spellcheck=false]', corpo)
      getWindow().setSize(980, 640)
      wc.setZoomFactor(1.25)
      await attendi(`(() => {
        const corpo = document.querySelector('.prompter-corpo').getBoundingClientRect()
        const dialogo = document.querySelector('.prompter-dialog').getBoundingClientRect()
        const salva = document.querySelector('.prompter-dialog .btn-primary').getBoundingClientRect()
        return innerWidth < 900 && corpo.width >= dialogo.width * 0.85 && corpo.bottom <= salva.top && salva.bottom <= innerHeight
      })()`)
      wc.setZoomFactor(1)
      getWindow().setSize(...dimensioni)
      await click('.modal .btn-primary', 'Salva')
      await attendi("!document.querySelector('.modal')")
      await compila('input[aria-label="Cerca prompt"]', 'Voce di prova')
      await click('.list-pane .contact', 'Voce di prova')
      await attendi("!!document.querySelector('.modal textarea[spellcheck=false]')")
      assert.equal(await js("document.querySelector('.modal textarea[spellcheck=false]').value"), corpo)
      await click('.modal button', 'Annulla')
      prossimoControllo()

      await click('.nav-item', 'Pratiche')
      await attendi("!!document.querySelector('select[aria-label=Ordina]')")
      await compila('select[aria-label=Ordina]', 'titolo')
      await attendi("!!document.querySelector('.pcard h2')")
      assert.deepEqual(await js("[...document.querySelectorAll('.pcard h2')].map(x=>x.textContent)"), ['Zeta fascicolo', 'Non esportare', 'Alfa fascicolo'])
      await click('.page-head button', 'Nuova pratica')
      const campo = etichetta => `[...document.querySelectorAll('.modal .field')].find(x=>x.querySelector('label')?.textContent.trim()===${JSON.stringify(etichetta)})`
      await js(`(() => {
        const sel = (${campo('Cliente')}).querySelector('select')
        sel.value = ${anna.id}
        sel.dispatchEvent(new Event('change', { bubbles: true }))
      })()`)
      await attendi(`(${campo('Titolo *')}).querySelector('input').value.startsWith('Anna Verdi - ')`)
      await js("document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true}))")
      await require('./smoke-ui').discardAfterEscape(js)
      await click('.pcard h2', 'Zeta fascicolo')
      await click('.tabs button', 'Descrizione')
      await attendi("document.querySelector('.note .prewrap')?.textContent === 'Appunto del diario'")
      prossimoControllo()

      await click('.nav-item', 'Pratiche')
      await click('.page-head button', 'Nuovo archivio')
      await compila('.modal select', '2023')
      getWindow().setSize(980, 640)
      wc.setZoomFactor(1.25)
      await attendi(`(() => {
        const risultati = document.querySelector('.archivio-risultati')
        const pagine = document.querySelector('.archivio-dialog .pagination')
        const esporta = document.querySelector('.archivio-dialog .btn-primary').getBoundingClientRect()
        return innerWidth < 900 && risultati && pagine && risultati.scrollWidth <= risultati.clientWidth + 1 &&
          risultati.scrollHeight > risultati.clientHeight && pagine.getBoundingClientRect().bottom <= esporta.top &&
          esporta.bottom <= innerHeight
      })()`)
      wc.setZoomFactor(1)
      getWindow().setSize(...dimensioni)
      await compila('.modal select', '2025')
      await compila('.modal input[type=date]:last-of-type', '2025-01-01')
      const selezionaAnno = () => js("document.querySelector('.modal .row > label input[type=checkbox]').click()")
      await js("(() => {const e=document.querySelectorAll('.modal input[type=date]')[1]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'2025-06-30'); e.dispatchEvent(new Event('input',{bubbles:true}))})()")
      await attendi("document.querySelectorAll('.modal tbody tr').length === 1")
      await selezionaAnno()
      await compila('.modal select', '2024')
      await js("for(const e of document.querySelectorAll('.modal input[type=date]')) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,''); e.dispatchEvent(new Event('input',{bubbles:true})) }")
      await attendi("document.querySelectorAll('.modal tbody tr').length === 1 && document.querySelector('.modal tbody').textContent.includes('2024/010')")
      await selezionaAnno()
      await attendi("document.querySelector('.modal [role=status]')?.textContent === 'In archivio 2'")
      await click('.modal .btn-primary', 'Crea nuovo archivio')
      await attendi("!document.querySelector('.modal')")
      const foglio = leggiZip(fs.readFileSync(out)).leggi('xl/worksheets/sheet1.xml').toString()
      assert.match(foglio, /2025\/001.+Zeta fascicolo.+<v>1\.5<\/v>.+<v>190<\/v>/)
      assert.match(foglio, /Descrizione dal fascicolo &lt;anno 2025&gt;\n\nAppunto del diario/)
      assert.ok(foglio.indexOf('2025/001') < foglio.indexOf('2024/010') && !foglio.includes('2025/002'))
      prossimoControllo()

      await click('.nav-item', 'Anagrafica')
      await attendi("document.querySelector('.list-pane .contact b')?.textContent === 'Anna Verdi'")
      await compila('select[aria-label="Ordina anagrafica"]', 'cognome')
      await attendi("document.querySelector('.list-pane .contact b')?.textContent === 'Ammannati Zeno'")
      prossimoControllo()
      console.log(`RISULTATO: ${superate}/5 controlli superati`)
      app.exit(0)
    } catch (error) {
      console.error('FAIL ' + (error.stack || error))
      app.exit(1)
    } finally { dialog.showSaveDialog = showSaveDialog }
  })
}

module.exports = { attach }
