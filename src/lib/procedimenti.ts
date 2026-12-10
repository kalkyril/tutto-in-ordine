// 1.0.7: procedimenti con il loro nome («Sequestro conservativo», «Decreto ingiuntivo», «Sfratto per morosità»…), ciascuno
// collegato alla competenza (tabella) del D.M. 55/2014 con cui si liquida. Le tabelle ministeriali sono per ufficio o per
// tipo di procedimento: qui si trova la voce con il nome che si usa nello studio, come nei calcolatori online più diffusi.
// Il collegamento è indicativo: la competenza scelta resta modificabile.

export interface Procedimento { nome: string; cod: number; gruppo: string }

const voci = (gruppo: string, cod: number, nomi: string[]): Procedimento[] => nomi.map((nome) => ({ nome, cod, gruppo }))

export const PROCEDIMENTI: Procedimento[] = [
  // ---- civile: cautelari e istruzione preventiva
  ...voci('Cautelari civili', 190, [
    'Sequestro conservativo (art. 671 c.p.c.)', 'Sequestro giudiziario (art. 670 c.p.c.)', 'Sequestro liberatorio (art. 687 c.p.c.)',
    'Provvedimento d’urgenza (art. 700 c.p.c.)', 'Denuncia di nuova opera (art. 1171 c.c.)', 'Denuncia di danno temuto (art. 1172 c.c.)',
    'Reintegrazione nel possesso (art. 1168 c.c., fase cautelare)', 'Manutenzione nel possesso (art. 1170 c.c., fase cautelare)',
    'Reclamo cautelare (art. 669-terdecies c.p.c.)', 'Sospensione di delibera condominiale (art. 1137 c.c.)', 'Inibitoria e misure cautelari in materia industriale',
  ]),
  ...voci('Istruzione preventiva', 180, [
    'Accertamento tecnico preventivo (art. 696 c.p.c.)', 'Consulenza tecnica preventiva ai fini della conciliazione (art. 696-bis c.p.c.)',
    'Ispezione giudiziale preventiva (art. 696 c.p.c.)', 'Testimoni a futura memoria (art. 692 c.p.c.)',
  ]),
  // ---- civile: monitori, locazioni, precetto
  ...voci('Monitori', 170, ['Decreto ingiuntivo (ricorso)', 'Decreto ingiuntivo provvisoriamente esecutivo', 'Ingiunzione di pagamento europea']),
  ...voci('Locazioni', 140, ['Sfratto per morosità', 'Sfratto per finita locazione', 'Licenza per finita locazione', 'Convalida di sfratto con opposizione']),
  ...voci('Esecuzione', 150, ['Atto di precetto']),
  // ---- civile: giudice di pace e tribunale
  ...voci('Giudice di pace', 100, [
    'Opposizione a sanzione amministrativa (codice della strada)', 'Risarcimento danni da circolazione stradale (giudice di pace)',
    'Opposizione a decreto ingiuntivo del giudice di pace', 'Causa davanti al giudice di pace',
  ]),
  ...voci('Tribunale', 110, [
    'Causa ordinaria di cognizione', 'Procedimento semplificato di cognizione (art. 281-decies c.p.c.)', 'Opposizione a decreto ingiuntivo',
    'Risarcimento del danno', 'Responsabilità medica (giudizio di merito)', 'Separazione giudiziale', 'Divorzio giudiziale',
    'Modifica delle condizioni di separazione o divorzio (contenziosa)', 'Affidamento e mantenimento dei figli', 'Opposizione all’esecuzione (art. 615 c.p.c.)',
    'Opposizione agli atti esecutivi (art. 617 c.p.c.)', 'Opposizione di terzo all’esecuzione (art. 619 c.p.c.)', 'Divisione giudiziale', 'Usucapione',
    'Impugnazione di delibera condominiale', 'Interdizione o inabilitazione', 'Azione revocatoria', 'Azione possessoria (giudizio di merito)', 'Opposizione a ordinanza-ingiunzione (Tribunale)',
  ]),
  ...voci('Lavoro e previdenza', 120, ['Impugnazione del licenziamento', 'Differenze retributive e TFR', 'Opposizione a decreto ingiuntivo in materia di lavoro']),
  ...voci('Lavoro e previdenza', 130, ['Ricorso previdenziale o assistenziale (invalidità, pensione)', 'Accertamento tecnico preventivo obbligatorio (art. 445-bis c.p.c.)']),
  ...voci('Volontaria giurisdizione', 160, [
    'Separazione consensuale', 'Divorzio congiunto', 'Modifica consensuale delle condizioni di separazione o divorzio', 'Amministrazione di sostegno',
    'Accettazione dell’eredità con beneficio d’inventario', 'Autorizzazione del giudice tutelare', 'Rettificazione degli atti dello stato civile', 'Curatore dell’eredità giacente',
  ]),
  // ---- esecuzioni e crisi d'impresa
  ...voci('Esecuzioni', 270, ['Pignoramento mobiliare']),
  ...voci('Esecuzioni', 280, ['Pignoramento presso terzi', 'Esecuzione per consegna o rilascio', 'Esecuzione di obblighi di fare o di non fare']),
  ...voci('Esecuzioni', 290, ['Pignoramento immobiliare']),
  ...voci('Esecuzioni', 300, ['Iscrizione di ipoteca giudiziale']),
  ...voci('Crisi d’impresa', 310, ['Ricorso per liquidazione giudiziale (già fallimento)']),
  ...voci('Crisi d’impresa', 390, ['Insinuazione al passivo', 'Opposizione allo stato passivo']),
  // ---- impugnazioni e giurisdizioni superiori
  ...voci('Impugnazioni civili', 210, ['Appello civile', 'Equa riparazione (legge Pinto)', 'Reclamo alla Corte d’appello']),
  ...voci('Impugnazioni civili', 220, ['Ricorso per cassazione civile']),
  // ---- amministrativo e tributario
  ...voci('Amministrativo e tributario', 320, ['Ricorso al TAR', 'Ricorso al TAR per l’accesso agli atti', 'Ottemperanza davanti al TAR']),
  ...voci('Amministrativo e tributario', 330, ['Appello al Consiglio di Stato']),
  ...voci('Amministrativo e tributario', 340, ['Ricorso tributario (primo grado)', 'Reclamo e mediazione tributaria']),
  ...voci('Amministrativo e tributario', 350, ['Appello tributario (secondo grado)']),
  // ---- stragiudiziale, mediazione e arbitrato
  ...voci('Stragiudiziale', 360, [
    'Diffida e messa in mora', 'Recupero crediti stragiudiziale', 'Parere legale', 'Redazione di contratto', 'Trattativa e transazione stragiudiziale',
    'Sinistro stradale (fase stragiudiziale)', 'Assistenza in assemblea condominiale',
  ]),
  ...voci('Mediazione e negoziazione', 380, ['Mediazione civile e commerciale', 'Negoziazione assistita', 'Negoziazione assistita in materia di famiglia']),
  ...voci('Arbitrato', 370, ['Difesa in arbitrato']),
  // ---- penale
  ...voci('Penale', 510, ['Querela e assistenza alla persona offesa nelle indagini', 'Difesa nelle indagini preliminari']),
  ...voci('Penale', 520, ['Indagini difensive']),
  ...voci('Penale', 525, ['Convalida dell’arresto o del fermo']),
  ...voci('Penale', 530, ['Riesame di misura cautelare personale', 'Misure cautelari personali']),
  ...voci('Penale', 540, ['Sequestro preventivo o probatorio (riesame)', 'Misure cautelari reali']),
  ...voci('Penale', 550, ['Opposizione alla richiesta di archiviazione', 'Patteggiamento davanti al GIP', 'Opposizione a decreto penale di condanna']),
  ...voci('Penale', 560, ['Udienza preliminare', 'Rito abbreviato']),
  ...voci('Penale', 570, ['Processo davanti al tribunale monocratico', 'Giudizio direttissimo']),
  ...voci('Penale', 580, ['Processo davanti al tribunale collegiale']),
  ...voci('Penale', 500, ['Processo davanti al giudice di pace penale']),
  ...voci('Penale', 610, ['Misure alternative alla detenzione (tribunale di sorveglianza)']),
  ...voci('Penale', 600, ['Appello penale']),
  ...voci('Penale', 630, ['Ricorso per cassazione penale']),
]

const chiave = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’']/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Il procedimento con questo nome (anche scritto senza riferimento all'articolo o con maiuscole diverse). */
export function trovaProcedimento(nome: string): Procedimento | undefined {
  const k = chiave(nome)
  if (!k) return undefined
  return PROCEDIMENTI.find((p) => chiave(p.nome) === k) || PROCEDIMENTI.find((p) => chiave(p.nome.replace(/\s*\([^)]*\)\s*$/, '')) === k)
}
/** Procedimenti che contengono tutte le parole cercate («seq cons» → Sequestro conservativo). */
export function cercaProcedimenti(testo: string, max = 12): Procedimento[] {
  const parole = chiave(testo).split(' ').filter(Boolean)
  if (!parole.length) return []
  return PROCEDIMENTI.filter((p) => { const k = chiave(p.nome + ' ' + p.gruppo); return parole.every((w) => k.split(' ').some((x) => x.startsWith(w))) }).slice(0, max)
}
