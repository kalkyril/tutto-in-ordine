// Novità 1.0.7 fuori dall'interfaccia: campi tra doppie graffe con punteggiatura e spezzati dalla formattazione, dati di
// nascita in anagrafica e nei documenti (anche con i nomi liberi dei modelli già scritti), data di nascita dal codice
// fiscale, procedimenti con il loro nome collegati alle tabelle del D.M. 55/2014, preventivo dell'avvocato, intestazione
// solo sulla prima pagina con il piè di pagina su tutte (PDF e Word), campi dei modelli Word con punteggiatura.
import { build } from 'vite'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'tio-107-'))
await build({ configFile: false, logLevel: 'silent', build: { lib: { entry: { documento: 'src/lib/documento.ts', genere: 'src/lib/genere.ts', cf: 'src/lib/codice-fiscale.ts', calcoloCf: 'src/lib/calcolo-cf.ts', rubrica: 'src/lib/ordinamenti.ts', procedimenti: 'src/lib/procedimenti.ts', preventivo: 'src/lib/preventivo.ts', print: 'src/lib/print.ts' }, formats: ['es'], fileName: (_f, n) => `${n}.mjs` }, outDir: out, emptyOutDir: false, minify: false } })
const imp = (n) => import(pathToFileURL(path.join(out, `${n}.mjs`)).href)
const d = await imp('documento'), gen = await imp('genere'), cf = await imp('cf'), pr = await imp('procedimenti'), pv = await imp('preventivo'), print = await imp('print')
let n = 0
const ok = (t) => console.log(`ok ${++n} - ${t}`)
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tio-107-db-'))

