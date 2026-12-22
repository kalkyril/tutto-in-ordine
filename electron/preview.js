'use strict'
const { BrowserWindow, shell } = require('electron')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const windows = new Set()
/** PDF e immagini si aprono con il visore di Chromium. */
const STATICI = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif']
/** Audio e video: visore di Chromium su Windows e Linux, Quick Look sul Mac. */
const MEDIA = ['.mp3', '.m4a', '.wav', '.ogg', '.mp4', '.webm', '.mov', '.avif', '.ico']

function finestra(name, parent, webPreferences) {
  const win = new BrowserWindow({ parent, width: 960, height: 740, title: name, show: false, autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, ...webPreferences } })
  windows.add(win); win.on('closed', () => windows.delete(win))
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' } })
  return win
}

async function visore(file, name, parent, allaChiusura) {
  const win = finestra(name, parent, { plugins: true })
  if (allaChiusura) win.on('closed', allaChiusura)
  const url = pathToFileURL(file).href
  win.webContents.on('will-navigate', (event, target) => { if (target !== url) { event.preventDefault(); if (/^https?:\/\//i.test(target)) shell.openExternal(target) } })
  try { await win.loadURL(url); if (!win.isDestroyed()) win.show(); return true } catch (error) { if (!win.isDestroyed()) win.destroy(); throw error }
}

/**
 * Anteprima di un documento della pratica. PDF e immagini nel visore di Chromium; gli altri formati (Word, Excel,
 * PowerPoint, OpenDocument, testo, Markdown, CSV…) su macOS con Quick Look, che li mostra com'è il file; altrove (e nelle
 * prove) con l'anteprima del contenuto di TIO, una pagina statica senza script (anteprima-file.js).
 */
async function open(file, name, parent) {
  const ext = path.extname(file).toLowerCase()
  const mac = process.platform === 'darwin' && parent && !parent.isDestroyed() && !process.env.MNGMNT_TEST
  if (STATICI.includes(ext) || (!mac && MEDIA.includes(ext))) return visore(file, name, parent)
  const { ANCHE_SU_MAC, leggi, pagina } = require('./anteprima-file')
  if (mac && !ANCHE_SU_MAC.has(ext)) { parent.previewFile(file, name); return 'quicklook' }
  const letto = leggi(file)
  // il PDF (o l'immagine) dentro un file firmato: una copia privata temporanea, cancellata quando si chiude la finestra
  if (STATICI.includes(letto.ext)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tio-anteprima-')), copia = path.join(dir, `documento${letto.ext}`)
    const pulisci = () => fs.rmSync(dir, { recursive: true, force: true })
    try { fs.chmodSync(dir, 0o700); fs.writeFileSync(copia, letto.buf, { flag: 'wx', mode: 0o600 }); return await visore(copia, `${name} (la firma non viene verificata)`, parent, pulisci) } catch (error) { pulisci(); throw error }
  }
  const html = pagina(file, name, letto)
  const { createSource } = require('./print-pdf')
  const source = createSource(html)
  // pagina statica: niente script, e la sua politica di sicurezza non carica nulla da fuori
  const win = finestra(`Anteprima · ${name}`, parent, { javascript: false })
  const url = pathToFileURL(source.file).href
  win.webContents.on('will-navigate', (event, target) => { if (target !== url) { event.preventDefault(); if (/^https?:\/\//i.test(target)) shell.openExternal(target) } })
  try { await win.loadURL(url); if (!win.isDestroyed()) win.show(); return true } catch (error) { if (!win.isDestroyed()) win.destroy(); throw error } finally { source.cleanup() }
}
function closeAll() { for (const win of windows) if (!win.isDestroyed()) win.destroy(); windows.clear() }
module.exports = { open, closeAll, STATICI }
