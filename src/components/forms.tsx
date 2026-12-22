import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Plus, Trash2 } from 'lucide-react'
import { api } from '../api'
import { useData } from '../store'
import { useNav } from '../nav'
import { indiceConflitti, type Conflitto } from '../lib/conflitti'
import { Btn, ColorPicker, Field, FormGrid, Input, Modal, Priorita, Segmented, Select, Textarea, useAction, useFieldId } from './ui'
import { PROMEMORIA_OPZIONI, nuovo as nuovoNome, tipiScadenza } from '../lib/defaults'
import { SelezioneContatti } from './SelezioneContatti'
import { aiutoFrecce, navigaConFrecce } from '../lib/frecceModulo'
import { todayStr } from '../lib/dates'
import { partiNome } from '../lib/ordinamenti'
import { datiDaCodiceFiscale } from '../lib/codice-fiscale'
import { normalizeUrl, parseNumber } from '../lib/format'
import type { Anagrafica, Indirizzo, Link, PersonaPratica, Pratica, Recapiti, Recapito, RuoloPersona, Scadenza, Todo } from '../types'
import { ETICHETTE_EMAIL, ETICHETTE_INDIRIZZO, ETICHETTE_TELEFONO, TITOLI_PERSONA, leggiIndirizzi, leggiRecapiti, nomeRuolo, ruoliAnagrafica, scriviIndirizzi, scriviRecapiti } from '../lib/recapiti'
import { MAX_ATTORI, RUOLI_PROFESSIONISTA, idAttori, superaLimite, leggiPersone, ruoliIn, scriviPersone } from '../lib/persone'

/* ---------- Select pratica ---------- */
export function PraticaSelect({ value, onChange, allowNone = true, noneLabel = '— Nessuna pratica —', id, ariaLabel }: { value: number | null | undefined; onChange: (v: number | null) => void; allowNone?: boolean; noneLabel?: string; id?: string; ariaLabel?: string }) {
  const { pratiche, settings } = useData()
  const chiuse = useMemo(() => new Set(settings.stati_pratica.filter((s) => s.chiusa).map((s) => s.nome)), [settings.stati_pratica])
  const sorted = useMemo(() => [...pratiche].sort((a, b) => Number(chiuse.has(a.stato || '')) - Number(chiuse.has(b.stato || '')) || (b.numero || '').localeCompare(a.numero || '')), [pratiche, chiuse])
  return (
    <Select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} id={id} aria-label={ariaLabel}>
      {allowNone && <option value="">{noneLabel}</option>}
      {sorted.map((p) => <option key={p.id} value={p.id}>{p.numero ? p.numero + ' · ' : ''}{p.titolo}{chiuse.has(p.stato || '') ? ' (chiusa)' : ''}</option>)}
    </Select>
  )
}