try {
  // ---------- campi con punteggiatura
  const v = { 'n° R.G. (anno)': '1234/2026', 'importo €': '1.250,00', 'data: inizio': '1° marzo', 'nome/cognome': 'Rossi', 'a, b; c!': 'x' }
  assert.equal(d.compila('R.G. {{n° R.G. (anno)}} – € {{ importo € }} dal {{data: inizio}} {{nome/cognome}} {{a, b; c!}}', v), 'R.G. 1234/2026 – € 1.250,00 dal 1° marzo Rossi x')
  assert.equal(d.compila('{{n° R.G.  (anno)}}', v), '1234/2026', 'spazi non divisibili e doppi')
  assert.equal(d.compila('{{manca!}}', v), '{{manca!}}'); assert.equal(d.compila('{{manca!}}', v, true), '<mark>{{manca!}}</mark>')
  assert.equal(d.compila('{{a{b}}', {}), '{{a{b}}', 'le graffe non fanno parte del nome')
  assert.ok(d.nomeCampoValido('n° R.G. (anno)') && d.nomeCampoValido('importo €') && d.nomeCampoValido('data: inizio'))
  assert.ok(!d.nomeCampoValido('a{b') && !d.nomeCampoValido('  ') && !d.nomeCampoValido('x'.repeat(81)))
  ok('campi tra doppie graffe con punteggiatura e simboli; spazi normalizzati; graffe escluse')

  // un campo spezzato dalla formattazione (parte in grassetto, colore diverso) si compila lo stesso
  const runs = d.compilaRuns([{ t: 'Entro {{n.' }, { t: 'gior', b: true }, { t: 'ni}} giorni, R.G. {{n° ' }, { t: 'R.G. (anno)}}', i: true }], { 'n.giorni': '30', ...v })
  assert.equal(runs.map((r) => r.t).join(''), 'Entro 30 giorni, R.G. 1234/2026')
  assert.ok(!runs.some((r) => r.m))
  const mancante = d.compilaRuns([{ t: 'x {{non ' }, { t: 'c’è}} y', b: true }], {})
  assert.equal(mancante.map((r) => r.t).join(''), 'x {{non c’è}} y'); assert.ok(mancante.some((r) => r.m && r.t === '{{non c’è}}'))
  const m0 = d.nuovoModello({ profilo: 'avvocato', studio: {}, etichette: { pratica: 'Pratica' } }, 'Lettera')
  assert.deepEqual(d.campiUsati({ ...m0, corpo: '<p>Entro {{n.<b>giorni</b>}} – {{importo&nbsp;&amp;&nbsp;spese}}</p>', intestazione: [], footer: [] }), ['n.giorni', 'importo & spese'])
  ok('campo spezzato da grassetto o corsivo: compilato con la formattazione del primo pezzo; mancante segnato per intero; nomi letti dall’HTML')

  // ---------- data di nascita e sesso dal codice fiscale
  const oggi = new Date(2026, 11, 4)
  assert.deepEqual(cf.datiDaCodiceFiscale('NREPLA75C01F257K', oggi), { data: '1975-03-01', sesso: 'M' })
  assert.deepEqual(cf.datiDaCodiceFiscale('rnl gli 85m52 b819x', oggi), { data: '1985-08-12', sesso: 'F' })
  assert.deepEqual(cf.datiDaCodiceFiscale('RSSMRAULALMF257B', oggi), { data: '1980-01-01', sesso: 'M' }, 'omocodia')
  assert.deepEqual(cf.datiDaCodiceFiscale('BNCLRA10A41F257Z', oggi), { data: '2010-01-01', sesso: 'F' })
  assert.equal(cf.datiDaCodiceFiscale('RSSMRA80A32F257B', oggi), null, '32 gennaio')
  assert.equal(cf.datiDaCodiceFiscale('12345678901', oggi), null); assert.equal(cf.datiDaCodiceFiscale('', oggi), null)
  ok('codice fiscale: data di nascita e sesso, omocodia e secolo; codici non validi ignorati')

  const { calcolaCodiceFiscale: calcola } = await imp('calcoloCf')
  assert.equal(calcola('Mario', 'Rossi', '1980-01-01', 'Roma (RM)', 'M'), 'RSSMRA80A01H501U')
  assert.equal(calcola('Mario', 'Rossi', '1980-01-01', 'Roma (MI)', 'M'), '')
  assert.equal(calcola('Alessandra', 'De Luca', '1984-02-29', 'Francia', 'F').slice(0, 15), 'DLCLSN84B69Z110')
  assert.equal(calcola('Alessandra', 'De Luca', '1983-02-29', 'Francia', 'F'), '')
  assert.equal(calcola('Li', 'Li', '1970-01-01', 'Abano Terme', 'M').slice(0, 6), 'LIXLIX')
  assert.equal(calcola('Li', 'Li', '1910-01-01', 'Abano', 'M').slice(11, 15), 'A001')
  assert.equal(calcola('Li', 'Li', '1970-01-01', 'Abano', 'M'), '')
  assert.equal(calcola('Mario', 'Rossi', '1980-01-01', 'Roma', ''), '')
  const { nomeInColonna } = await imp('rubrica')
  const contatto = { tipo: 'persona', denominazione: 'Anna Maria De Luca', cognome: 'De Luca', titolo: 'Ing.' }
  assert.equal(nomeInColonna(contatto, 'cognome'), 'De Luca Anna Maria')
  assert.equal(nomeInColonna(contatto, 'nome'), 'Anna Maria De Luca')
  assert.equal(nomeInColonna({ tipo: 'azienda', denominazione: 'Studio Rossi' }, 'cognome'), 'Studio Rossi')
  ok('codice fiscale ordinario, Stato estero, comune storico, date invalide e rubrica con cognomi composti')

  // ---------- dati di nascita nei documenti, anche con i nomi liberi dei modelli già scritti
  const settings = { profilo: 'avvocato', studio: { nome: 'Studio', cap_citta: '41121 Modena', titolare: 'Avv. Lara Ferrari' }, etichette: { pratica: 'Pratica', rg: 'R.G.', autorita: 'Autorità', giudice: 'Giudice', controparte: 'Controparte' } }
  const giulia = { id: 1, tipo: 'persona', ruolo: 'cliente', denominazione: 'Giulia Rinaldi', codice_fiscale: 'RNLGLI85M52B819X', luogo_nascita: 'Carpi (MO)', data_nascita: '1985-08-12', indirizzo: 'Via Roma 1', cap: '41012', citta: 'Carpi', provincia: 'MO' }
  const paolo = { id: 2, tipo: 'persona', ruolo: 'altro', denominazione: 'Paolo Neri', codice_fiscale: 'NREPLA75C01F257K', luogo_nascita: 'Modena', data_nascita: '1975-03-01' }
  const srl = { id: 3, tipo: 'azienda', ruolo: 'cliente', denominazione: 'Edilnova S.r.l.', rappresentante: 'Mario Bianchi', luogo_nascita: 'ignorato' }
  const val = d.valoriCampi(settings, { destinatario: giulia, persona: paolo })
  assert.equal(val['destinatario.luogo_nascita'], 'Carpi (MO)'); assert.equal(val['destinatario.data_nascita'], '12/08/1985'); assert.equal(val['destinatario.nato_nata'], 'nata')
  assert.equal(val['destinatario.residenza'], 'Via Roma 1, 41012 Carpi (MO)'); assert.equal(val['persona.nato_nata'], 'nato'); assert.equal(val['persona.data_nascita'], '01/03/1975')
  const vs = d.valoriCampi(settings, { destinatario: srl })
  assert.equal(vs['destinatario.rappresentante'], 'Mario Bianchi'); assert.equal(vs['destinatario.luogo_nascita'], ''); assert.equal(vs['destinatario.nato_nata'], '')
  // modelli delle versioni precedenti e nomi scritti a mano
  const vecchia = 'Il/La sottoscritto/a {{destinatario.nome}}, nato/a a {{luogo di nascita}} il {{data di nascita}}, C.F. {{Codice Fiscale:}} DELEGA {{persona.nome}}, nato/a a {{luogo di nascita del delegato}} il {{data di nascita del delegato}}, {{C.F.}} {{Destinatario.CF}} {{residente in}}'
  assert.equal(d.compila(vecchia, val), 'Il/La sottoscritto/a Giulia Rinaldi, nato/a a Carpi (MO) il 12/08/1985, C.F. RNLGLI85M52B819X DELEGA Paolo Neri, nato/a a Modena il 01/03/1975, RNLGLI85M52B819X RNLGLI85M52B819X Via Roma 1, 41012 Carpi (MO)')
  assert.equal(d.campoDaSinonimo('Luogo di nascita del delegato'), 'persona.luogo_nascita'); assert.equal(d.campoDaSinonimo('nome del delegato'), 'persona.nome'); assert.equal(d.campoDaSinonimo('compenso'), undefined)
  assert.equal(d.valoreCampo(val, 'compenso'), '')
  assert.ok(d.usaAltraPersona(['data di nascita del delegato']) && !d.usaAltraPersona(['data di nascita']))
  // i modelli pronti usano i nuovi campi
  const delega = d.nuovoModello(settings, 'Delega'), procura = d.nuovoModello(settings, 'Procura alle liti')
  const testoDelega = d.compila(delega.corpo, val)
  assert.ok(testoDelega.includes('Giulia Rinaldi, nata a Carpi (MO) il 12/08/1985') && testoDelega.includes('Paolo Neri, nato a Modena il 01/03/1975') && !/\{\{(?:destinatario|persona)\.(?:nato|luogo|data)|nascita/.test(testoDelega), testoDelega)
  assert.ok(d.campiUsati(procura).includes('destinatario.luogo_nascita'))
  ok('documenti: «nato/nata», luogo e data di nascita, residenza e legale rappresentante; nomi liberi e vecchi modelli compilati')

  // ---------- anagrafica nell'archivio
  process.env.MNGMNT_DATA_DIR = dataDir
  const db = require('../electron/db'); db.open(dataDir)
  const col = db.getDb().prepare('PRAGMA table_info(anagrafica)').all().map((c) => c.name)
  assert.ok(['luogo_nascita', 'data_nascita', 'rappresentante'].every((c) => col.includes(c)))
  assert.ok(db.getDb().prepare('PRAGMA table_info(parcelle)').all().some((c) => c.name === 'dati_preventivo'))
  const a = db.save('anagrafica', { denominazione: 'Giulia Rinaldi', tipo: 'persona', ruolo: 'cliente', luogo_nascita: 'Carpi (MO)', data_nascita: '1985-08-12' })
  assert.equal(db.get('anagrafica', a.id).data_nascita, '1985-08-12')
  assert.throws(() => db.save('anagrafica', { denominazione: 'X', data_nascita: '1985-02-30' }), /Data non valida/)
  assert.throws(() => db.save('parcelle', { id: 1, dati_preventivo: '[1]' }), /dati del preventivo/)
  assert.equal(db.SCHEMA_VERSION, 7, 'colonne facoltative: lo schema non cambia')
  const imp107 = require('../electron/importer')
  const csv = path.join(dataDir, 'contatti.csv'); fs.writeFileSync(csv, 'Nome e cognome;Codice fiscale;Luogo di nascita;Data di nascita\nPaolo Neri;NREPLA75C01F257K;Modena (MO);01/03/1975\n')
  const prop = imp107.proponi('anagrafica', csv)
  imp107.importa('anagrafica', csv, prop.mappatura, { ruoloPredefinito: 'cliente' })
  const neri = db.getDb().prepare("SELECT * FROM anagrafica WHERE denominazione='Paolo Neri'").get()
  assert.equal(neri?.luogo_nascita, 'Modena (MO)'); assert.equal(neri?.data_nascita, '1975-03-01')
  const numeroContatti = db.list('anagrafica').length
  const destinatario = { tipo: 'persona', denominazione: 'Anna De Luca', codice_fiscale: 'DLCNNA80A41H501A' }
  const nota = db.saveParcella({ tipo: 'proforma', data: '2026-12-09', destinatario_locale: JSON.stringify(destinatario), voci: [{ tipo: 'compenso', descrizione: '=Voce di prova', quantita: 2, importo: 50 }], netto: 100 })
  assert.equal(db.getParcella(nota.id).cliente_id, null)
  assert.deepEqual(JSON.parse(db.getParcella(nota.id).destinatario_locale), destinatario)
  assert.equal(db.list('anagrafica').length, numeroContatti)
  const { creaNotaExcel } = require('../electron/archivio-xlsx')
  const xlsx = creaNotaExcel(nota, destinatario, { studio: { titolare: 'Anna & Co.' } })
  const valoriExcel = require('../electron/tabelle').leggiXlsx(xlsx).righe
  assert.ok(valoriExcel.some(r => r.includes('Anna De Luca')))
  assert.ok(valoriExcel.some(r => r[0] === '=Voce di prova' && Number(r[3]) === 100))
  assert.ok(valoriExcel.some(r => r[0] === 'Netto da pagare' && Number(r[1]) === 100))
  assert.match(require('../electron/zip').leggiZip(xlsx).leggi('docProps/core.xml').toString(), /<dc:creator>Anna &amp; Co\.<\/dc:creator>/)
  ok('destinatario conservato nella sola parcella, XLSX con importi numerici e autore')
  db.close()
  ok('archivio: luogo e data di nascita, legale rappresentante e dati del preventivo come colonne facoltative (schema 7), data validata, importazione da CSV')

  // ---------- procedimenti con il loro nome
  const tariffe = require('../electron/data/tariffe-dm55.json')
  const codici = new Set(tariffe.competenze.map((c) => c.cod))
  assert.ok(pr.PROCEDIMENTI.length >= 80 && pr.PROCEDIMENTI.every((p) => codici.has(p.cod)), 'ogni procedimento punta a una competenza delle tabelle')
  assert.equal(new Set(pr.PROCEDIMENTI.map((p) => p.nome)).size, pr.PROCEDIMENTI.length, 'nomi senza doppioni')
  assert.equal(pr.trovaProcedimento('Sequestro conservativo (art. 671 c.p.c.)').cod, 190)
  assert.equal(pr.trovaProcedimento('sequestro  CONSERVATIVO').cod, 190, 'senza articolo e con maiuscole diverse')
  assert.equal(pr.trovaProcedimento('Sfratto per morosità').cod, 140); assert.equal(pr.trovaProcedimento('Decreto ingiuntivo (ricorso)').cod, 170)
  assert.equal(pr.trovaProcedimento('Accertamento tecnico preventivo (art. 696 c.p.c.)').cod, 180); assert.equal(pr.trovaProcedimento('Separazione consensuale').cod, 160)
  assert.equal(pr.trovaProcedimento('Riesame di misura cautelare personale').cod, 530); assert.equal(pr.trovaProcedimento('qualcosa di nuovo'), undefined)
  assert.deepEqual(pr.cercaProcedimenti('seq cons').map((p) => p.nome), ['Sequestro conservativo (art. 671 c.p.c.)'])
  ok('procedimenti con il loro nome (sequestro conservativo, sfratto, decreto ingiuntivo, ATP…) collegati alle competenze del D.M. 55/2014')

  // ---------- preventivo dell'avvocato
  assert.equal(pv.scriviDatiPreventivo({ controparte: '  ', informativa: true }), null)
  const dp = { controparte: 'Edilnova S.r.l.', ufficio: 'Tribunale di Modena', complessita: 'alta', polizza: 'Compagnia X, polizza n. 123', acconto: 500, informativa: true }
  assert.deepEqual(pv.leggiDatiPreventivo({ dati_preventivo: pv.scriviDatiPreventivo(dp) }), { controparte: 'Edilnova S.r.l.', ufficio: 'Tribunale di Modena', complessita: 'alta', polizza: 'Compagnia X, polizza n. 123', acconto: 500 })
  assert.deepEqual(pv.leggiDatiPreventivo({ dati_preventivo: '{rotto' }), {})
  const dettaglio = { tabelle: '2022', competenza: 'Procedimenti cautelari – Sequestro conservativo (art. 671 c.p.c.)', valoreAffare: 'da € 26.001 a € 52.000', fasi: [{ nome: 'Fase di studio', tipo: 'valore medio', importo: 1000 }, { nome: 'Fase introduttiva', tipo: 'valore medio', importo: 800 }] }
  const p = { id: 1, numero: 'P 1/2026', tipo: 'preventivo', data: '2026-12-04', stato: 'bozza', compensi: 1800, spese_generali: 270, cpa: 82.8, imponibile: 2152.8, iva: 473.62, spese_esenti: 0, bollo: 0, totale: 2626.42, ritenuta: 0, netto: 2626.42, sg_perc: 15, cpa_perc: 4, iva_perc: 22, rit_perc: 0, oggetto: 'Ricorso per sequestro conservativo', calcolo: JSON.stringify({ dettaglio }), dati_preventivo: pv.scriviDatiPreventivo(dp) }
  const sAvv = { ...settings, aliquote: {}, studio: { ...settings.studio } }
  const html = print.parcellaHtml(p, [{ tipo: 'compenso', descrizione: 'Compenso', quantita: 1, importo: 1800 }], giulia, sAvv, { pratica: 'Pratica', parcella: 'Parcella' })
  for (const t of ['Edilnova S.r.l.', 'Tribunale di Modena', 'Grado di complessità', 'Sequestro conservativo', 'Fase introduttiva', 'art. 13, comma 5', 'Compagnia X, polizza n. 123', 'acconto', 'Per accettazione', 'Modena, 04/12/2026', 'Avv. Lara Ferrari']) assert.ok(html.includes(t), t)
  for (const tipo of ['proforma', 'parcella', 'preventivo', 'nota_credito']) {
    const pagina = print.parcellaHtml({ ...p, tipo }, [], giulia, { ...sAvv, modello_pdf: { impaginazione: { sopra: 11, sotto: 17, lati: 22, corpoPt: 15 } } }, { pratica: 'Pratica', parcella: 'Parcella' })
    assert.match(pagina, /margin:11mm 22mm 17mm/)
    assert.match(pagina, /body\{font:15pt/)
  }
  const senza = print.parcellaHtml({ ...p, dati_preventivo: pv.scriviDatiPreventivo({ ...dp, informativa: false }) }, [], giulia, sAvv, { pratica: 'Pratica', parcella: 'Parcella' })
  assert.ok(!senza.includes('Per accettazione') && senza.includes('Tribunale di Modena'))
  const ditta = print.parcellaHtml(p, [], giulia, { ...sAvv, profilo: 'ditta' }, { pratica: 'Lavoro', parcella: 'Fattura' })
  assert.ok(!ditta.includes('Grado di complessità'), 'solo per lo studio legale')
  ok('preventivo dell’avvocato: dati dell’incarico, fasi, complessità, polizza, acconto, informazioni al cliente e accettazione nel PDF')

  // ---------- Word: intestazione solo sulla prima, piè di pagina come parte a sé
  const { genera } = require('../electron/documento'), { leggiZip } = require('../electron/zip')
  const base = { titolo: 'Prova', intestazione: [{ testo: 'Studio Ferrari', dimensione: 'grande', grassetto: true, corsivo: false, allineamento: 'centro' }], footer: [{ testo: 'Via Emilia 1', dimensione: 'piccola', grassetto: false, corsivo: false, allineamento: 'centro' }], corpo: [{ tipo: 'p', runs: [{ t: 'Testo' }] }], numeriPagina: true }
  const conAutore = { ...base, autore: 'Lara & Paolo' }
  assert.match(leggiZip(genera('odt', conAutore)).leggi('meta.xml').toString(), /<dc:creator>Lara &amp; Paolo<\/dc:creator>/)
  assert.ok(genera('rtf', conAutore).toString().includes('\\author Lara & Paolo'))
  assert.match(genera('html', conAutore).toString(), /name="author" content="Lara &amp; Paolo"/)
  const z = leggiZip(genera('docx', { ...conAutore, intestazioneSoloPrima: true }))
  assert.match(z.leggi('docProps/core.xml').toString(), /<dc:creator>Lara &amp; Paolo<\/dc:creator>/)
  const x = z.leggi('word/document.xml').toString()
  assert.match(x, /<w:footerReference w:type="default" r:id="rIdPiede"\/><w:footerReference w:type="first" r:id="rIdPiedePrima"\/>/)
  assert.equal(z.leggi('word/footer2.xml').toString(), z.leggi('word/footer1.xml').toString())
  assert.ok(z.leggi('word/_rels/document.xml.rels').toString().includes('footer2.xml') && z.leggi('[Content_Types].xml').toString().includes('/word/footer2.xml'))
  const z2 = leggiZip(genera('docx', base))
  assert.ok(!z2.leggi('word/document.xml').toString().includes('rIdPiedePrima'))
  ok('Word, intestazione solo sulla prima: il piè di pagina della prima pagina è una parte a sé, uguale a quello delle altre')

  // ---------- modelli Word con campi che contengono punteggiatura
  const docx = require('../electron/docx')
  const testo = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t xml:space="preserve">R.G. {{n° R.G. </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>(anno)}} e {{importo €}}</w:t></w:r></w:p></w:body></w:document>'
  const r = docx.elabora(testo, [{ id: 'n° R.G. (anno)', varianti: [{ re: /\{\{\s*n°\s+R\.G\.\s+\(anno\)\s*\}\}/gu, nuovo: () => '12/2026' }] }, { id: 'importo €', varianti: [{ re: /\{\{\s*importo\s+€\s*\}\}/gu, nuovo: () => '€ 9' }] }], { evidenzia: false })
  assert.equal(docx.testoDi(r.xml).trim(), 'R.G. 12/2026 e € 9')
  ok('modelli Word: campi con punteggiatura sostituiti anche se spezzati in più pezzi di testo')

  // ---------- genere: «Il/La sottoscritto/a» al maschile o al femminile, uguale nei documenti di TIO e nei modelli Word
  const genereW = require('../electron/genere')
  const prove = ['Il/La sottoscritto/a, nato/a a Carpi, Sig./Sig.ra Rossi, e/o, Via Roma 1/a, del/della cliente, interessato/a, Dott./Dott.ssa', 'Bologna/La lo/la egli/ella uno/a signore/a']
  for (const t of prove) for (const g of ['M', 'F', '']) assert.equal(gen.accordaGenere(t, g), genereW.accordaGenere(t, g), `${g}: ${t}`)
  assert.equal(gen.accordaGenere(prove[0], 'F'), 'La sottoscritta, nata a Carpi, Sig.ra Rossi, e/o, Via Roma 1/a, della cliente, interessata, Dott.ssa')
  assert.equal(gen.accordaGenere(prove[0], 'M'), 'Il sottoscritto, nato a Carpi, Sig. Rossi, e/o, Via Roma 1/a, del cliente, interessato, Dott.')
  assert.equal(gen.accordaGenere(prove[0], ''), prove[0])
  assert.equal(gen.accordaGenere(prove[1], 'F'), 'Bologna/La la ella una signora')
  // genere scelto in anagrafica, altrimenti dal codice fiscale; società senza genere
  assert.equal(d.genereDi({ tipo: 'persona', sesso: 'F', codice_fiscale: 'NREPLA75C01F257K' }), 'F')
  assert.equal(d.genereDi({ tipo: 'persona', codice_fiscale: 'RNLGLI85M52B819X' }), 'F'); assert.equal(d.genereDi({ tipo: 'persona' }), undefined); assert.equal(d.genereDi({ tipo: 'azienda', sesso: 'M' }), undefined)
  const vg = d.valoriCampi(settings, { destinatario: { ...giulia, sesso: 'F' }, persona: { ...paolo, codice_fiscale: '' , sesso: null } })
  assert.equal(vg['destinatario.sottoscritto'], 'La sottoscritta'); assert.equal(vg['destinatario.sig'], 'Sig.ra'); assert.equal(vg['persona.sottoscritto'], 'Il/La sottoscritto/a'); assert.equal(vg['persona.nato_nata'], 'nato/a')
  // nel corpo: ogni paragrafo segue la persona dei suoi campi (delegante e delegato), il testo dei campi non si tocca
  const runsDelegante = d.compilaRuns([{ t: 'Il/La sottoscritto/a {{destinatario.nome}}' }], vg)
  assert.equal(runsDelegante.map((r) => r.t).join(''), 'Il/La sottoscritto/a Giulia Rinaldi', 'compilaRuns da solo non accorda: lo fa il corpo')
  ok('genere: forme «maschile/femminile» accordate (anche «Sig./Sig.ra», «del/della»), «e/o» e «1/a» intatti; stesse regole nei modelli Word; genere dall’anagrafica o dal codice fiscale')

  // ---------- Word e OpenDocument: due colonne bilanciate, luogo e data a tutta larghezza
  const dueCol = { ...base, colonne: 2, corpo: [{ tipo: 'p', intero: true, runs: [{ t: 'Modena, 4 dicembre 2026' }], spazioPrima: 12, spazioDopo: 24 }, ...Array.from({ length: 6 }, (_, i) => ({ tipo: 'p', runs: [{ t: `Paragrafo ${i + 1}` }] }))] }
  const xd = leggiZip(genera('docx', dueCol)).leggi('word/document.xml').toString()
  const sezioniW = [...xd.matchAll(/<w:sectPr>[\s\S]*?<\/w:sectPr>/g)].map((m) => m[0])
  assert.equal(sezioniW.length, 3, 'luogo e data (1 colonna), testo (2 colonne), chiusura vuota (1 colonna) per bilanciare')
  assert.ok(!sezioniW[0].includes('w:cols') && sezioniW[1].includes('<w:cols w:num="2"') && sezioniW[1].includes('w:type w:val="continuous"') && !sezioniW[2].includes('w:cols') && sezioniW[2].includes('continuous'), sezioniW.join('\n'))
  assert.ok(xd.indexOf('Modena, 4 dicembre 2026') < xd.indexOf('<w:cols'), 'luogo e data prima della sezione a due colonne')
  assert.match(xd, /<w:spacing w:before="240" w:after="480"\/>[\s\S]*?Modena, 4 dicembre 2026/)
  assert.ok(leggiZip(genera('docx', base)).leggi('word/header1.xml').toString().includes('w:line="397" w:lineRule="exact"'), 'intestazione staccata dal testo')
  const od = leggiZip(genera('odt', dueCol)), oc = od.leggi('content.xml').toString(), os2 = od.leggi('styles.xml').toString()
  assert.ok(!/<style:page-layout-properties[^>]*>\s*<style:columns/.test(os2) && /<text:section text:style-name="Colonne2"[\s\S]*Paragrafo 1/.test(oc) && oc.indexOf('Modena, 4 dicembre') < oc.indexOf('<text:section'))
  ok('Word e OpenDocument: due colonne in una sezione bilanciata come l’anteprima, luogo e data a tutta larghezza e staccati dall’intestazione')

  // ---------- anteprima del contenuto dei file della pratica
  const af = require('../electron/anteprima-file')
  const cart = fs.mkdtempSync(path.join(os.tmpdir(), 'tio-107-anteprima-'))
  const scrivi = (n, x) => { const f = path.join(cart, n); fs.writeFileSync(f, x); return f }
  const { creaZip } = require('../electron/zip')
  const fDocx = scrivi('lettera.docx', genera('docx', { ...base, corpo: [{ tipo: 'h2', runs: [{ t: 'Titolo <prova>' }] }, { tipo: 'p', runs: [{ t: 'Testo ' }, { t: 'grassetto', b: true }] }, { tipo: 'table', celle: [[[{ t: 'A1' }], [{ t: 'B1' }]]] }] }))
  const hDocx = af.contenuto(fDocx)
  assert.ok(/<h2>Titolo &lt;prova&gt;<\/h2>/.test(hDocx) && /<b>grassetto<\/b>/.test(hDocx) && /<td><p>A1<\/p><\/td>/.test(hDocx) && /Studio Ferrari/.test(hDocx), hDocx.slice(0, 400))
  const hMd = af.contenuto(scrivi('note.md', '# Titolo\n\n- uno\n- **due**\n\n<script>alert(1)</script>'))
  assert.ok(hMd.includes('<h1>Titolo</h1>') && hMd.includes('<li><b>due</b></li>') && !hMd.includes('<script>') && hMd.includes('&lt;script&gt;'))
  assert.ok(af.contenuto(scrivi('dati.csv', 'Nome;Importo\nRossi;10\n')).includes('<th>Nome</th>'))
  const pptx = creaZip([{ nome: 'ppt/slides/slide2.xml', dati: Buffer.from('<p:sld><a:p><a:r><a:t>Seconda</a:t></a:r></a:p></p:sld>') }, { nome: 'ppt/slides/slide1.xml', dati: Buffer.from('<p:sld><a:p><a:r><a:t>Prima &amp; titolo</a:t></a:r></a:p><a:p><a:r><a:t>riga</a:t></a:r></a:p></p:sld>') }])
  const hP = af.contenuto(scrivi('presentazione.pptx', pptx))
  assert.ok(hP.indexOf('Prima &amp; titolo') < hP.indexOf('Seconda') && hP.includes('Diapositiva 2'))
  assert.ok(af.contenuto(scrivi('pagina.html', '<h1>x</h1><script>1</script>')).startsWith('<pre>&lt;h1&gt;'), 'HTML di altri mostrato come testo, mai eseguito')
  assert.equal(af.rtfTesto('{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}\\f0 Citt\\\'e0\\par Riga due}'), 'Città\nRiga due')
  assert.throws(() => af.contenuto(scrivi('archivio.zip', 'x')), /non disponibile/)
  assert.ok(af.pagina(fDocx, 'lettera.docx').includes("default-src 'none'"))
  fs.rmSync(cart, { recursive: true, force: true })
  ok('anteprima del contenuto: Word (titoli, grassetto, tabelle, intestazione), Markdown, CSV, PowerPoint in ordine, RTF; HTML e script mai eseguiti; formati non previsti rifiutati')
} finally {
  fs.rmSync(out, { recursive: true, force: true }); fs.rmSync(dataDir, { recursive: true, force: true })
}
