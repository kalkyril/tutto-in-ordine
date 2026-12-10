'use strict'
const { BrowserWindow, shell } = require('electron')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const windows = new Set()
/** PDF e immagini si aprono con il visore di Chromium. */
const STATICI = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif']

function finestra(name, parent, webPreferences) {
  const win = new BrowserWindow({ parent, width: 960, height: 740, title: name, show: false, autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, ...webPreferences } })
  windows.add(win); win.on('closed', () => windows.delete(win))
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' } })
  return win
}

/**
 * Anteprima di un documento della pratica. PDF e immagini nel visore di Chromium; gli altri formati (Word, Excel,
 * PowerPoint, OpenDocument, testo, Markdown, CSV…) su macOS con Quick Look, che li mostra com'è il file; altrove (e nelle
 * prove) con l'anteprima del contenuto di TIO, una pagina statica senza script (anteprima-file.js).
 */
async function open(file, name, parent) {
  const ext = path.extname(file).toLowerCase()
  if (STATICI.includes(ext)) {
    const win = finestra(name, parent, { plugins: true })
    const url = pathToFileURL(file).href
    win.webContents.on('will-navigate', (event, target) => { if (target !== url) { event.preventDefault(); if (/^https?:\/\//i.test(target)) shell.openExternal(target) } })
    try { await win.loadURL(url); if (!win.isDestroyed()) win.show(); return true } catch (error) { if (!win.isDestroyed()) win.destroy(); throw error }
  }
  const { ESTENSIONI, pagina } = require('./anteprima-file')
  if (process.platform === 'darwin' && parent && !parent.isDestroyed() && !process.env.MNGMNT_TEST) { parent.previewFile(file, name); return 'quicklook' }
  if (!ESTENSIONI.has(ext)) throw new Error('Anteprima non disponibile per questo tipo di file: usa «Apri»')
  const html = pagina(file, name)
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
