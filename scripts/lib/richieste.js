'use strict'
// Caricato da run-smoke.sh prima dell'app (electron -r), solo nelle prove: l'app non cambia.
//  1. Conta le scritture ancora in corso: `attesa.js` aspetta che finiscano prima di proseguire. Il dato entra nel database prima
//     che la schermata lo sappia: chi clicca in quel momento agisce sulla finestra sbagliata (successo su Windows con la 1.0.8).
//  2. LENTO=400 fa arrivare ogni risposta alle scritture con quel ritardo (ms): imita un computer lento, come quello della CI.
const { ipcMain } = require('electron')
const ms = Math.min(5000, Math.max(0, Number(process.env.LENTO) || 0))
const SCRIVONO = /:(save|salva|set|remove|undo|gestione|budget|rename|add|collega|ricollega)/i
const stato = globalThis.__tioRichieste = { inCorso: 0 }
const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (canale, fn) => handle(canale, !SCRIVONO.test(canale) ? fn : async (...a) => {
  stato.inCorso++
  try { return await fn(...a) } finally {
    if (ms) await new Promise((r) => setTimeout(r, ms))
    stato.inCorso--
  }
})
