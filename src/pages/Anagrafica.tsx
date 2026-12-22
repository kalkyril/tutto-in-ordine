import { usePagination } from '../components/Pagination'
import { Fragment, useMemo, useState } from 'react'
import { Building2, Columns3, LayoutGrid, List, Mail, PanelLeft, Pencil, Phone, Plus, Search, Trash2, User, Users } from 'lucide-react'
import { nomeInColonna, ordineContatti } from '../lib/ordinamenti'
import { loadPref, savePref } from '../lib/stats'
import { api } from '../api'
import { useRicercaContatti } from '../lib/useRicercaContatti'
import { useData } from '../store'
import { useNav } from '../nav'
import { useEditors } from '../components/editors'
import { indiceConflitti } from '../lib/conflitti'
import { Btn, ColorDot, Empty, Modal, PageHeader, Pill, Segmented, useAction, useFeedback } from '../components/ui'
import { indirizzoInRiga, leggiIndirizzi, leggiRecapiti, nomeConTitolo, nomeRuolo, ruoliAnagrafica } from '../lib/recapiti'
import { idAttori, ruoliIn } from '../lib/persone'
import { fmtDate } from '../lib/dates'
import type { Anagrafica } from '../types'

type R = 'tutti' | 'cliente' | 'controparte' | 'fornitore' | 'collaboratore' | 'altro'
/** 1.0.8: rubrica con il dettaglio accanto, oppure schede, elenco e colonne per ruolo come in Pratiche e Parcelle. */
type Vista = 'rubrica' | 'schede' | 'elenco' | 'ruoli'

