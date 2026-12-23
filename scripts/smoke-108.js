'use strict'
// Novità della 1.0.8 nell'app vera: viste dell'anagrafica e ricerca dal nome della pratica, modulo del contatto, riquadri
// con la «i» nei documenti della pratica, anteprima di .doc e .p7m, elenco delle voci di Anonimizza, testi del Backup a
// tutta larghezza. Avvio: sh scripts/run-smoke.sh <cartella> smoke-108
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
  const out = process.env.SMOKE_OUT || path.join(os.tmpdir(), 'mngmnt-108'); fs.mkdirSync(out, { recursive: true })
  const shot = async (n) => { await sleep(400); wc.invalidate(); await wc.capturePage(); await sleep(300); fs.writeFileSync(path.join(out, `${n}.png`), (await wc.capturePage()).toPNG()) }
  const setVal = (sel, v) => js(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; const proto = el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(v)}); el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true})); return true })()`)
  const attendi = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return v; await sleep(250) } }
  const fuori = () => js(`[...document.querySelectorAll('.content *, .modal *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > document.documentElement.clientWidth + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('.table-wrap,.kanban') }).slice(0,4).map(e=>e.className||e.tagName)`)
  const axe = async (nome) => {
    await js(fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8') + '; true')
    const v = await js(`axe.run(document, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } }).then(r => r.violations.map(v => v.id + ':' + v.nodes.length + ' ' + v.nodes.slice(0,2).map(n=>n.target.join(' ')).join(' | ')))`)
    check(`accessibilità (axe-core): ${nome}`, v.length === 0, JSON.stringify(v))
  }
  const vista = (t) => js(`document.querySelector('.content button[title=${JSON.stringify(t)}]')?.click()`)
  const riq = (sel) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && { x: r.x, y: r.y, w: r.width, h: r.height } })()`)

  wc.once('did-finish-load', async () => {
    try {
      await sleep(900)
      db.setSettings({ onboarding_fatto: true, profilo: 'avvocato', studio: { nome: 'Avv. Lara Ferrari', cap_citta: '41121 Modena', titolare: 'Avv. Lara Ferrari' } })
      const giulia = db.save('anagrafica', { denominazione: 'Giulia Rinaldi', ruolo: 'cliente', tipo: 'persona', citta: 'Carpi', email: 'giulia@example.com', telefono: '333 1234567' })
      const edil = db.save('anagrafica', { denominazione: 'Edilnova S.r.l.', ruolo: 'controparte', tipo: 'azienda' })
      db.save('anagrafica', { denominazione: 'Marco Neri', ruolo: 'cliente', tipo: 'persona' })
      const pratica = db.save('pratiche', { numero: '2026/001', titolo: 'Eredità Bonacini', cliente_id: giulia.id, controparte_id: edil.id, stato: 'In corso', colore: '#ef4444', tipo: 'Civile' })
      await js('location.reload()'); await sleep(1500)

      // ---------- Anagrafica ----------
      await clickText('.nav-item', 'Anagrafica'); await sleep(600)
      const contenuto = () => js(`document.querySelector('.content').innerText`)
      for (const [t, n] of [['Schede', 'schede'], ['Elenco', 'elenco'], ['Per ruolo', 'ruoli']]) {
        await vista(t); await sleep(500); const x = await contenuto()
        check(`anagrafica, vista «${t}»: tutti i contatti, nulla fuori dai bordi`, /Giulia Rinaldi/.test(x) && /Edilnova/.test(x) && /Marco Neri/.test(x) && !(await fuori()).length, JSON.stringify(await fuori()) + x.slice(0, 200))
        await shot(`108-1-anagrafica-${n}`); await axe(`anagrafica, ${t}`)
      }
      await js(`[...document.querySelectorAll('.kcard.contatto')].find(c=>/Giulia/.test(c.textContent)).click()`); await sleep(500)
      check('un clic sul contatto apre il dettaglio, con le sue pratiche', /Eredità Bonacini/.test(await js(`document.querySelector('.modal')?.innerText || ''`)))
      await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(400)
      await js('location.reload()'); await sleep(1500); await clickText('.nav-item', 'Anagrafica'); await sleep(500)
      check('la vista scelta resta alla riapertura', await js(`!!document.querySelector('.kcard.contatto')`))
      await vista('Elenco'); await sleep(300)
      await setVal('.content .search-box input', 'bonacini'); await sleep(600)
      const trovati = await contenuto()
      check('ricerca dal nome della pratica: cliente e controparte, non gli altri', /Giulia Rinaldi/.test(trovati) && /Edilnova/.test(trovati) && !/Marco Neri/.test(trovati), trovati.slice(0, 300))
      await setVal('.content .search-box input', ''); await vista('Rubrica con dettaglio'); await sleep(300)
      await clickText('button', 'Nuovo contatto'); await sleep(600)
      const largo = await js(`[...document.querySelectorAll('.riga-luogo input')].map(i=>i.getBoundingClientRect().width)`)
      check('CAP stretto, città larga', largo.length === 3 && largo[1] > largo[0] * 3, JSON.stringify(largo))
      const gen = await js(`(() => { const a=document.querySelector('.riga-genere-nome'), b=[...document.querySelectorAll('.riga-genere button')][0]; const ra=a.getBoundingClientRect(), rb=b.getBoundingClientRect(); return { dy: Math.abs((ra.top+ra.height/2)-(rb.top+rb.height/2)), fa: getComputedStyle(a).fontSize, fb: getComputedStyle(b).fontSize } })()`)
      check('«Genere» allineato alle scelte e della stessa dimensione', gen.dy < 2 && gen.fa === gen.fb, JSON.stringify(gen))
      await js(`document.querySelector('.riga-luogo').scrollIntoView({block:'center'})`); await shot('108-2-contatto'); await axe('nuovo contatto')
      await clickText('.modal .btn-ghost', 'Annulla'); await sleep(400)

      // ---------- Documenti della pratica ----------
      const cart = fs.mkdtempSync(path.join(os.tmpdir(), 'tio-108-file-'))
      fs.copyFileSync(path.join(__dirname, 'fixtures/anteprima/lettera.doc'), path.join(cart, 'Lettera.doc')); fs.writeFileSync(path.join(cart, 'dati.bin'), Buffer.from([0, 1, 2, 3]))
      const docfile = require('../electron/docfile'); docfile.collega(pratica.id, path.join(cart, 'Lettera.doc')); docfile.collega(pratica.id, path.join(cart, 'dati.bin'))
      await js('location.reload()'); await sleep(1500)
      await clickText('.nav-item', 'Pratiche'); await sleep(600)
      await js(`[...document.querySelectorAll('.pcard')].find(c=>/Bonacini/.test(c.textContent)).click()`); await sleep(700)
      await clickText('.tabs button', 'Documenti'); await sleep(900)
      const righe = await js(`[...document.querySelectorAll('.doc-cartella')].map(r=>r.innerText.replace(/\\s+/g,' ').trim())`)
      check('testi brevi per cartella e provider', righe[0].startsWith('Nessuna cartella impostata Scegli cartella') && /^Provider esterno Collega cartella$/.test(righe[1]), JSON.stringify(righe))
      const p = await riq('.doc-cartella:nth-of-type(2) .info-icona') || await js(`(() => { const r=[...document.querySelectorAll('.info-icona')].at(-1).getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height} })()`)
      wc.sendInputEvent({ type: 'mouseMove', x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h / 2) }); await sleep(500)
      check('passando sulla «i» compare la spiegazione', await attendi(() => js(`!!document.querySelector('.info-box') && document.querySelector('.info-box').innerText.length > 30`), 4000))
      await shot('108-3-documenti-info'); await axe('documenti della pratica')
      wc.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 }); await sleep(600)
      check('allontanando il cursore la spiegazione sparisce', !(await js(`!!document.querySelector('.info-box')`)))
      const { BrowserWindow } = require('electron')
      await js(`document.querySelector('button[aria-label="Anteprima di Lettera.doc"]').click()`)
      const w = await attendi(() => BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'Anteprima · Lettera.doc'))
      if (w) { await attendi(() => !w.webContents.isLoading()); await sleep(400); fs.writeFileSync(path.join(out, '108-4-anteprima-doc.png'), (await w.webContents.capturePage()).toPNG()); w.destroy() }
      check('anteprima di un .doc', !!w)
      await js(`document.querySelector('button[aria-label="Anteprima di dati.bin"]').click()`)
      check('file che non si può mostrare: messaggio chiaro', await attendi(() => js(`/Anteprima non disponibile/.test(document.body.innerText)`), 5000))

      // ---------- Anonimizza ----------
      await clickText('.nav-item', 'Anonimizza'); await sleep(500)
      await setVal('.anon-incolla textarea', 'Il sig. Mario Rossi, nato a Carpi (MO) il 12/06/1985, residente in Via Roma 3, chiede a Edilnova S.r.l. € 1.200,00 entro il 3 marzo 2026. Rossi è difeso dall’avv. Paola Verdi (tel. 059 123456). Contratto della durata di 4 anni.'); await sleep(200)
      await clickText('.anon-incolla .btn-primary', 'Anonimizza'); await sleep(900)
      const pii = () => js(`[...document.querySelectorAll('.anon-testo .pii')].map(b=>b.textContent)`)
      const spunta = (t) => js(`(() => { const i=[...document.querySelectorAll('.anon-voci input[type=checkbox]')].find(x=>x.getAttribute('aria-label')===${JSON.stringify(t)}); i?.click(); return !!i })()`)
      check('elenco delle voci trovate, con le forme della stessa persona', /anche: Rossi/.test(await js(`document.querySelector('.anon-voci').innerText`)) && !(await pii()).includes('di 4 anni'), await js(`document.querySelector('.anon-voci')?.innerText`))
      await shot('108-5-anonimizza-voci'); await axe('Anonimizza, elenco delle voci')
      check('Anonimizza: nulla fuori dai bordi', !(await fuori()).length, JSON.stringify(await fuori()))
      await spunta('Anonimizza Mario Rossi'); await sleep(500)
      check('voce senza spunta: in chiaro in ogni forma, ma ancora in elenco', !(await pii()).some((x) => /Rossi/.test(x)) && (await pii()).includes('Paola Verdi') && await js(`!!document.querySelector('.anon-voci li.in-chiaro')`), JSON.stringify(await pii()))
      const gruppo = await js(`(() => { const g=[...document.querySelectorAll('.anon-gruppo')].find(x=>/Paola Verdi/.test(x.innerText)); return { nome: g.getAttribute('aria-label'), meta: g.querySelector('input').indeterminate } })()`)
      check('categoria scelta in parte: casella intermedia', gruppo.meta, JSON.stringify(gruppo))
      await clickText('.anon-voci-barra button', 'Nessuna'); await sleep(500)
      check('«Nessuna»: tutto in chiaro', (await pii()).length === 0)
      await spunta('Anonimizza Mario Rossi'); await sleep(500)
      check('spuntata una sola voce: solo quella', JSON.stringify(await pii()) === '["Mario Rossi","Rossi"]', JSON.stringify(await pii()))
      await clickText('.anon-voci-barra button', 'Tutte'); await sleep(500)
      check('«Tutte»: di nuovo tutto anonimizzato', (await pii()).length >= 9, JSON.stringify(await pii()))
      await js(`[...document.querySelectorAll('.anon-gruppo li button')].find(b=>/Paola Verdi/.test(b.textContent)).click()`); await sleep(500)
      // l'evidenziazione arriva dopo due fotogrammi: con la finestra di prova coperta il sistema li rallenta
      check('un clic sulla voce la mostra nel testo', await attendi(() => js(`document.querySelector('.pii.trovato')?.textContent === 'Paola Verdi'`), 8000))
      await js(`[...document.querySelectorAll('.anon-testo .pii')].find(b=>b.textContent==='Paola Verdi').click()`); await sleep(300)
      await setVal('.anon-pop-tag select', 'ORG'); await sleep(500)
      check('categoria corretta dal testo', /SOCIETA/.test(await js(`[...document.querySelectorAll('.anon-testo .pii')].find(b=>b.textContent==='Paola Verdi').dataset.ph`)))

      // ---------- Backup ----------
      await clickText('.nav-item', 'Impostazioni'); await sleep(600)
      await js(`[...document.querySelectorAll('.content button, .content a')].find(b=>/^Backup e sicurezza/.test(b.textContent.trim()))?.click()`); await sleep(700)
      await js(`document.querySelectorAll('details.settings-help').forEach(d=>{ d.open = true })`); await sleep(300)
      const b = await js(`[...document.querySelectorAll('details.settings-help')].map(d => ({ d: d.clientWidth, i: d.querySelector(':scope > div')?.getBoundingClientRect().width }))`)
      check('Backup: gli approfondimenti usano tutta la larghezza', b.length > 0 && b.every((x) => x.i > x.d * 0.9), JSON.stringify(b))
      await shot('108-6-backup')
    } catch (e) { check('scenario senza eccezioni', false, e.stack) }
    const bad = results.filter((x) => !x.ok)
    console.log(`\nRISULTATO: ${results.length - bad.length}/${results.length} controlli superati`)
    setTimeout(() => process.exit(0), 300)
  })
  wc.on('console-message', (e) => { if (e.level === 'warning' || e.level === 'error') console.log('[renderer]', e.message) })
}
module.exports = { attach }
