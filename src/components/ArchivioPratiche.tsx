import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Search } from 'lucide-react'
import { api } from '../api'
import { useData } from '../store'
import { annoPratica, righeArchivio } from '../lib/archivioPratiche'
import { ordinePratiche } from '../lib/ordinamenti'
import { personeDi } from '../lib/persone'
import { matchPratica } from '../lib/stats'
import { usePagination } from './Pagination'
import { Btn, Field, Input, Modal, Select, useAction, useFeedback } from './ui'

export function ArchivioPratiche({ onClose }: { onClose: () => void }) {
  const { pratiche, anagraficaById, ore, note, settings } = useData()
  const nome = settings.etichette.pratiche.toLowerCase()
  const forense = settings.profilo === 'avvocato'
  const [anno, setAnno] = useState(String(new Date().getFullYear()))
  const [dal, setDal] = useState('')
  const [al, setAl] = useState('')
  const [stato, setStato] = useState('')
  const [q, setQ] = useState('')
  const [scelte, setScelte] = useState<Set<number>>(new Set())
  const [occupato, setOccupato] = useState(false)
  const inCorso = useRef(false)
  const risultati = useRef<HTMLDivElement>(null)
  const run = useAction()
  const { toast } = useFeedback()

  const anni = useMemo(() => [...new Set([String(new Date().getFullYear()), ...pratiche.map(annoPratica).filter(Boolean)])].sort().reverse(), [pratiche])
  const ordinate = useMemo(() => [...pratiche].sort(ordinePratiche(forense, anagraficaById)), [pratiche, forense, anagraficaById])
  const corrispondenti = useMemo(() => ordinate.filter(p => {
    const apertura = p.data_apertura?.slice(0, 10) || ''
    return (!anno || annoPratica(p) === anno) && (!stato || p.stato === stato) &&
      (!dal || apertura >= dal) && (!al || (apertura && apertura <= al)) &&
      (!q.trim() || matchPratica(p, q, personeDi(p, anagraficaById).map(x => x.contatto.denominazione)))
  }), [ordinate, anno, stato, dal, al, q, anagraficaById])
  const selezionate = useMemo(() => ordinate.filter(p => scelte.has(p.id)), [ordinate, scelte])
  const { visible, controls } = usePagination(corrispondenti, JSON.stringify([anno, stato, dal, al, q]), 25)
  const primoRisultato = visible[0]?.id
  useEffect(() => { if (risultati.current) risultati.current.scrollTop = 0 }, [primoRisultato, anno, stato, dal, al, q])
  const selezionateNelFiltro = corrispondenti.filter(p => scelte.has(p.id)).length
  const seleziona = (ids: Iterable<number>, aggiungi: boolean) => setScelte(prev => {
    const prossimo = new Set(prev)
    for (const id of ids) {
      if (aggiungi) prossimo.add(id)
      else prossimo.delete(id)
    }
    return prossimo
  })

  const crea = async () => {
    if (inCorso.current || !selezionate.length) return
    inCorso.current = true
    setOccupato(true)
    try {
      const filtroAnni = new Set(selezionate.map(annoPratica))
      const suffisso = filtroAnni.size === 1 ? [...filtroAnni][0] : ''
      const esito = await run(() => api.esportaArchivio(righeArchivio(selezionate, ore, note), suffisso))
      if (esito) { toast('Archivio Excel salvato'); onClose() }
    } finally { inCorso.current = false; setOccupato(false) }
  }

  return <Modal title="Nuovo archivio" subtitle={`Scegli le ${nome} da esportare in Excel. Puoi passare da un anno all’altro mantenendo la selezione.`} className="archivio-dialog"
    width={760} protectChanges={false} onClose={() => { if (!inCorso.current) onClose() }} footer={<>
      <Btn variant="ghost" disabled={occupato} onClick={onClose}>Annulla</Btn>
      <Btn variant="primary" disabled={occupato || !selezionate.length} onClick={crea}><Download size={16} /> Crea nuovo archivio</Btn>
    </>}>
    <div className="archivio-filtri">
      <Field label="Anno di apertura"><Select value={anno} onChange={e => setAnno(e.target.value)}>
        <option value="">Tutti gli anni</option>{anni.map(a => <option key={a}>{a}</option>)}
      </Select></Field>
      <Field label="Stato"><Select value={stato} onChange={e => setStato(e.target.value)}>
        <option value="">Tutti gli stati</option>{settings.stati_pratica.map(s => <option key={s.nome}>{s.nome}</option>)}
      </Select></Field>
      <Field label="Aperta dal"><Input type="date" value={dal} max={al || undefined} onChange={e => setDal(e.target.value)} /></Field>
      <Field label="Aperta al"><Input type="date" value={al} min={dal || undefined} onChange={e => setAl(e.target.value)} /></Field>
      <div className="search-box"><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} aria-label="Cerca nell’archivio" placeholder="Cerca per titolo, numero o cliente…" /></div>
    </div>
    <div className="row wrap archivio-selezione">
      <label className="row"><input type="checkbox" disabled={!corrispondenti.length} checked={!!corrispondenti.length && selezionateNelFiltro === corrispondenti.length}
        ref={el => { if (el) el.indeterminate = selezionateNelFiltro > 0 && selezionateNelFiltro < corrispondenti.length }}
        onChange={e => seleziona(corrispondenti.map(p => p.id), e.target.checked)} /> Seleziona tutti i risultati ({corrispondenti.length})</label>
      <div className="spacer" />
      <span className="small" role="status">In archivio {selezionate.length}</span>
      <Btn size="sm" variant="ghost" disabled={!selezionate.length} onClick={() => setScelte(new Set())}>Azzera selezione</Btn>
    </div>
    {corrispondenti.length ? <div className="table-wrap archivio-risultati" ref={risultati}>
      <table className="table">
        <thead><tr><th aria-label="Includi" /><th>N.</th><th>Titolo</th><th>Stato</th></tr></thead>
        <tbody>{visible.map(p => <tr key={p.id} className={scelte.has(p.id) ? 'selected' : undefined}>
          <td><input type="checkbox" checked={scelte.has(p.id)} aria-label={`Includi ${p.numero || ''} ${p.titolo}`.trim()} onChange={e => seleziona([p.id], e.target.checked)} /></td>
          <td>{p.numero}</td>
          <td><span className="archivio-anteprima" title={p.titolo}>{p.titolo}</span></td>
          <td><span className="archivio-anteprima" title={p.stato}>{p.stato}</span></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="muted">Nessun risultato per questi filtri.</p>}
    {controls}
  </Modal>
}
