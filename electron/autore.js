'use strict'

function autoreDocumento(studio = {}) {
  return studio.titolare?.trim() || studio.nome?.trim() || ''
}

module.exports = { autoreDocumento }
