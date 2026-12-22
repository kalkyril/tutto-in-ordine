'use strict'
// Novità della 1.0.7 nell'app vera: data e luogo di nascita in Anagrafica e compilazione automatica dei documenti,
// campi tra doppie graffe con punteggiatura, scheda Intestazione riordinata, piè di pagina nelle pagine dopo la prima
// con l'intestazione solo sulla prima, preventivo e nota pro forma con le nuove voci.
// Avvio: sh scripts/run-smoke.sh <cartella> smoke-107
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
let sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function attach({ getWindow, db }) {
  const wc = getWindow().webContents
  sleep = require('./lib/attesa').adattiva(wc)
  const results = []
  const check = (name, cond, extra = '') => { results.push({ name, ok: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${cond ? '' : extra}`) }
  const js = (c) => wc.executeJavaScript(c, true)
  const clickText = (sel, text) => require('./smoke-ui').clickTextReady(js, sel, text)
  const out = process.env.SMOKE_OUT || path.join(os.tmpdir(), 'mngmnt-107'); fs.mkdirSync(out, { recursive: true })
  const shot = async (n) => { await sleep(400); wc.invalidate(); await js('Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))), new Promise((r) => setTimeout(() => r(true), 300))])'); await wc.capturePage(); await sleep(300); for (let i = 0; i < 3; i++) { try { fs.writeFileSync(path.join(out, n + '.png'), (await wc.capturePage()).toPNG()); return } catch { await sleep(500) } } }
  const setVal = (sel, v) => js(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; const proto = el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(el, ${JSON.stringify(String(v))}); el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true})); return true })()`)
  const attendi = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return v; await sleep(250) } }

  const scriviCampo = (label, v) => js(`(() => { const l=[...document.querySelectorAll('.modal .field > label')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(label)})); const el = l && l.parentElement.querySelector('select,input,textarea'); if(!el) return false; const proto = el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(el, ${JSON.stringify(String(v))}); el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true})); return true })()`)
  const valoreCampo = (label) => js(`(() => { const l=[...document.querySelectorAll('.modal .field > label')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(label)})); return l && l.parentElement.querySelector('select,input,textarea')?.value })()`)
  const overflow = () => js(`[...document.querySelectorAll('.content *, .modal *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > document.documentElement.clientWidth + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('.table-wrap,.editor-foglio') }).slice(0,4).map(e => e.className || e.tagName)`)
  const axe = async (nome) => {
    const src = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); await js(src + '; true')
    const v = await js(`axe.run(document, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } }).then(r => r.violations.map(v => v.id + ':' + v.nodes.length + ' ' + v.nodes.slice(0,2).map(n=>n.target.join(' ')).join(' | ')))`)
    check(`accessibilità (axe-core): ${nome}`, v.length === 0, JSON.stringify(v))
  }
  const pdfTesti = async (file) => {
    const { task, doc } = await require('../electron/pdf-strumenti').apriPdfjs(fs.readFileSync(file))
    const pagine = []
    for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i); const h = pg.view[3]; pagine.push((await pg.getTextContent()).items.filter((x) => x.str.trim()).map((x) => ({ t: x.str, y: Math.round(h - x.transform[5]) }))) }
    await task.destroy(); return pagine
  }

  wc.once('did-finish-load', async () => {
    try {
      await sleep(900)
      db.setSettings({ onboarding_fatto: true, profilo: 'avvocato', studio: { nome: 'Avv. Lara Ferrari', cap_citta: '41121 Modena', titolare: 'Avv. Lara Ferrari' } })
      const edil = db.save('anagrafica', { denominazione: 'Edilnova S.r.l.', ruolo: 'controparte', tipo: 'azienda' })
      await js('location.reload()'); await sleep(1500)

      // ---------- Anagrafica: data di nascita dal codice fiscale, luogo di nascita ----------
      await clickText('.nav-item', 'Anagrafica'); await sleep(600)
      await clickText('button', 'Nuovo contatto'); await sleep(600)
      await scriviCampo('Nome e cognome', 'Giulia Rinaldi'); await sleep(150)
      await scriviCampo('Codice fiscale', 'RNLGLI85M52B819X'); await sleep(300)
      check('genere proposto dal codice fiscale: «Donna»', await js(`[...document.querySelectorAll('.modal .segmented button')].find(b=>b.classList.contains('on') && ['Uomo','Donna','Non specificato'].includes(b.textContent))?.textContent`) === 'Donna')
      check('data di nascita ricavata dal codice fiscale, con la nota', await valoreCampo('Data di nascita') === '1985-08-12' && /Ricavata dal codice fiscale/.test(await js(`document.querySelector('.modal').innerText`)), await valoreCampo('Data di nascita'))
      await scriviCampo('Luogo di nascita', 'Carpi (MO)'); await scriviCampo('Indirizzo', 'Via Roma 1'); await scriviCampo('CAP', '41012'); await sleep(200)
      await shot('107-1-anagrafica-nascita')
      await axe('nuovo contatto con i dati di nascita')
      await clickText('.modal .btn-primary', 'Salva'); await sleep(900)
      const giulia = db.getDb().prepare("SELECT * FROM anagrafica WHERE denominazione='Giulia Rinaldi'").get()
      check('contatto salvato con luogo e data di nascita', giulia?.luogo_nascita === 'Carpi (MO)' && giulia?.data_nascita === '1985-08-12', JSON.stringify(giulia))
      const scheda = await js(`document.querySelector('.detail-pane')?.innerText || ''`)
      check('scheda del contatto: genere, data e luogo di nascita su righe separate', /Genere\s*Donna/.test(scheda) && /Data di nascita\s*12\/08\/1985/.test(scheda) && /Luogo di nascita\s*Carpi \(MO\)/.test(scheda), scheda.slice(0, 300))
      check('contatto salvato con il genere', db.getDb().prepare("SELECT sesso FROM anagrafica WHERE denominazione='Giulia Rinaldi'").get()?.sesso === 'F')
      // società: legale rappresentante al posto dei dati di nascita
      await clickText('button', 'Nuovo contatto'); await sleep(500)
      await js(`[...document.querySelectorAll('.modal .segmented button')].find(b=>b.textContent==='Società / Ente').click()`); await sleep(200)
      check('società: «Legale rappresentante», senza luogo e data di nascita', await js(`(() => { const t=document.querySelector('.modal').innerText; return /Legale rappresentante/.test(t) && !/Luogo di nascita/.test(t) })()`))
      await clickText('.modal .btn-ghost', 'Annulla'); await sleep(400)

      const pratica = db.save('pratiche', { numero: '2026/001', titolo: 'Rinaldi c. Edilnova', cliente_id: giulia.id, controparte_id: edil.id, autorita: 'Tribunale di Modena', stato: 'In corso', colore: '#ef4444', tipo: 'Civile' })
      await js('location.reload()'); await sleep(1500)
      await clickText('.nav-item', 'Anagrafica'); await sleep(600)
      await clickText('button', 'Nuovo contatto'); await sleep(500)
      await scriviCampo('Nome e cognome', 'Mario Rossi')
      await scriviCampo('Luogo di nascita', 'Roma (RM)')
      await scriviCampo('Data di nascita', '1980-01-01')
      await clickText('.modal .segmented button', 'Uomo')
      check('codice fiscale automatico dai dati di nascita', await attendi(async () => await valoreCampo('Codice fiscale') === 'RSSMRA80A01H501U'))
      await scriviCampo('Codice fiscale', 'RSSMRA80A01H50MM')
      await scriviCampo('Nome e cognome', 'Marco Verdi')
      check('la modifica manuale del codice resta dopo il cambio del nome', await valoreCampo('Codice fiscale') === 'RSSMRA80A01H50MM')
      await setVal('.modal select[aria-label="Pratica da collegare"]', String(pratica.id)); await sleep(200)
      await clickText('.modal .btn-primary', 'Salva'); await sleep(1000)
      const verdi = db.getDb().prepare("SELECT id FROM anagrafica WHERE denominazione='Marco Verdi'").get()
      const persone = JSON.parse(db.get('pratiche', pratica.id).persone || '[]')
      check('pratica scelta e «Salva» senza «Collega»: il contatto entra nella pratica che ha già un cliente', !!verdi && persone.some((x) => x.id === verdi.id && x.ruolo === 'cliente') && db.get('pratiche', pratica.id).cliente_id === giulia.id, JSON.stringify(persone))
      await clickText('.nav-item', 'Pratiche'); await sleep(600)
      await attendi(() => js(`!!document.querySelector('.pcard')`))
      await js(`[...document.querySelectorAll('.pcard')].find(c=>/Rinaldi/.test(c.textContent)).click()`); await sleep(700)
      await clickText('button', 'Modifica'); await sleep(600)
      check('pratica: «Altri contatti» e «Aggiungi contatti» al posto di «persone»', await js(`(() => { const t=document.querySelector('.modal').innerText; return /Altri contatti/.test(t) && /Aggiungi contatti/.test(t) && !/Altre persone|Aggiungi una persona/.test(t) })()`))
      await js(`[...document.querySelectorAll('.modal .field')].find(f=>f.querySelector('label')?.textContent==='Cliente').querySelector('button').click()`); await sleep(500)
      await js(`(() => { const ms=[...document.querySelectorAll('.modal')]; const m=ms[ms.length-1]; const l=[...m.querySelectorAll('.field > label')].find(x=>x.textContent.startsWith('Nome e cognome')); const i=l.parentElement.querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Anna Bianchi'); i.dispatchEvent(new Event('input',{bubbles:true})) })()`); await sleep(200)
      await js(`(() => { const ms=[...document.querySelectorAll('.modal')]; [...ms[ms.length-1].querySelectorAll('.btn-primary')].find(b=>b.textContent.trim()==='Salva').click() })()`); await sleep(1000)
      check('«+» accanto al cliente già scelto: il nuovo contatto si aggiunge agli altri contatti, il cliente resta', await js(`[...document.querySelectorAll('.modal .field')].find(f=>f.querySelector('label')?.textContent==='Cliente').querySelector('select option:checked')?.textContent`) === 'Giulia Rinaldi' && await js(`document.querySelectorAll('.modal .persona-riga').length`) === 2)
      await shot('107-6-altri-contatti')
      await clickText('.modal .btn-primary', 'Salva'); await sleep(900)
      // modello con campi scritti a mano, punteggiatura e un campo spezzato dal grassetto
      const corpo = '<p>Il/La sottoscritto/a {{destinatario.nome}}, nato/a a {{Luogo di nascita:}} il {{data di nascita}} (C.F. {{C.F.}}), R.G. {{n° R.G. (anno)}}, importo € {{importo <b>€</b>}}.</p>' + Array.from({ length: 70 }, (_, i) => `<p>Paragrafo ${i + 1} del documento lungo, per arrivare alla seconda e alla terza pagina con il piè di pagina in fondo.</p>`).join('')
      const base = (db.getSettings().modelli_documento || [])
      const modello = { id: 'mod-107', nome: 'Dichiarazione 107', tipo: 'Personalizzato', corpo, numeriPagina: true, mostraLuogoData: false, luogo: '', aggiornato: new Date().toISOString(), intestazioneSoloPrima: true,
        intestazione: [{ testo: 'STUDIO LEGALE FERRARI', dimensione: 'grande', grassetto: true, corsivo: false, allineamento: 'centro' }], footer: [{ testo: 'Via Emilia 1 · 41121 Modena · PIEDE107', dimensione: 'piccola', grassetto: false, corsivo: false, allineamento: 'centro' }], pagamento: [], logo: null, logoAltezza: 60, logoAllineamento: 'centro' }
      db.setSettings({ modelli_documento: [...base, modello] })
      await js('location.reload()'); await sleep(1500)

      // ---------- Documenti: scheda Intestazione ----------
      await clickText('.nav-item', 'Documenti'); await sleep(900)
      await attendi(() => js(`!!document.querySelector('.documenti-scelta select')`))
      await setVal('.documenti-scelta select', 'mod-107'); await sleep(800)
      await clickText('[role=tab]', 'Intestazione'); await sleep(600)
      const scelte = await js(`[...document.querySelectorAll('.testa-pagine [role=radio]')].map(b => b.getAttribute('aria-checked') + ':' + b.querySelector('b').textContent)`)
      check('Intestazione: «In ogni pagina» e «Solo nella prima pagina» come scelte con il disegno delle pagine', scelte.join('|') === 'false:In ogni pagina|true:Solo nella prima pagina' && await js(`document.querySelectorAll('.mini-pagine i').length === 4`), JSON.stringify(scelte))
      check('Intestazione: linea e copia dai documenti di vendita in posti distinti', await js(`!!document.querySelector('.testa-opzioni .testa-linea input') && /Usa quella dei documenti di vendita/.test(document.querySelector('.testa-copia .btn')?.textContent || '')`))
      check('Intestazione: nulla esce dai bordi', (await overflow()).length === 0, JSON.stringify(await overflow()))
      await shot('107-2-intestazione')
      await axe('scheda Intestazione')
      await js(`document.querySelector('.testa-pagine [role=radio]').click()`); await sleep(500)
      check('la scelta «In ogni pagina» si salva', (db.getSettings().modelli_documento || []).find((m) => m.id === 'mod-107')?.intestazioneSoloPrima === false)
      await js(`document.querySelectorAll('.testa-pagine [role=radio]')[1].click()`); await sleep(500)
      check('la scelta «Solo nella prima pagina» si salva', (db.getSettings().modelli_documento || []).find((m) => m.id === 'mod-107')?.intestazioneSoloPrima === true)

      // ---------- Crea documento: campi compilati dall'anagrafica, campi con punteggiatura, PDF con il piè su ogni pagina ----------
      await clickText('button', 'Crea documento'); await sleep(700)
      await scriviCampo('Pratica', String(pratica.id)); await sleep(600)
      const daScrivere = await js(`[...document.querySelectorAll('.crea-campi label')].map(l=>l.textContent)`)
      check('luogo e data di nascita e C.F. non vanno scritti a mano; restano i campi con punteggiatura', !daScrivere.some((l) => /nascita|C\.F\./i.test(l)) && daScrivere.some((l) => /n° R\.G\. \(anno\)/i.test(l)) && daScrivere.some((l) => /importo €/i.test(l)), JSON.stringify(daScrivere))
      await scriviCampo('N° R.G. (anno)', '1234/2026'); await scriviCampo('Importo €', '1.250,00'); await sleep(200)
      await js(`document.querySelector('.crea-formati input[value="pdf"]').click()`); await sleep(200)
      await shot('107-3-crea-documento')
      await js(`(() => { const c=[...document.querySelectorAll('.modal label.check')].find(l=>/Salva nella cartella/.test(l.textContent))?.querySelector('input'); if (c && c.checked) c.click() })()`); await sleep(200)
      await clickText('.modal .btn-primary', 'Crea e salva')
      const t1 = Date.now() - 1000
      const file = await attendi(() => fs.readdirSync(out).find((f) => /^Dichiarazione 107.*\.pdf$/.test(f) && fs.statSync(path.join(out, f)).mtimeMs > t1), 30000)
      check('PDF creato', !!file)
      if (file) {
        await sleep(600)
        const pagine = await pdfTesti(path.join(out, file))
        const tutto = pagine.map((p) => p.map((x) => x.t).join(' '))
        check('PDF: «La sottoscritta… nata», dati di nascita, C.F. e campi con punteggiatura compilati', /La sottoscritta Giulia Rinaldi, nata a Carpi \(MO\) il 12\/08\/1985 \(C\.F\. RNLGLI85M52B819X\), R\.G\. 1234\/2026, importo € 1\.250,00/.test(tutto[0]) && !/\{\{/.test(tutto.join(' ')), tutto[0].slice(0, 300))
        const piede = pagine.map((p) => p.find((x) => /PIEDE107/.test(x.t))?.y ?? -1), testa = pagine.map((p) => p.some((x) => /STUDIO LEGALE FERRARI/.test(x.t)))
        const primoTesto = pagine.slice(1).map((p) => Math.min(...p.filter((x) => /Paragrafo/.test(x.t)).map((x) => x.y)))
        check('PDF, intestazione solo sulla prima: più pagine, intestazione solo sulla prima', pagine.length >= 3 && testa[0] && !testa.slice(1).some(Boolean), JSON.stringify({ n: pagine.length, testa }))
        check('PDF: piè di pagina in fondo a ogni pagina, alla stessa altezza (non sale in cima)', piede.every((y) => y > 760) && Math.max(...piede) - Math.min(...piede) <= 2, JSON.stringify(piede))
        check('PDF: dalla seconda pagina il testo parte dopo il margine di 2,5 cm', primoTesto.every((y) => y >= 70 && y <= 90), JSON.stringify(primoTesto))
      }

      // ---------- Anteprima dei file della pratica: Word, Markdown, Excel… oltre a PDF e immagini ----------
      const cartellaFile = fs.mkdtempSync(path.join(os.tmpdir(), 'tio-107-file-'))
      const { genera } = require('../electron/documento')
      fs.writeFileSync(path.join(cartellaFile, 'Lettera al cliente.docx'), genera('docx', { titolo: 'Lettera', intestazione: [], footer: [], corpo: [{ tipo: 'h2', runs: [{ t: 'Oggetto: ANTEPRIMA107' }] }, { tipo: 'p', runs: [{ t: 'Testo della lettera.' }] }] }))
      fs.writeFileSync(path.join(cartellaFile, 'Appunti.md'), '# Appunti\n\n- prima voce\n- **seconda** voce\n')
      const docfile = require('../electron/docfile')
      const dDocx = docfile.collega(pratica.id, path.join(cartellaFile, 'Lettera al cliente.docx')), dMd = docfile.collega(pratica.id, path.join(cartellaFile, 'Appunti.md'))
      await js('location.reload()'); await sleep(1500)
      await clickText('.nav-item', 'Pratiche'); await sleep(600)
      await js(`[...document.querySelectorAll('.pcard')].find(c=>/Rinaldi/.test(c.textContent)).click()`); await sleep(700)
      await clickText('.tabs button', 'Documenti'); await sleep(900)
      await attendi(() => js(`!!document.querySelector('button[aria-label="Anteprima di Lettera al cliente.docx"]')`))
      check('pratica, Documenti: «Anteprima» anche per Word e Markdown', await js(`!!document.querySelector('button[aria-label="Anteprima di Lettera al cliente.docx"]') && !!document.querySelector('button[aria-label="Anteprima di Appunti.md"]')`))
      const { BrowserWindow } = require('electron')
      const finestraAnteprima = async (nome) => {
        await js(`document.querySelector('button[aria-label="Anteprima di ${nome}"]').click()`)
        const w = await attendi(() => BrowserWindow.getAllWindows().find((x) => x.getTitle() === `Anteprima · ${nome}`), 15000)
        if (!w) return ''
        await attendi(() => !w.webContents.isLoading(), 10000); await sleep(400)
        // la pagina non ha script (JavaScript spento): il testo si legge dal PDF della finestra
        const f = path.join(out, `107-anteprima-${nome.replace(/\W+/g, '-')}.pdf`)
        fs.writeFileSync(f, await w.webContents.printToPDF({}))
        const t = (await pdfTesti(f)).map((p) => p.map((x) => x.t).join(' ')).join(' ')
        try { fs.writeFileSync(path.join(out, `107-anteprima-${nome.replace(/\W+/g, '-')}.png`), (await w.webContents.capturePage()).toPNG()) } catch { /* schermata facoltativa */ }
        w.destroy(); return t
      }
      const tDocx = await finestraAnteprima('Lettera al cliente.docx')
      check('anteprima del Word: titolo e testo del documento', /Oggetto: ANTEPRIMA107/.test(tDocx) && /Testo della lettera/.test(tDocx), tDocx.slice(0, 200))
      const tMd = await finestraAnteprima('Appunti.md')
      check('anteprima del Markdown: titolo ed elenco', /Appunti/.test(tMd) && /seconda voce/.test(tMd) && !/\*\*/.test(tMd), tMd.slice(0, 200))
      void dDocx; void dMd

      // ---------- Preventivo con procedimento per nome ----------
      await clickText('.nav-item', 'Pagamenti'); await clickText('.tabs button', 'Parcelle'); await sleep(500)
      await clickText('button', 'Nuovo documento'); await sleep(2000)
      await js(`[...document.querySelectorAll('.modal .segmented button')].find(b=>b.textContent==='Preventivo').click()`); await sleep(400)
      await scriviCampo('Pratica', String(pratica.id)); await sleep(500)
      check('preventivo: dati dalla pratica (controparte e ufficio) e complessità media', await valoreCampo('Controparte') === 'Edilnova S.r.l.' && await valoreCampo('Ufficio giudiziario') === 'Tribunale di Modena' && await js(`[...document.querySelectorAll('.prev-avvocato .segmented button')].find(b=>b.classList.contains('on'))?.textContent`) === 'Media')
      check('Competenza: i procedimenti con il loro nome tra le voci', await js(`[...document.querySelectorAll('select[aria-label="Competenza"] optgroup')].some(g => /^Procedimenti · Cautelari/.test(g.label) && [...g.children].some(o => o.textContent === 'Sequestro conservativo (art. 671 c.p.c.)'))`))
      await setVal('select[aria-label="Competenza"]', 'p:Sequestro conservativo (art. 671 c.p.c.)'); await sleep(1200)
      check('«Sequestro conservativo» scelto: fasi dei procedimenti cautelari', await js(`document.querySelector('select[aria-label="Competenza"]').value`) === 'p:Sequestro conservativo (art. 671 c.p.c.)' && await js(`document.querySelectorAll('.fasi-site .fase-row').length`) >= 3, String(await js(`document.querySelectorAll('.fasi-site .fase-row').length`)))
      await scriviCampo('Descrizione del procedimento', 'Ricorso per sequestro conservativo'); await scriviCampo('Polizza RC professionale', 'Compagnia Prova, polizza n. 107')
      await js(`[...document.querySelectorAll('.prev-avvocato .segmented button')].find(b=>b.textContent==='Alta').click()`); await sleep(500)
      check('dati del preventivo dentro la loro colonna', await js(`(() => { const f=document.querySelector('.prev-avvocato').getBoundingClientRect(); return [...document.querySelectorAll('.prev-avvocato input, .prev-avvocato .segmented')].every(e => e.getBoundingClientRect().right <= f.right + 1) })()`))
      await shot('107-4-preventivo')
      check('preventivo: nulla esce dai bordi', (await overflow()).length === 0, JSON.stringify(await overflow()))
      await axe('preventivo dell’avvocato')
      await clickText('.modal button', 'Anteprima'); await sleep(1500)
      check('anteprima del preventivo pronta', await attendi(() => js(`!!document.querySelector('.anteprima-documento img')`)))
      await shot('107-5-anteprima-preventivo')
      await js(`[...[...document.querySelectorAll('.modal')].filter(m=>m.querySelector('.anteprima-documento')).at(-1).querySelectorAll('.modal-foot button')].find(b=>b.textContent.trim()==='Chiudi').click()`); await sleep(500)
      const t0 = Date.now() - 1000
      await clickText('.modal button', 'Salva PDF'); await sleep(800)
      // senza accessori (IVA e CPA) TIO chiede conferma: si prosegue
      await js(`(() => { const b=[...document.querySelectorAll('.modal button')].find(x=>/senza accessori/.test(x.textContent)); b?.click() })()`)
      const pdfPrev = await attendi(() => fs.readdirSync(out).find((f) => /^Preventivo.*\.pdf$/.test(f) && fs.statSync(path.join(out, f)).mtimeMs > t0), 30000)
      const testoPrev = pdfPrev ? (await sleep(600), (await pdfTesti(path.join(out, pdfPrev))).map((p) => p.map((x) => x.t).join(' ')).join(' ')) : ''
      check('PDF del preventivo: procedimento, controparte, complessità, polizza, informazioni e accettazione', /Sequestro conservativo/.test(testoPrev) && /Edilnova S\.r\.l\./.test(testoPrev) && /Grado di complessità\s*Alta/.test(testoPrev) && /Compagnia Prova, polizza n\. 107/.test(testoPrev) && /Per accettazione/.test(testoPrev), testoPrev.slice(0, 500))
      const salvato = db.getDb().prepare("SELECT * FROM parcelle WHERE tipo='preventivo' ORDER BY id DESC").get()
      const dati = JSON.parse(salvato?.dati_preventivo || '{}')
      check('preventivo salvato con i suoi dati e il procedimento nel calcolo', dati.complessita === 'alta' && dati.controparte === 'Edilnova S.r.l.' && JSON.parse(salvato?.calcolo || '{}').state?.competenza === 190 && /Sequestro conservativo/.test(salvato?.calcolo || ''), JSON.stringify(dati))
      check('la polizza resta nelle Impostazioni per i prossimi preventivi', db.getSettings().studio?.polizza === 'Compagnia Prova, polizza n. 107')

      await clickText('button', 'Nuovo documento')
      await clickText('.modal .segmented button', 'Nota pro forma')
      await scriviCampo('Cliente', 'locale')
      await scriviCampo('Nome e cognome', 'Cliente Occasionale')
      await scriviCampo('Indirizzo', 'Via Prova 107')
      await scriviCampo('Nome del file', 'Nota destinatario occasionale')
      const excel = path.join(out, 'Nota destinatario occasionale.xlsx')
      const primaExcel = Date.now() - 1000
      check('collegamento al calcolatore sotto Altre voci', await js(`document.querySelector('.card-section.altre')?.innerText.includes('Calcolatore online')`))
      await clickText('.modal button', 'Anteprima')
      await clickText('.modal button', 'Apri anteprima con zoom')
      await attendi(() => js(`!!document.querySelector('.anteprima-grande img')`))
      const larghezzaZoom = () => js(`document.querySelector('.anteprima-grande img').getBoundingClientRect().width`)
      const normale = await larghezzaZoom()
      await js(`document.querySelector('button[aria-label="Ingrandisci"]').click()`)
      check('zoom nota pro forma al 125%', await attendi(async () => await larghezzaZoom() > normale && await js(`document.querySelector('.anteprima-zoom').innerText.includes('125%')`)))
      await clickText('.anteprima-zoom button', 'Adatta')
      check('zoom riportato al 100%', await attendi(async () => Math.abs(await larghezzaZoom() - normale) < 1))
      await clickText('.modal:not([inert]) .modal-foot button', 'Chiudi')
      await clickText('.modal:not([inert]) .modal-foot button', 'Chiudi')
      await clickText('.modal button', 'Salva Excel')
      await attendi(async () => {
        await js(`[...document.querySelectorAll('.modal button')].find(b => /Salva Excel senza accessori/.test(b.textContent))?.click()`)
        return fs.existsSync(excel) && fs.statSync(excel).mtimeMs >= primaExcel
      })
      const xlsx = require('../electron/tabelle').leggiXlsx(fs.readFileSync(excel))
      check('Excel esportato con nome scelto, destinatario e totale', xlsx.righe.some(r => r.includes('Cliente Occasionale')) && xlsx.righe.some(r => r.includes('Netto da pagare')))
      const pf = db.getDb().prepare("SELECT * FROM parcelle WHERE destinatario_locale IS NOT NULL ORDER BY id DESC").get()
      check('destinatario presente solo nella nota', !pf.cliente_id && JSON.parse(pf.destinatario_locale).denominazione === 'Cliente Occasionale' && !db.list('anagrafica').some(a => a.denominazione === 'Cliente Occasionale'))
      const autore = (await require('pdf-lib').PDFDocument.load(fs.readFileSync(path.join(out, pdfPrev)))).getAuthor()
      check('autore del PDF uguale al titolare', autore === 'Avv. Lara Ferrari', autore)

      db.getDb().prepare("UPDATE parcelle SET stato = 'pagata', incassato = netto, data_pagamento = data WHERE id = ?").run(pf.id)
      const oreOrigine = db.save('ore', { pratica_id: pratica.id, data: pf.data, descrizione: 'Ore della nota originale', minuti: 30, parcella_id: pf.id })
      const aggiornata = new Promise(resolve => wc.once('did-finish-load', resolve))
      await js('location.reload()')
      await aggiornata
      await clickText('.nav-item', 'Pagamenti')
      await clickText('.tabs button', 'Parcelle')
      await clickText('tr', pf.numero)
      await js(`document.querySelector('[aria-label="Duplica come nuova bozza"]').click()`)
      const copia = '.parcella-editor:not([inert])[aria-label="Nuova nota pro forma"]'
      check('duplica la nota salvata in una bozza distinta e conserva il destinatario', await attendi(() => js(`!!document.querySelector(${JSON.stringify(copia)}) && [...document.querySelectorAll(${JSON.stringify(copia + ' input')})].some(el => el.value === 'Cliente Occasionale')`)))
      check('la bozza non viene creata nel database prima di salvare', db.getDb().prepare('SELECT count(*) AS n FROM parcelle WHERE destinatario_locale = ?').get(pf.destinatario_locale).n === 1)
      await js(`document.querySelector(${JSON.stringify(copia + ' button.avviso-export')}).click()`)
      check('preflight segnala la parte mancante dell’indirizzo', await attendi(() => js(`document.querySelector('[aria-label="Controllo prima dell’esportazione"]')?.innerText.includes('Indirizzo, CAP o città')`)))
      await clickText('.controllo-export button', 'Modifica indirizzo')
      check('il preflight porta al campo da completare', await attendi(() => js(`document.activeElement?.labels?.[0]?.textContent === 'CAP'`)))
      await setVal(copia + ' input[id$="cap"]', '41121')
      await setVal(copia + ' input[id$="citta"]', 'Modena')
      check('l’avviso si aggiorna dopo aver completato l’indirizzo', await attendi(() => js(`!document.querySelector(${JSON.stringify(copia + ' button.avviso-export')})`)))
      await setVal(copia + ' input[id$="cap"]', '')
      await setVal(copia + ' input[id$="citta"]', '')
      await clickText(copia + ' .modal-foot > .btn-primary', 'Salva')
      const nuova = await attendi(() => db.getDb().prepare('SELECT * FROM parcelle WHERE id > ? AND destinatario_locale IS NOT NULL ORDER BY id DESC').get(pf.id))
      check('copia con nuovo numero, voci e totale identici, senza incassi o collegamenti alle ore', nuova && nuova.numero !== pf.numero && nuova.stato === 'bozza'
        && !nuova.incassato && !nuova.data_pagamento && nuova.netto === pf.netto
        && JSON.stringify(db.getParcella(nuova.id).voci.map(({ descrizione, quantita, importo }) => [descrizione, quantita, importo])) === JSON.stringify(db.getParcella(pf.id).voci.map(({ descrizione, quantita, importo }) => [descrizione, quantita, importo]))
        && db.get('ore', oreOrigine.id).parcella_id === pf.id
        && db.get('parcelle', pf.id).stato === 'pagata')
      // la nota è nel database prima che la bozza si chiuda: su un computer lento «Chiudi» finirebbe sulla bozza e non sull'originale
      check('dopo «Salva» la bozza si chiude', await attendi(() => js(`!document.querySelector('.parcella-editor[aria-label="Nuova nota pro forma"]')`)))
      await clickText('.parcella-editor:not([inert]) .modal-foot button', 'Chiudi')

      await clickText('.nav-item', 'Panoramica')
      await clickText('.dashboard button', 'Guida completa di TIO')
      check('guida completa disponibile dalla Panoramica', fs.existsSync(await js(`window.mngmnt.invoke('app:guida')`)))
      db.save('todos', { pratica_id: pratica.id, titolo: 'Controllo indicatore', completata: 0 })
      const ricaricata = new Promise(resolve => wc.once('did-finish-load', resolve))
      await js('location.reload()')
      await ricaricata
      await clickText('.nav-item', 'Pratiche')
      await attendi(() => js(`!!document.querySelector('button[title="Elenco"]')`))
      await js(`document.querySelector('button[title="Elenco"]').click()`)
      check('vista elenco: titolo più largo del cliente, avviso a destra e vecchie colonne rimosse', await attendi(() => js(`(() => {
        const tab = document.querySelector('.elenco-pratiche')
        return !!tab && tab.querySelector('.col-titolo').offsetWidth > tab.querySelector('.col-cliente').offsetWidth &&
          !/Prossima scadenza|Compiti/.test(tab.tHead.innerText) && !!tab.querySelector('td:last-child button[aria-label*="Compiti aperti"]')
      })()`)))
      // ---------- Giro di tutte le sezioni a 1220×772: niente esce dai bordi, niente testo tagliato ----------
      await js(`document.querySelectorAll('.modal').forEach(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})))`); await sleep(500)
      const dim = getWindow().getSize(); getWindow().setContentSize(1220, 772); await sleep(700)
      const tagliati = () => js(`[...document.querySelectorAll('.content button, .content label, .content th, .content h1, .content h2, .content h3, .content .pill, .content .kpi span, .content .tabs button, .content .segmented button')].filter(e => { const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).textOverflow === 'ellipsis' || e.closest('.table-wrap')) return false; return e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible' }).slice(0, 4).map(e => (e.className || e.tagName) + ':' + e.textContent.trim().slice(0, 30))`)
      const voci = await js(`[...document.querySelectorAll('.nav-item')].map(b=>b.textContent.trim())`)
      for (const v of voci) {
        await clickText('.nav-item', v)
        await attendi(() => js(`document.querySelector('.nav-item.on')?.textContent.trim() === ${JSON.stringify(v)} && !!document.querySelector('.content h1')`)); await sleep(700)
        const schede = await js(`[...document.querySelectorAll('.content .tabs [role=tab], .content .tabs button')].map(b=>b.textContent.trim()).filter(Boolean)`)
        for (const sch of schede.length ? schede : ['']) {
          const scheda = `[...document.querySelectorAll('.content .tabs [role=tab], .content .tabs button')].find(b=>b.textContent.trim()===${JSON.stringify(sch)})`
          if (sch) { await js(`${scheda}?.click()`); await attendi(() => js(`(${scheda})?.getAttribute('aria-selected') === 'true' || (${scheda})?.classList.contains('on')`)); await sleep(600) }
          const o = await overflow(), t = await tagliati()
          check(`impaginazione: ${v}${sch ? ' › ' + sch : ''}`, o.length === 0 && t.length === 0, JSON.stringify({ fuori: o, tagliati: t }))
          await shot(`107-giro-${(v + (sch ? '-' + sch : '')).replace(/[^\p{L}\p{N}]+/gu, '-')}`)
        }
      }
      getWindow().setContentSize(dim[0], dim[1]); await sleep(300)
    } catch (e) { check('scenario senza eccezioni', false, e.stack) }
    const bad = results.filter((x) => !x.ok)
    console.log(`\nRISULTATO: ${results.length - bad.length}/${results.length} controlli superati`)
    setTimeout(() => process.exit(0), 300)
  })
  wc.on('console-message', (e) => { if (e.level === 'warning' || e.level === 'error') console.log('[renderer]', e.message) })
}
module.exports = { attach }