/* ---------- Anagrafica ---------- */
const FORMA_SOCIETARIA = /(?:^|[\s,.])(?:s\.?\s?r\.?\s?l|s\.?\s?p\.?\s?a|s\.?\s?n\.?\s?c|s\.?\s?a\.?\s?s|soc\.?\s*coop|società|societa|studio|associazione|fondazione|onlus|consorzio|comune\s+di|ente|spa|srl|snc|sas)(?:$|[\s,.])/i
export function AnagraficaForm({ item, ruolo, onClose, onSaved }: { item?: Partial<Anagrafica>; ruolo?: Anagrafica['ruolo']; onClose: () => void; onSaved?: (a: Anagrafica) => void }) {
  const run = useAction()
  const { settings, pratiche } = useData()
  const ditta = settings.profilo === 'ditta'
  const L = settings.etichette
  const ruoli = ruoliAnagrafica(settings.profilo, settings.etichette)
  // per le ditte una vecchia «controparte» si propone come fornitore; la scelta resta all'utente
  const ruoloIniziale = item?.ruolo || ruolo || 'cliente'
  const [f, setF] = useState<Partial<Anagrafica>>({ tipo: 'persona', ...item, ruolo: ditta && ruoloIniziale === 'controparte' ? 'fornitore' : !ditta && (ruoloIniziale === 'fornitore' || ruoloIniziale === 'collaboratore') ? 'altro' : ruoloIniziale })
  const [rec, setRec] = useState<Recapiti>(() => { const r = leggiRecapiti(item); return { telefoni: r.telefoni.length ? r.telefoni : [{ etichetta: 'Cellulare', valore: '' }], email: r.email.length ? r.email : [{ etichetta: 'Personale', valore: '' }] } })
  const [indirizzi, setIndirizzi] = useState<Indirizzo[]>(() => leggiIndirizzi(item))
  // pratiche in cui il contatto compare, ciascuna con il suo ruolo lì: si aggiungono e si tolgono qui, si salvano con «Salva»
  const collegateIniziali = useMemo(() => (item?.id ? pratiche.flatMap((p) => ruoliIn(p, item.id!).map((ruolo) => ({ pratica_id: p.id, ruolo }))) : []), []) // eslint-disable-line react-hooks/exhaustive-deps -- fotografia all'apertura: è il termine di confronto al salvataggio
  const [collegate, setCollegate] = useState<{ pratica_id: number; ruolo: RuoloPersona }[]>(collegateIniziali)
  const [daCollegare, setDaCollegare] = useState<number | null>(null)
  const set = (k: keyof Anagrafica, v: any) => setF((x) => ({ ...x, [k]: v }))
  // la data di nascita si ricava dal codice fiscale, finché non la si scrive a mano
  const [dataDaCf, setDataDaCf] = useState(false)
  // il genere si propone dal codice fiscale finché non lo si sceglie a mano
  const sessoScelto = useRef(!!item?.sesso)
  const [sessoDaCf, setSessoDaCf] = useState(false)
  const [cfManuale, setCfManuale] = useState(item?.cf_automatico === 0 || (!!item?.codice_fiscale && item.cf_automatico !== 1))
  const { nome, cognome } = partiNome(f)
  const [calcolo, setCalcolo] = useState<typeof import('../lib/calcolo-cf') | null>(null)
  useEffect(() => { void import('../lib/calcolo-cf').then(setCalcolo) }, [])
  const nomeAmbiguo = !f.nome?.trim() && !f.cognome?.trim() && (f.denominazione || '').trim().split(/\s+/).length > 2
  const proposto = nomeAmbiguo || f.tipo === 'azienda' ? '' : calcolo?.calcolaCodiceFiscale(nome, cognome, f.data_nascita || '', f.luogo_nascita || '', f.sesso) || ''
  const automatico = f.tipo !== 'azienda' && !cfManuale
  const codice = automatico ? proposto : f.codice_fiscale || ''
  let aiutoCf = 'Per il calcolo servono nome, cognome, genere, data e comune o Stato di nascita.'
  if (cfManuale) aiutoCf = 'Codice inserito a mano.'
  else if (nomeAmbiguo) aiutoCf = 'Per un nominativo composto, specifica il nome o il cognome nei campi per il calcolo.'
  else if (proposto) aiutoCf = `Calcolato per ${nome} · ${cognome}. Puoi modificarlo a mano.`
  else if (calcolo && nome && cognome && f.sesso && f.data_nascita && f.luogo_nascita) aiutoCf = 'Controlla i dati di nascita. Per comuni omonimi specifica anche la provincia tra parentesi.'
  const setCodiceFiscale = (cf: string) => {
    setCfManuale(true)
    const dati = f.tipo !== 'azienda' ? datiDaCodiceFiscale(cf) : null
    const data = dati && (!f.data_nascita || dataDaCf), sesso = dati && !sessoScelto.current
    setF((x) => ({ ...x, codice_fiscale: cf, ...(data && { data_nascita: dati.data }), ...(sesso && { sesso: dati.sesso }) }))
    if (data) setDataDaCf(true)
    if (sesso) setSessoDaCf(true)
  }
  // finché non si sceglie il tipo a mano, una ragione sociale («… S.r.l.», «Studio …», «… Soc. Coop.») lo imposta su Società / Ente
  const tipoScelto = useRef(!!item?.tipo)
  const setNome = (v: string) => setF((x) => ({ ...x, denominazione: v, nome: null, cognome: null, ...(!tipoScelto.current && { tipo: FORMA_SOCIETARIA.test(v) ? 'azienda' : 'persona' }) }))
  const inSalvataggio = useRef(false)
  const save = async () => {
    if (!f.denominazione?.trim() || (automatico && !calcolo) || inSalvataggio.current) return
    inSalvataggio.current = true
    try {
      const chiave = (x: { pratica_id: number; ruolo: string }) => `${x.pratica_id}-${x.ruolo}`
      // 1.0.7: una pratica scelta nell'elenco ma non ancora aggiunta con «Collega» si collega lo stesso: era facile perderla
      const finali = daCollegare && !piena && !collegate.some((x) => x.pratica_id === daCollegare && x.ruolo === (f.ruolo || 'cliente')) ? [...collegate, { pratica_id: daCollegare, ruolo: (f.ruolo || 'cliente') as RuoloPersona }] : collegate
      const prima = new Set(collegateIniziali.map(chiave)), dopo = new Set(finali.map(chiave))
      const modifiche = [
        ...collegateIniziali.filter(x => !dopo.has(chiave(x))).map(x => ({ ...x, collega: false })),
        ...finali.filter(x => !prima.has(chiave(x))).map(x => ({ ...x, collega: true })),
      ]
      const contatto = { ...f, codice_fiscale: codice, cf_automatico: automatico ? 1 : 0, ...scriviRecapiti(rec), indirizzi: scriviIndirizzi(indirizzi), denominazione: f.denominazione.trim(),
        nome: f.tipo === 'azienda' ? null : f.nome?.trim() || null, cognome: f.tipo === 'azienda' ? null : f.cognome?.trim() || null,
        titolo: f.tipo === 'azienda' ? null : f.titolo?.trim() || null, sdi: f.sdi?.trim().toUpperCase() || null,
        luogo_nascita: f.tipo === 'azienda' ? null : f.luogo_nascita?.trim() || null, sesso: f.tipo === 'azienda' ? null : f.sesso === 'M' || f.sesso === 'F' ? f.sesso : null, data_nascita: f.tipo === 'azienda' ? null : f.data_nascita || null,
        rappresentante: f.tipo === 'azienda' ? f.rappresentante?.trim() || null : null }
      const r = await run(() => api.salvaContatto(contatto, modifiche), 'Salvato')
      if (r) { onSaved?.(r); onClose() }
    } finally {
      inSalvataggio.current = false
    }
  }
  const datalistTitoli = useId(), datalistIndirizzi = useId(), provinciaId = useId(), genereId = useId()
  const praticaDi = (id: number) => pratiche.find((p) => p.id === id)
  const destinataria = daCollegare ? praticaDi(daCollegare) : undefined
  const attoriDestinataria = idAttori(destinataria)
  const piena = attoriDestinataria.size >= MAX_ATTORI && !(item?.id && attoriDestinataria.has(item.id))
  // ruolo proposto nella pratica: quello che il contatto ha in rubrica
  const collega = () => { if (!daCollegare || piena) return; const ruolo = (f.ruolo || 'cliente') as RuoloPersona; setCollegate((l) => (l.some((x) => x.pratica_id === daCollegare && x.ruolo === ruolo) ? l : [...l, { pratica_id: daCollegare, ruolo }])); setDaCollegare(null) }
  const updInd = (i: number, patch: Partial<Indirizzo>) => setIndirizzi((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  return (
    <Modal title={f.id ? 'Modifica anagrafica' : 'Nuova anagrafica'} onClose={onClose} width={680} hasChanges={collegate !== collegateIniziali || !!daCollegare} subtitle={aiutoFrecce}
      footer={<><Btn variant="ghost" onClick={onClose}>Annulla</Btn><Btn variant="primary" onClick={save} disabled={!f.denominazione?.trim() || (automatico && !calcolo)}>Salva</Btn></>}>
      <form onKeyDown={navigaConFrecce} onSubmit={(e) => { e.preventDefault(); save() }}>
        <FormGrid>
          <Field label="Ruolo"><Segmented value={f.ruolo as string} onChange={(v) => set('ruolo', v)} options={ruoli.map((r) => ({ id: r.id, label: r.label }))} /></Field>
          <Field label="Tipo"><Segmented value={f.tipo as string} onChange={(v) => { tipoScelto.current = true; set('tipo', v) }} options={[{ id: 'persona', label: 'Persona fisica' }, { id: 'azienda', label: 'Società / Ente' }]} /></Field>
          {f.tipo !== 'azienda' && <Field label="Titolo" hint="Facoltativo: Avv., Ing., Dott.…">
            <Input list={datalistTitoli} value={f.titolo || ''} onChange={(e) => set('titolo', e.target.value)} placeholder="Nessuno" maxLength={30} />
            <datalist id={datalistTitoli}>{TITOLI_PERSONA.map((t) => <option key={t} value={t} />)}</datalist>
          </Field>}
          <Field label={f.tipo === 'azienda' ? 'Ragione sociale *' : 'Nome e cognome *'} span={f.tipo === 'azienda' ? 2 : undefined}><Input value={f.denominazione || ''} onChange={(e) => setNome(e.target.value)} required /></Field>
          <Field label="Codice fiscale" hint={f.tipo === 'azienda' ? undefined : aiutoCf}><Input value={codice} onChange={(e) => setCodiceFiscale(e.target.value.toUpperCase())} />{cfManuale && f.tipo !== 'azienda' && <Btn type="button" size="sm" onClick={() => setCfManuale(false)}>Usa calcolo automatico</Btn>}</Field>
          <Field label="Partita IVA"><Input value={f.partita_iva || ''} onChange={(e) => set('partita_iva', e.target.value)} /></Field>
          {f.tipo !== 'azienda' ? <>
            <div className="field riga-genere">
              <div><span className="riga-genere-nome" id={genereId}>Genere</span>
                <Segmented value={f.sesso || ''} etichettaDa={genereId} onChange={(v: string) => { sessoScelto.current = true; setSessoDaCf(false); set('sesso', v || null) }} options={[{ id: 'M', label: 'Uomo' }, { id: 'F', label: 'Donna' }, { id: '', label: 'Non specificato' }]} /></div>
              <span className="hint">{sessoDaCf ? 'Proposto dal codice fiscale: nei documenti «Il sottoscritto» o «La sottoscritta», «nato» o «nata»…' : 'Nei documenti: «Il sottoscritto» o «La sottoscritta», «nato» o «nata»…'}</span>
            </div>
            <Field label="Luogo di nascita"><Input value={f.luogo_nascita || ''} onChange={(e) => set('luogo_nascita', e.target.value)} placeholder="Comune (provincia) o Stato estero" maxLength={80} /></Field>
            <Field label="Data di nascita" hint={dataDaCf ? 'Ricavata dal codice fiscale' : undefined}><Input type="date" value={f.data_nascita || ''} max={todayStr()} onChange={(e) => { setDataDaCf(false); set('data_nascita', e.target.value) }} /></Field>
          </> : <Field label="Legale rappresentante" hint="Si compila da solo nei documenti, per esempio nella procura" span={2}><Input value={f.rappresentante || ''} onChange={(e) => set('rappresentante', e.target.value)} placeholder="Es. Mario Rossi" maxLength={120} /></Field>}
          {f.tipo !== 'azienda' && ((f.denominazione || '').trim().includes(' ') || f.nome || f.cognome) && <>
            <Field label="Nome per il calcolo e l’ordinamento"><Input placeholder={nome} value={f.nome || ''} onChange={e => set('nome', e.target.value)} /></Field>
            <Field label="Cognome per il calcolo e l’ordinamento" hint="Usato anche nel calcolo del codice fiscale. Specifica qui i cognomi composti."><Input placeholder={cognome} value={f.cognome || ''} onChange={e => set('cognome', e.target.value)} /></Field>
          </>}
          <Field label="Codice SDI" hint="Codice destinatario per la fattura elettronica (7 caratteri)"><Input value={f.sdi || ''} onChange={(e) => set('sdi', e.target.value.toUpperCase().replace(/\s/g, ''))} maxLength={7} placeholder="Es. M5UXCR1" /></Field>
          <Field label="PEC"><Input type="email" value={f.pec || ''} onChange={(e) => set('pec', e.target.value)} /></Field>
          <ElencoRecapiti titolo="Telefoni" tipo="tel" etichette={ETICHETTE_TELEFONO} righe={rec.telefoni} onChange={(telefoni) => setRec((r) => ({ ...r, telefoni }))} />
          <ElencoRecapiti titolo="Email" tipo="email" etichette={ETICHETTE_EMAIL} righe={rec.email} onChange={(email) => setRec((r) => ({ ...r, email }))} />
          <Field label="Indirizzo" span={2}><Input value={f.indirizzo || ''} onChange={(e) => set('indirizzo', e.target.value)} /></Field>
          <div className="riga-luogo">
            <Field label="CAP"><Input value={f.cap || ''} onChange={(e) => set('cap', e.target.value)} maxLength={5} inputMode="numeric" /></Field>
            <Field label="Città"><Input value={f.citta || ''} onChange={(e) => set('citta', e.target.value)} /></Field>
            <Field label="Provincia" id={provinciaId}><Input maxLength={2} placeholder="PR" value={f.provincia || ''} onChange={(e) => set('provincia', e.target.value.toUpperCase())} /></Field>
          </div>
          <fieldset className="recapiti" style={{ gridColumn: '1 / -1' }}>
            <legend>Altri indirizzi</legend>
            {indirizzi.map((x, i) => <div key={i} className="indirizzo-riga">
              <Input list={datalistIndirizzi} value={x.etichetta} onChange={(e) => updInd(i, { etichetta: e.target.value })} placeholder="Etichetta" aria-label={`Etichetta dell'indirizzo ${i + 2}`} maxLength={40} />
              <Input value={x.indirizzo} onChange={(e) => updInd(i, { indirizzo: e.target.value })} placeholder="Via e numero civico" aria-label={`Indirizzo ${i + 2}`} />
              <button type="button" className="icon-btn" aria-label={`Togli l'indirizzo ${i + 2}`} title="Togli" onClick={() => setIndirizzi((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              <div className="indirizzo-luogo">
                <Input value={x.cap} onChange={(e) => updInd(i, { cap: e.target.value })} placeholder="CAP" aria-label={`CAP dell'indirizzo ${i + 2}`} maxLength={5} inputMode="numeric" />
                <Input value={x.citta} onChange={(e) => updInd(i, { citta: e.target.value })} placeholder="Città" aria-label={`Città dell'indirizzo ${i + 2}`} />
                <Input value={x.provincia} onChange={(e) => updInd(i, { provincia: e.target.value.toUpperCase() })} placeholder="PR" aria-label={`Provincia dell'indirizzo ${i + 2}`} maxLength={2} />
              </div>
            </div>)}
            <datalist id={datalistIndirizzi}>{ETICHETTE_INDIRIZZO.map((t) => <option key={t} value={t} />)}</datalist>
            <Btn type="button" size="sm" variant="ghost" onClick={() => setIndirizzi((l) => [...l, { etichetta: f.tipo === 'azienda' ? 'Sede operativa' : 'Domicilio', indirizzo: '', cap: '', citta: '', provincia: '' }])}><Plus size={14} /> Aggiungi un indirizzo</Btn>
          </fieldset>
          <fieldset className="recapiti" style={{ gridColumn: '1 / -1' }}>
            <legend>{L.pratiche} collegate</legend>
            {collegate.length > 0 && <ul className="chips-lista collegate-lista">
              {collegate.map((x) => { const p = praticaDi(x.pratica_id); return p && <li key={`${x.pratica_id}-${x.ruolo}`} className="chip static"><span>{p.numero ? p.numero + ' · ' : ''}{p.titolo} <span className="muted">· {nomeRuolo(x.ruolo, settings.profilo, L)}</span></span><button type="button" aria-label={`Scollega da ${p.titolo}`} title="Scollega" onClick={() => setCollegate((l) => l.filter((y) => y !== x))}>×</button></li> })}
            </ul>}
            <div className="recapito-riga collegate-riga">
              <div style={{ flex: 1, minWidth: 0 }}><PraticaSelect value={daCollegare} onChange={setDaCollegare} noneLabel={`Scegli ${L.pratica.toLowerCase()}…`} ariaLabel={`${L.pratica} da collegare`} /></div>
              <Btn type="button" size="sm" onClick={collega} disabled={!daCollegare || piena}><Plus size={14} /> Collega</Btn>
            </div>
            {piena && <span className="hint" role="status">Questa {L.pratica.toLowerCase()} ha già raggiunto il limite di {MAX_ATTORI} contatti.</span>}
            <span className="hint">Il contatto entra nella {L.pratica.toLowerCase()} con il ruolo scelto qui sopra ({nomeRuolo(String(f.ruolo), settings.profilo, L)}).</span>
          </fieldset>
          <Field label="Note" span={2}><Textarea value={f.note || ''} onChange={(e) => set('note', e.target.value)} /></Field>
        </FormGrid>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/** Più telefoni o più email, ciascuno con un'etichetta: una di quelle proposte oppure un nome a piacere («Personalizzato»). */
function ElencoRecapiti({ titolo, tipo, etichette, righe, onChange }: { titolo: string; tipo: 'tel' | 'email'; etichette: string[]; righe: Recapito[]; onChange: (r: Recapito[]) => void }) {
  const upd = (i: number, patch: Partial<Recapito>) => onChange(righe.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  // un'etichetta che non è tra quelle proposte è personalizzata: si scrive nel campo accanto
  const [libere, setLibere] = useState<Set<number>>(() => new Set(righe.map((r, i) => (r.etichetta && !etichette.includes(r.etichetta) ? i : -1)).filter((i) => i >= 0)))
  return <fieldset className="recapiti" style={{ gridColumn: '1 / -1' }}>
    <legend>{titolo}</legend>
    {righe.map((r, i) => {
      const libera = libere.has(i)
      return <div key={i} className="recapito-riga">
        <Select value={libera ? '__altro' : r.etichetta || etichette[0]} aria-label={`Etichetta ${titolo.toLowerCase()} ${i + 1}`} onChange={(e) => {
          const v = e.target.value
          setLibere((s) => { const n = new Set(s); if (v === '__altro') n.add(i); else n.delete(i); return n })
          upd(i, { etichetta: v === '__altro' ? '' : v })
        }}>{etichette.map((x) => <option key={x} value={x}>{x}</option>)}<option value="__altro">Personalizzato…</option></Select>
        {libera && <Input style={{ width: 140, flex: 'none' }} value={r.etichetta} onChange={(e) => upd(i, { etichetta: e.target.value })} placeholder="Nome dell’etichetta" aria-label={`Nome dell'etichetta ${i + 1}`} maxLength={40} />}
        <Input style={{ flex: 1, minWidth: 0, width: 'auto' }} type={tipo} value={r.valore} onChange={(e) => upd(i, { valore: e.target.value })} placeholder={tipo === 'tel' ? '+39 …' : 'nome@esempio.it'} aria-label={`${titolo} ${i + 1}`} />
        <button type="button" className="icon-btn" aria-label={`Togli ${titolo.toLowerCase()} ${i + 1}`} title="Togli" onClick={() => { onChange(righe.filter((_, j) => j !== i)); setLibere((s) => new Set([...s].filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)))) }}><Trash2 size={14} /></button>
      </div>
    })}
    <Btn type="button" size="sm" variant="ghost" onClick={() => onChange([...righe, { etichetta: etichette[righe.length % etichette.length] || etichette[0], valore: '' }])}><Plus size={14} /> Aggiungi {tipo === 'tel' ? 'un telefono' : 'un’email'}</Btn>
  </fieldset>
}

/* ---------- Pratica ---------- */
function AvvisoConflitto({ conflitti }: { conflitti: Conflitto[] }) {
  const { go } = useNav() // prima di ogni return: lo stesso numero di hook a ogni render
  if (!conflitti.length) return null
  return (
    <div className="conflitto" role="alert">
      <AlertTriangle size={14} aria-hidden /> <span><b>Possibile conflitto di interessi:</b> {conflitti[0].contatto.denominazione} risulta {conflitti[0].ruoloAltrove === 'controparte' ? 'controparte' : 'cliente'} in {conflitti.slice(0, 3).map((c, i) => <span key={c.pratica.id}>{i > 0 && ', '}<button type="button" className="link-btn" onClick={() => go({ page: 'pratica', id: c.pratica.id })}>{c.pratica.numero || c.pratica.titolo}</button></span>)}{conflitti.length > 3 ? ` e altre ${conflitti.length - 3}` : ''}. Verifica prima di accettare l'incarico.</span>
    </div>
  )
}

/** Le righe già compilate caricano la rubrica completa solo durante la scelta. */
function PersonaSelect({ id, indice, onChange }: { id: number | null; indice: number; onChange: (id: number | null) => void }) {
  const { anagrafica, anagraficaById } = useData()
  const [aperto, setAperto] = useState(false)
  const selezionata = id ? anagraficaById.get(id) : undefined
  const opzioni = aperto || !id ? anagrafica : selezionata ? [selezionata] : []
  return <Select value={id ?? ''} aria-label={`Persona ${indice + 1}`}
    onFocus={() => setAperto(true)} onBlur={() => setAperto(false)}
    onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}>
    <option value="">Scegli dalla rubrica…</option>
    {opzioni.map(a => <option key={a.id} value={a.id}>{a.denominazione}</option>)}
  </Select>
}

export function PraticaForm({ item, onClose, onSaved }: { item?: Partial<Pratica>; onClose: () => void; onSaved?: (p: Pratica) => void }) {
  const run = useAction()
  const { anagrafica, settings, pratiche, anagraficaById } = useData()
  const [f, setF] = useState<Partial<Pratica>>({
    colore: settings.palette[Math.floor(Math.random() * settings.palette.length)] || '#3b82f6',
    stato: settings.stati_pratica[0]?.nome, tipo: settings.tipi_pratica[0], data_apertura: todayStr(), ...item,
  })
  // `nuovo`: per chi si sta creando l'anagrafica (cliente, controparte o la riga n delle altre persone)
  const [nuovo, setNuovo] = useState<null | 'cliente' | 'controparte' | number>(null)
  const [selezioneAperta, setSelezioneAperta] = useState(false)
  const [iniziali] = useState(() => leggiPersone(item))
  const [persone, setPersone] = useState<{ id: number | null; ruolo: RuoloPersona }[]>(iniziali)
  const attoriOriginali = useMemo(() => idAttori(item), [item])
  const attori = idAttori(f, persone)
  const troppi = superaLimite(attoriOriginali, attori)
  const promuoviCliente = (id: number) => {
    const precedente = f.cliente_id
    setF(x => ({ ...x, cliente_id: id }))
    setPersone(lista => {
      const altre = lista.filter(x => x.id !== id || x.ruolo !== 'cliente')
      if (precedente && !altre.some(x => x.id === precedente && x.ruolo === 'cliente')) altre.push({ id: precedente, ruolo: 'cliente' })
      return altre
    })
  }
  const updPersona = (i: number, patch: Partial<{ id: number | null; ruolo: RuoloPersona }>) => setPersone((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const set = (k: keyof Pratica, v: any) => setF((x) => ({ ...x, [k]: v }))
  const L = settings.etichette
  const forense = settings.profilo === 'avvocato'
  const ruoliPersona: RuoloPersona[] = forense ? ['cliente', 'controparte', 'collaboratore', 'fornitore', 'altro'] : ['cliente', 'fornitore', 'collaboratore', 'altro']
  const ruoloValido = (r: string | undefined): RuoloPersona => (ruoliPersona.includes(r as RuoloPersona) ? r as RuoloPersona : r === 'controparte' ? 'fornitore' : 'altro')
  const datalistRuoli = useId()
  const conflittiPer = useMemo(() => indiceConflitti(forense ? pratiche : [], anagraficaById, f.id), [forense, pratiche, anagraficaById, f.id])
  const avvisi = useMemo(() => {
    const trovati = new Map<string, Conflitto[]>()
    for (const { id, ruolo } of [{ id: f.cliente_id, ruolo: 'cliente' }, { id: f.controparte_id, ruolo: 'controparte' }, ...persone]) {
      if (!id || (ruolo !== 'cliente' && ruolo !== 'controparte')) continue
      const k = `${id}-${ruolo}`
      if (!trovati.has(k)) trovati.set(k, conflittiPer(anagraficaById.get(id), ruolo))
    }
    return [...trovati].filter(([, conflitti]) => conflitti.length)
  }, [persone, f.cliente_id, f.controparte_id, conflittiPer, anagraficaById])
  // tutte le anagrafiche in entrambi gli elenchi: una persona può essere cliente qui e controparte altrove (e allora scatta l'avviso di conflitto)
  const clienti = anagrafica, controparti = anagrafica
  const nomeCliente = anagraficaById.get(f.cliente_id ?? 0)?.denominazione
  const nomeControparte = anagraficaById.get(f.controparte_id ?? 0)?.denominazione
  const titoloSuggerito = forense && !item?.id && nomeCliente
    ? [nomeControparte ? `${nomeCliente} / ${nomeControparte}` : nomeCliente, f.tipo].filter(Boolean).join(' - ')
    : ''
  const titolo = (f.titolo ?? titoloSuggerito).trim()
  const inSalvataggio = useRef(false)
  const save = async () => {
    if (!titolo || troppi || inSalvataggio.current) return
    const obj: Partial<Pratica> = { ...f, titolo, ruolo: f.ruolo?.trim() || null, persone: scriviPersone(persone.filter((x): x is PersonaPratica => !!x.id && x.id !== (x.ruolo === 'cliente' ? f.cliente_id : x.ruolo === 'controparte' ? f.controparte_id : 0))), valore: f.valore === undefined || f.valore === null || (f.valore as any) === '' ? null : parseNumber(f.valore as any) }
    const closed = settings.stati_pratica.find((s) => s.nome === obj.stato)?.chiusa
    if (closed && !obj.data_chiusura) obj.data_chiusura = todayStr()
    if (!closed) obj.data_chiusura = null
    inSalvataggio.current = true
    try {
      const r = await run(() => api.salvaPratica(obj, item), 'Pratica salvata')
      if (r) { onSaved?.(r); onClose() }
    } finally {
      inSalvataggio.current = false
    }
  }
  return (
    <>
      <Modal title={f.id ? `Modifica ${L.pratica.toLowerCase()}` : nuovoNome(L.pratica)} onClose={onClose} width={700} hasChanges={persone !== iniziali} subtitle={aiutoFrecce}
        footer={<><Btn variant="ghost" onClick={onClose}>Annulla</Btn><Btn variant="primary" onClick={save} disabled={!titolo || troppi}>Salva</Btn></>}>
        <form onKeyDown={navigaConFrecce} onSubmit={(e) => { e.preventDefault(); save() }}>
          <FormGrid>
            <Field label="Titolo *" span={2} hint={forense && !item?.id ? 'Il titolo proposto usa cliente, eventuale controparte e tipologia. Puoi scrivere un titolo diverso.' : undefined}>
              <Input value={f.titolo ?? titoloSuggerito} onChange={e => set('titolo', e.target.value)}
                placeholder={titoloSuggerito || (forense ? 'CLIENTE / CONTROPARTE - TIPO DI CAUSA' : 'Es. Ristrutturazione uffici')} required />
            </Field>
            <Field label="Numero" hint="Generato automaticamente se vuoto"><Input value={f.numero || ''} onChange={(e) => set('numero', e.target.value)} placeholder="2026/001" /></Field>
            <Field label="Stato"><Select value={f.stato || ''} onChange={(e) => set('stato', e.target.value)}>{settings.stati_pratica.map((s) => <option key={s.nome}>{s.nome}</option>)}</Select></Field>
            <Field label={L.cliente}>
              <div className="row">
                <Select value={f.cliente_id ?? ''} onChange={(e) => set('cliente_id', e.target.value ? Number(e.target.value) : null)}>
                  <option value="">—</option>{clienti.map((a) => <option key={a.id} value={a.id}>{a.denominazione}</option>)}
                </Select>
                <Btn type="button" size="sm" title="Nuova anagrafica" onClick={() => setNuovo('cliente')}><Plus size={14} /></Btn>
              </div>
            </Field>
            <Field label={L.controparte}>
              <div className="row">
                <Select value={f.controparte_id ?? ''} onChange={(e) => set('controparte_id', e.target.value ? Number(e.target.value) : null)}>
                  <option value="">—</option>{controparti.map((a) => <option key={a.id} value={a.id}>{a.denominazione}</option>)}
                </Select>
                <Btn type="button" size="sm" title="Nuova anagrafica" onClick={() => setNuovo('controparte')}><Plus size={14} /></Btn>
              </div>
            </Field>
            {avvisi.length > 0 && <div style={{ gridColumn: 'span 2' }}>{avvisi.map(([key, conflitti]) => <AvvisoConflitto key={key} conflitti={conflitti} />)}</div>}
            <fieldset className="recapiti" style={{ gridColumn: '1 / -1' }}>
              <legend>Altri contatti</legend>
              <span className="hint" role="status">{attori.size} contatti distinti · massimo {MAX_ATTORI}.{troppi ? ' Riduci la selezione prima di salvare.' : attori.size > MAX_ATTORI ? ' Pratica preesistente: puoi mantenere o rimuovere i contatti già presenti.' : ''}</span>
              {persone.map((x, i) => <div key={i} className="recapito-riga persona-riga">
                <PersonaSelect id={x.id} indice={i} onChange={id => updPersona(i, { id, ...(id && { ruolo: ruoloValido(anagraficaById.get(id)?.ruolo) }) })} />
                <Select value={x.ruolo} aria-label={`Ruolo del contatto ${i + 1}`} onChange={(e) => updPersona(i, { ruolo: e.target.value as RuoloPersona })}>
                  {ruoliPersona.map((r) => <option key={r} value={r}>{nomeRuolo(r, settings.profilo, L)}</option>)}
                </Select>
                {x.id && x.ruolo === 'cliente' && x.id !== f.cliente_id && <Btn type="button" size="sm" onClick={() => promuoviCliente(x.id!)}>Imposta come principale</Btn>}
                <Btn type="button" size="sm" title="Nuova anagrafica" aria-label={`Nuova anagrafica per il contatto ${i + 1}`} onClick={() => setNuovo(i)}><Plus size={14} /></Btn>
                <button type="button" className="icon-btn" aria-label={`Togli il contatto ${i + 1}`} title="Togli" onClick={() => setPersone((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </div>)}
              <div className="row wrap">
                <Btn type="button" size="sm" onClick={() => setSelezioneAperta(true)}>Seleziona contatti…</Btn>
                <Btn type="button" size="sm" variant="ghost" onClick={() => setPersone((l) => [...l, { id: null, ruolo: 'cliente' }])}><Plus size={14} /> Aggiungi contatti</Btn>
              </div>
              {!persone.length && <span className="hint">{forense ? `Altri ${L.clienti.toLowerCase()}, controparti, colleghi e consulenti che seguono la ${L.pratica.toLowerCase()} con te.` : `Altri clienti, fornitori e collaboratori che lavorano a questa ${L.pratica.toLowerCase()}.`}</span>}
            </fieldset>
            <Field label="Tipologia">
              <Select value={f.tipo || ''} onChange={(e) => set('tipo', e.target.value)}>
                <option value="">—</option>{[...new Set([...settings.tipi_pratica, ...(f.tipo ? [f.tipo] : [])])].map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="Il tuo ruolo" hint={forense ? 'Facoltativo: Difensore, Domiciliatario, Arbitro…' : 'Facoltativo: Progettista, Direttore dei lavori, CTU…'}>
              <Input list={datalistRuoli} value={f.ruolo || ''} onChange={(e) => set('ruolo', e.target.value)} maxLength={60} />
              <datalist id={datalistRuoli}>{RUOLI_PROFESSIONISTA[forense ? 'avvocato' : 'ditta'].map((r) => <option key={r} value={r} />)}</datalist>
            </Field>
            <Field label="Priorità"><Segmented value={String(f.priorita ?? 1)} onChange={(v) => set('priorita', Number(v))} options={[{ id: '0', label: <><Priorita valore={0} /> Bassa</> }, { id: '1', label: <><Priorita valore={1} /> Media</> }, { id: '2', label: <><Priorita valore={2} /> Alta</> }]} /></Field>
            <Field label="Valore (€)"><Input inputMode="decimal" value={f.valore ?? ''} onChange={(e) => set('valore', e.target.value as any)} placeholder="0,00" /></Field>
            <Field label={L.autorita}><Input value={f.autorita || ''} onChange={(e) => set('autorita', e.target.value)} placeholder={forense ? 'Es. Tribunale di Milano' : ''} /></Field>
            {forense
              ? <Field label={L.rg}><Input value={f.rg || ''} onChange={(e) => set('rg', e.target.value)} placeholder="1234/2026" /></Field>
              : <Field label={L.rg}><Input value={f.rg || ''} onChange={(e) => set('rg', e.target.value)} /></Field>}
            <Field label={L.giudice}><Input value={f.giudice || ''} onChange={(e) => set('giudice', e.target.value)} /></Field>
            <Field label="Data apertura"><Input type="date" value={f.data_apertura || ''} onChange={(e) => set('data_apertura', e.target.value)} /></Field>
            <Field label="Colore della pratica" span={2} hint="Usato in elenchi, agenda e scadenze per riconoscerla a colpo d'occhio"><ColorPicker value={f.colore || '#3b82f6'} onChange={(c) => set('colore', c)} /></Field>
            <Field label="Descrizione" span={2}><Textarea rows={4} value={f.descrizione || ''} onChange={(e) => set('descrizione', e.target.value)} /></Field>
          </FormGrid>
          <button type="submit" hidden />
        </form>
      </Modal>
      {selezioneAperta && <SelezioneContatti ruoli={ruoliPersona} originali={attoriOriginali}
        presenti={[{ id: f.cliente_id, ruolo: 'cliente' }, { id: f.controparte_id, ruolo: 'controparte' }, ...persone]}
        onClose={() => setSelezioneAperta(false)} onAggiungi={scelti => {
          setPersone(l => [...l, ...scelti])
          setSelezioneAperta(false)
        }} />}
      {nuovo !== null && <AnagraficaForm ruolo={typeof nuovo === 'number' ? persone[nuovo]?.ruolo : nuovo} onClose={() => setNuovo(null)} onSaved={(a) => {
        if (typeof nuovo === 'number') { updPersona(nuovo, { id: a.id }); return }
        // con un cliente (o una controparte) già scelto, il nuovo contatto si aggiunge agli altri contatti invece di sostituirlo
        const attuale = nuovo === 'cliente' ? f.cliente_id : f.controparte_id
        if (attuale && attuale !== a.id) setPersone((l) => (l.some((x) => x.id === a.id && x.ruolo === nuovo) ? l : [...l, { id: a.id, ruolo: nuovo }]))
        else set(nuovo === 'cliente' ? 'cliente_id' : 'controparte_id', a.id)
      }} />}
    </>
  )
}

/* ---------- Scadenza / udienza / appuntamento ---------- */
/** Promemoria come elenco di menù a tendina: uno per avviso, con + per aggiungerne altri. */
export function PromemoriaElenco({ value, onChange, vuoto = 'Nessun avviso.' }: { value: number[]; onChange: (v: number[]) => void; vuoto?: string }) {
  const id = useFieldId()
  const libera = PROMEMORIA_OPZIONI.find((o) => !value.includes(o.v))
  return (
    <div className="promemoria-righe">
      {value.map((v, i) => (
        <div key={i} className="row">
          <select id={i === 0 ? id : undefined} aria-label={`Avviso ${i + 1}`} value={v} onChange={(e) => onChange(value.map((x, j) => (j === i ? Number(e.target.value) : x)))}>
            {PROMEMORIA_OPZIONI.filter((o) => o.v === v || !value.includes(o.v)).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
          <button type="button" className="icon-btn" aria-label={`Rimuovi avviso «${PROMEMORIA_OPZIONI.find((o) => o.v === v)?.l ?? v}»`} title="Rimuovi avviso" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
        </div>
      ))}
      {!value.length && <p className="muted small">{vuoto}</p>}
      {libera && <div><Btn type="button" size="sm" id={value.length ? undefined : id} onClick={() => onChange([...value, libera.v])}><Plus size={14} /> Aggiungi avviso</Btn></div>}
    </div>
  )
}

export function ScadenzaForm({ item, praticaId, onClose, onSaved }: { item?: Partial<Scadenza>; praticaId?: number | null; onClose: () => void; onSaved?: (s: Scadenza) => void }) {
  const run = useAction()
  const { settings, praticaById } = useData()
  const initDate = item?.data_ora?.slice(0, 10) || todayStr()
  const [f, setF] = useState<Partial<Scadenza>>({ tipo: 'scadenza', pratica_id: praticaId ?? null, tutto_il_giorno: 0, ...item })
  const [date, setDate] = useState(initDate)
  const [time, setTime] = useState(item?.data_ora && item.data_ora.length > 10 ? item.data_ora.slice(11, 16) : '09:00')
  const [prom, setProm] = useState<number[]>(() => {
    if (item?.promemoria) { try { return JSON.parse(item.promemoria) } catch { return [] } }
    return item?.id ? [] : settings.promemoria_default
  })
  const set = (k: keyof Scadenza, v: any) => setF((x) => ({ ...x, [k]: v }))
  const allDay = !!f.tutto_il_giorno
  const save = async () => {
    if (!f.titolo?.trim() || !date) return
    const r = await run(() => api.save<Scadenza>('scadenze', { ...f, titolo: f.titolo!.trim(), data_ora: allDay ? date : `${date}T${time || '09:00'}`, promemoria: prom }), 'Salvato')
    if (r) { onSaved?.(r); onClose() }
  }
  const col = f.pratica_id ? praticaById.get(f.pratica_id)?.colore : undefined
  return (
    <Modal title={f.id ? 'Modifica scadenza' : 'Nuova scadenza'} onClose={onClose} width={620}
      footer={<><Btn variant="ghost" onClick={onClose}>Annulla</Btn><Btn variant="primary" onClick={save} disabled={!f.titolo?.trim() || !date}>Salva</Btn></>}>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <FormGrid>
          <Field label="Tipo" span={2}>
            <Segmented value={f.tipo as string} onChange={(v) => set('tipo', v)} options={Object.entries({ ...tipiScadenza(settings.profilo), ...(f.tipo && !tipiScadenza(settings.profilo)[f.tipo] ? { [f.tipo]: { label: f.tipo === 'udienza' ? 'Udienza' : f.tipo, icon: '' } } : {}) }).map(([id, t]) => ({ id, label: t.label }))} />
          </Field>
          <Field label="Titolo *" span={2}><Input value={f.titolo || ''} onChange={(e) => set('titolo', e.target.value)} placeholder="Es. Deposito memoria ex art. 183 c.p.c." required /></Field>
          <Field label="Pratica" span={2}>
            <div className="row">{col && <span className="dot" style={{ background: col, width: 12, height: 12 }} />}<PraticaSelect value={f.pratica_id} onChange={(v) => set('pratica_id', v)} /></div>
          </Field>
          <Field label="Data *"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
          <Field label="Ora">
            <div className="row">
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={allDay} />
              <label className="check"><input type="checkbox" checked={allDay} onChange={(e) => set('tutto_il_giorno', e.target.checked ? 1 : 0)} /> Tutto il giorno</label>
            </div>
          </Field>
          <Field label="Luogo" span={2}><Input value={f.luogo || ''} onChange={(e) => set('luogo', e.target.value)} placeholder="Es. Aula 12, Tribunale di Milano" /></Field>
          <Field label="Avvisami" span={2} hint={allDay ? `Per eventi “tutto il giorno” gli avvisi si basano sulle ore ${String(settings.ora_default_giornata).padStart(2, '0')}:00` : undefined}>
            <PromemoriaElenco value={prom} onChange={setProm} />
          </Field>
          <Field label="Note" span={2}><Textarea value={f.note || ''} onChange={(e) => set('note', e.target.value)} /></Field>
          {f.id && <Field label="Stato" span={2}><label className="check"><input type="checkbox" checked={!!f.completata} onChange={(e) => set('completata', e.target.checked ? 1 : 0)} /> Completata</label></Field>}
        </FormGrid>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/* ---------- To-do ---------- */
const TODO_PROM = [
  { v: '', l: 'Nessun avviso' }, { v: '0', l: 'Alla scadenza' }, { v: '60', l: '1 ora prima' }, { v: '1440', l: '1 giorno prima' },
  { v: '2880', l: '2 giorni prima' }, { v: '10080', l: '1 settimana prima' },
]
export function TodoForm({ item, praticaId, onClose, onSaved }: { item?: Partial<Todo>; praticaId?: number | null; onClose: () => void; onSaved?: (t: Todo) => void }) {
  const run = useAction()
  const [f, setF] = useState<Partial<Todo>>({ priorita: 1, pratica_id: praticaId ?? null, promemoria_min: null, ...item })
  const [date, setDate] = useState(item?.scadenza?.slice(0, 10) || '')
  const [time, setTime] = useState(item?.scadenza && item.scadenza.length > 10 ? item.scadenza.slice(11, 16) : '')
  const set = (k: keyof Todo, v: any) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    if (!f.titolo?.trim()) return
    const scadenza = date ? (time ? `${date}T${time}` : date) : null
    const r = await run(() => api.save<Todo>('todos', { ...f, titolo: f.titolo!.trim(), scadenza, promemoria_min: scadenza ? f.promemoria_min : null }), 'Salvato')
    if (r) { onSaved?.(r); onClose() }
  }
  return (
    <Modal title={f.id ? 'Modifica compito' : 'Nuovo compito'} onClose={onClose} width={560}
      footer={<><Btn variant="ghost" onClick={onClose}>Annulla</Btn><Btn variant="primary" onClick={save} disabled={!f.titolo?.trim()}>Salva</Btn></>}>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <FormGrid>
          <Field label="Compito *" span={2}><Input value={f.titolo || ''} onChange={(e) => set('titolo', e.target.value)} required /></Field>
          {!praticaId && <Field label="Pratica" span={2}><PraticaSelect value={f.pratica_id} onChange={(v) => set('pratica_id', v)} /></Field>}
          <Field label="Scadenza"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Ora (facoltativa)"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={!date} /></Field>
          <Field label="Avviso"><Select value={f.promemoria_min ?? ''} disabled={!date} onChange={(e) => set('promemoria_min', e.target.value === '' ? null : Number(e.target.value))}>{TODO_PROM.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</Select></Field>
          <Field label="Priorità"><Segmented value={String(f.priorita)} onChange={(v) => set('priorita', Number(v))} options={[{ id: '0', label: 'Bassa' }, { id: '1', label: 'Normale' }, { id: '2', label: 'Alta' }]} /></Field>
          <Field label="Note" span={2}><Textarea value={f.note || ''} onChange={(e) => set('note', e.target.value)} /></Field>
        </FormGrid>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/* ---------- Collegamento a sito ---------- */
export function LinkForm({ item, praticaId, onClose }: { item?: Partial<Link>; praticaId?: number | null; onClose: () => void }) {
  const run = useAction()
  const [f, setF] = useState<Partial<Link>>({ pratica_id: praticaId ?? null, ...item })
  const set = (k: keyof Link, v: any) => setF((x) => ({ ...x, [k]: v }))
  const valid = !!f.titolo?.trim() && !!f.url?.trim() && /\./.test(f.url || '')
  const save = async () => {
    if (!valid) return
    const url = normalizeUrl(f.url!)
    try { const u = new URL(url); if (!['http:', 'https:', 'mailto:'].includes(u.protocol)) throw new Error() } catch { await run(async () => { throw new Error('Indirizzo non valido') }); return }
    const r = await run(() => api.save('link', { ...f, titolo: f.titolo!.trim(), url }), 'Collegamento salvato')
    if (r) onClose()
  }
  return (
    <Modal title={f.id ? 'Modifica collegamento' : 'Nuovo collegamento'} onClose={onClose} width={520}
      footer={<><Btn variant="ghost" onClick={onClose}>Annulla</Btn><Btn variant="primary" onClick={save} disabled={!valid}>Salva</Btn></>}>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <FormGrid cols={1}>
          <Field label="Nome *"><Input value={f.titolo || ''} onChange={(e) => set('titolo', e.target.value)} required /></Field>
          <Field label="Indirizzo del sito *"><Input value={f.url || ''} onChange={(e) => set('url', e.target.value)} placeholder="https://…" required /></Field>
          <Field label="Descrizione"><Input value={f.descrizione || ''} onChange={(e) => set('descrizione', e.target.value)} /></Field>
          {!praticaId && <Field label="Collega a una pratica (facoltativo)"><PraticaSelect value={f.pratica_id} onChange={(v) => set('pratica_id', v)} /></Field>}
        </FormGrid>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