export default function AnagraficaPage({ id }: { id?: number }) {
  const { anagrafica, pratiche, settings, anagraficaById } = useData()
  const { go } = useNav()
  const ed = useEditors()
  const run = useAction()
  const { confirm } = useFeedback()
  const L = settings.etichette
  const [q, setQ] = useState('')
  const [ruolo, setRuolo] = useState<R>('tutti')
  const [ordine, setOrdine] = useState<'nome' | 'cognome'>(() => loadPref('anagrafica.ordine', 'nome'))
  const [sel, setSel] = useState<number | null>(id ?? null)
  const [vista, setVistaS] = useState<Vista>(() => { const v = loadPref<Vista>('anagrafica.vista', 'rubrica'); return ['rubrica', 'schede', 'elenco', 'ruoli'].includes(v) ? v : 'rubrica' })
  const setVista = (v: Vista) => { setVistaS(v); savePref('anagrafica.vista', v); if (v !== 'rubrica') setSel(null) }
  const [limiti, setLimiti] = useState<Record<string, number>>({})
  const ditta = settings.profilo === 'ditta'
  // per le ditte le vecchie «controparti» (fornitore o altro) compaiono tra i fornitori
  const risultati = useRicercaContatti(anagrafica, q, pratiche)
  const rows = useMemo(() => risultati.filter(a => ruolo === 'tutti' || a.ruolo === ruolo ||
    (ditta && ruolo === 'fornitore' && a.ruolo === 'controparte')).sort((a, b) => ordineContatti(a, b, ordine)), [risultati, ruolo, ditta, ordine])
  const nomeR = (r: string) => nomeRuolo(r, settings.profilo, L)
  const { visible, controls } = usePagination(rows, JSON.stringify([q, ruolo, ordine, vista]))
  // fuori dalla rubrica il dettaglio si apre in una finestra, solo per il contatto scelto
  const cur = vista === 'rubrica' ? rows.find((a) => a.id === sel) || visible[0] : sel ? anagraficaById.get(sel) : undefined
  const conflittiPer = useMemo(() => indiceConflitti(ditta ? [] : pratiche, anagraficaById), [ditta, pratiche, anagraficaById])
  const comeCliente = useMemo(() => conflittiPer(cur, 'controparte').map(c => c.pratica), [cur, conflittiPer])
  const comeControparte = useMemo(() => conflittiPer(cur, 'cliente').map(c => c.pratica), [cur, conflittiPer])
  // conflitto di interessi: concetto degli studi legali; per una ditta un cliente può essere anche fornitore
  const conflitto = settings.profilo !== 'ditta' && comeCliente.length > 0 && comeControparte.length > 0
  const sue = cur ? pratiche.filter((p) => ruoliIn(p, cur.id).length) : []
  const recapiti = leggiRecapiti(cur)

  const nPratiche = useMemo(() => { const n = new Map<number, number>(); for (const p of pratiche) for (const x of idAttori(p)) n.set(x, (n.get(x) || 0) + 1); return n }, [pratiche])
  const collegate = (a: Anagrafica) => { const n = nPratiche.get(a.id) || 0; return n === 1 ? `1 ${L.pratica.toLowerCase()}` : `${n} ${L.pratiche.toLowerCase()}` }
  const icona = (a: Anagrafica) => <span className="avatar">{a.tipo === 'azienda' ? <Building2 size={16} /> : <User size={16} />}</span>
  const conTastiera = (a: Anagrafica) => (e: React.KeyboardEvent) => { if (e.key === 'Enter' && e.target === e.currentTarget) setSel(a.id) }
  const ruoliVisti = ruoliAnagrafica(settings.profilo, L)
  const etichettaRuolo = (id: string, label: string) => id === 'cliente' ? L.clienti : id === 'fornitore' ? 'Fornitori' : id === 'collaboratore' ? 'Collaboratori' : id === 'altro' ? 'Altri' : label
  // un ruolo di un altro profilo (per esempio «fornitore» in uno studio legale) finisce tra gli altri: nessun contatto sparisce dalla vista
  const colonnaDi = (a: Anagrafica) => ruoliVisti.some((r) => r.id === a.ruolo) ? a.ruolo : ditta && a.ruolo === 'controparte' ? 'fornitore' : 'altro'

  // dettaglio del contatto: accanto all'elenco nella rubrica, in una finestra nelle altre viste
  const azioni = cur && <div className="row">
    <Btn size="sm" onClick={() => ed.open({ kind: 'anagrafica', item: cur })}><Pencil size={14} /> Modifica</Btn>
    <Btn size="sm" variant="danger" aria-label="Elimina il contatto" title="Elimina il contatto" onClick={async () => { if (await confirm({ title: 'Eliminare il contatto?', text: sue.length ? `È collegato a ${sue.length} pratiche: resteranno, ma senza questo contatto.` : cur.denominazione, ok: 'Elimina', danger: true })) { await run(() => api.remove('anagrafica', cur.id)); setSel(null) } }}><Trash2 size={14} /></Btn>
  </div>
  const dettaglio = cur && <>
    <div className="row wrap" style={{ marginBottom: 10 }}><Pill>{nomeR(cur.ruolo)}</Pill>{cur.tipo && <Pill>{cur.tipo === 'azienda' ? 'Società / Ente' : 'Persona fisica'}</Pill>}</div>
    {conflitto && <div className="conflitto" role="alert"><b>Possibile conflitto di interessi:</b>&nbsp;compare sia come {L.cliente.toLowerCase()} ({comeCliente.map((p) => p.numero || p.titolo).slice(0, 3).join(', ')}) sia come {L.controparte.toLowerCase()} ({comeControparte.map((p) => p.numero || p.titolo).slice(0, 3).join(', ')}).</div>}
    <dl className="defs">
      {cur.codice_fiscale && <><dt>Codice fiscale</dt><dd>{cur.codice_fiscale}</dd></>}
      {cur.tipo !== 'azienda' && cur.sesso && <><dt>Genere</dt><dd>{cur.sesso === 'F' ? 'Donna' : 'Uomo'}</dd></>}
      {cur.tipo !== 'azienda' && cur.data_nascita && <><dt>Data di nascita</dt><dd>{fmtDate(cur.data_nascita)}</dd></>}
      {cur.tipo !== 'azienda' && cur.luogo_nascita && <><dt>Luogo di nascita</dt><dd>{cur.luogo_nascita}</dd></>}
      {cur.rappresentante && cur.tipo === 'azienda' && <><dt>Legale rappresentante</dt><dd>{cur.rappresentante}</dd></>}
      {cur.partita_iva && <><dt>Partita IVA</dt><dd>{cur.partita_iva}</dd></>}
      {cur.sdi && <><dt>Codice SDI</dt><dd>{cur.sdi}</dd></>}
      {recapiti.email.map((e, i) => <Fragment key={'e' + i}><dt>{recapiti.email.length > 1 || e.etichetta !== 'Personale' ? `Email · ${e.etichetta || 'altra'}` : 'Email'}</dt><dd><button className="link-btn" onClick={() => run(() => api.openExternal('mailto:' + e.valore))}><Mail size={13} /> {e.valore}</button></dd></Fragment>)}
      {cur.pec && <><dt>PEC</dt><dd><button className="link-btn" onClick={() => run(() => api.openExternal('mailto:' + cur.pec))}>{cur.pec}</button></dd></>}
      {recapiti.telefoni.map((t, i) => <Fragment key={'t' + i}><dt>{t.etichetta || 'Telefono'}</dt><dd><button className="link-btn" onClick={() => run(() => api.openExternal('tel:' + t.valore.replace(/\s/g, '')))}><Phone size={13} /> {t.valore}</button></dd></Fragment>)}
      {(cur.indirizzo || cur.citta) && <><dt>Indirizzo</dt><dd>{indirizzoInRiga(cur)}</dd></>}
      {leggiIndirizzi(cur).map((x, i) => <Fragment key={'i' + i}><dt>{x.etichetta || 'Altro indirizzo'}</dt><dd>{indirizzoInRiga(x)}</dd></Fragment>)}
    </dl>
    {cur.note && <><h3 className="sub-title">Note</h3><p className="prewrap">{cur.note}</p></>}
    <h3 className="sub-title">{L.pratiche} collegate ({sue.length})</h3>
    {sue.map((p) => <button key={p.id} className="plain-row" onClick={() => go({ page: 'pratica', id: p.id })}><ColorDot color={p.colore} size={12} /><span className="grow"><b>{p.titolo}</b> <small className="muted">{p.numero}</small></span><span className="muted small">{ruoliIn(p, cur.id).map(nomeR).join(', ')} · {p.stato}</span></button>)}
    {!sue.length && <p className="muted">Nessuna pratica collegata.</p>}
  </>

  return (
    <div className="page">
      <PageHeader title="Anagrafica" subtitle={`${anagrafica.length} contatti`} actions={<Btn variant="primary" onClick={() => ed.open({ kind: 'anagrafica', ruolo: ruolo === 'tutti' ? 'cliente' : ruolo, onSaved: (a) => { if (vista === 'rubrica') setSel(a.id) } })}><Plus size={16} /> Nuovo contatto</Btn>} />
      <div className="toolbar">
        <div className="search-box"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Cerca per nome, indirizzo, email, ${L.pratica.toLowerCase()}…`} aria-label="Cerca" /></div>
        <select value={ordine} aria-label="Ordina anagrafica" onChange={e => {
          const valore = e.target.value === 'cognome' ? 'cognome' : 'nome'
          setOrdine(valore)
          savePref('anagrafica.ordine', valore)
        }}>
          <option value="nome">Ordine alfabetico per nome</option>
          <option value="cognome">Ordine alfabetico per cognome</option>
        </select>
        <Segmented<R> value={ruolo} onChange={setRuolo} options={[{ id: 'tutti', label: 'Tutti' }, ...ruoliVisti.map((r) => ({ id: r.id as R, label: etichettaRuolo(r.id, r.label) }))]} />
        <Segmented<Vista> value={vista} onChange={setVista} options={[
          { id: 'rubrica', label: <PanelLeft size={16} />, title: 'Rubrica con dettaglio' }, { id: 'schede', label: <LayoutGrid size={16} />, title: 'Schede' },
          { id: 'elenco', label: <List size={16} />, title: 'Elenco' }, { id: 'ruoli', label: <Columns3 size={16} />, title: 'Per ruolo' }]} />
      </div>
      {!anagrafica.length ? (
        <Empty icon={<Users size={32} />} title="Rubrica vuota" text={`Registra ${L.clienti.toLowerCase()} e ${L.controparte.toLowerCase()} con dati fiscali e contatti: potrai collegarli alle pratiche.`}
          action={<Btn variant="primary" onClick={() => ed.open({ kind: 'anagrafica' })}><Plus size={16} /> Aggiungi il primo contatto</Btn>} />
      ) : !rows.length && vista !== 'rubrica' ? (
        <Empty icon={<Search size={28} />} title="Nessun risultato" text="Prova a cambiare la ricerca o il ruolo." />
      ) : vista === 'schede' ? (
        <div className="cards-grid">
          {visible.map((a) => {
            const rec = leggiRecapiti(a), telefono = rec.telefoni[0]?.valore, email = rec.email[0]?.valore || a.pec
            return <article key={a.id} className="pcard contatto-scheda" tabIndex={0} onClick={() => setSel(a.id)} onKeyDown={conTastiera(a)}>
              <div className="pcard-body">
                <div className="pcard-top">{icona(a)}<h2>{nomeInColonna(a, ordine)}</h2></div>
                {(a.indirizzo || a.citta) && <p className="muted small">{indirizzoInRiga(a)}</p>}
                {telefono && <p className="small"><Phone size={12} aria-hidden /> {telefono}</p>}
                {email && <p className="small"><Mail size={12} aria-hidden /> {email}</p>}
                <div className="pcard-foot"><Pill>{nomeR(a.ruolo)}</Pill><span className="muted small">{collegate(a)}</span></div>
              </div>
            </article>
          })}
        </div>
      ) : vista === 'elenco' ? (
        <div className="table-wrap">
          <table className="table elenco-contatti">
            <thead><tr><th>Nome</th><th className="col-ruolo">Ruolo</th><th className="col-citta">Città</th><th className="col-telefono">Telefono</th><th className="col-email">Email</th><th className="n col-pratiche">{L.pratiche}</th></tr></thead>
            <tbody>{visible.map((a) => {
              const rec = leggiRecapiti(a)
              return <tr key={a.id} tabIndex={0} onClick={() => setSel(a.id)} onKeyDown={conTastiera(a)}>
                <td><b>{nomeInColonna(a, ordine)}</b></td><td>{nomeR(a.ruolo)}</td><td>{a.citta}</td><td>{rec.telefoni[0]?.valore}</td><td>{rec.email[0]?.valore || a.pec}</td><td className="n">{nPratiche.get(a.id) || ''}</td>
              </tr>
            })}</tbody>
          </table>
        </div>
      ) : vista === 'ruoli' ? (
        <div className="kanban">
          {ruoliVisti.map((r) => {
            const col = rows.filter((a) => colonnaDi(a) === r.id), max = limiti[r.id] || 60
            return <div key={r.id} className="kcol">
              <header><b>{etichettaRuolo(r.id, r.label)}</b> <span className="tab-count">{col.length}</span></header>
              {col.slice(0, max).map((a) => <div key={a.id} className="kcard contatto" role="button" tabIndex={0} onClick={() => setSel(a.id)} onKeyDown={conTastiera(a)}>
                <b>{nomeInColonna(a, ordine)}</b>
                <span className="muted small">{[a.citta, collegate(a)].filter(Boolean).join(' · ')}</span>
              </div>)}
              {col.length > max && <Btn size="sm" onClick={() => setLimiti((l) => ({ ...l, [r.id]: max + 60 }))}>Mostra altri contatti ({col.length - max})</Btn>}
            </div>
          })}
        </div>
      ) : (
        <div className="split">
          <div className="list-pane">
            {visible.map((a) => (
              <button key={a.id} className={`contact ${cur?.id === a.id ? 'on' : ''}`} onClick={() => setSel(a.id)}>
                <span className="avatar">{a.tipo === 'azienda' ? <Building2 size={16} /> : <User size={16} />}</span>
                <span className="grow"><b>{nomeInColonna(a, ordine)}</b><small className="muted">{nomeR(a.ruolo)}{a.citta ? ' · ' + a.citta : ''}</small></span>
              </button>
            ))}
            {!rows.length && <p className="muted pad">Nessun risultato.</p>}
          </div>
          {cur && (
            <section className="card detail-pane">
              <header className="card-head">
                <h2>{nomeConTitolo(cur)}</h2>
                {azioni}
              </header>
              {dettaglio}
            </section>
          )}
        </div>
      )}
      {vista !== 'ruoli' && controls}
      {vista !== 'rubrica' && cur && <Modal title={nomeConTitolo(cur)} width={640} protectChanges={false} onClose={() => setSel(null)} footer={azioni}>{dettaglio}</Modal>}
      {ed.element}
    </div>
  )
}
