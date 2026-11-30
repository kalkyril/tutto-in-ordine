import { useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardCopy, Plus, Search, Trash2 } from 'lucide-react'
import { api } from '../api'
import { usePagination } from '../components/Pagination'
import { Btn, Empty, Field, Input, Modal, PageHeader, Textarea, useAction, useFeedback } from '../components/ui'
import { confrontaAlfanumerico } from '../lib/ordinamenti'
import { normalizzaRicerca } from '../lib/recapiti'
import type { Prompt } from '../types'

type Voce = Omit<Prompt, 'corpo'>
type Bozza = Omit<Prompt, 'id'> & { id?: number }

function EditorPrompt({ prompt, onClose }: { prompt: Bozza; onClose: () => void }) {
  const [f, setF] = useState(prompt)
  const [occupato, setOccupato] = useState(false)
  const run = useAction()
  const { confirm } = useFeedback()
  const valido = !!(f.titolo.trim() && f.corpo.trim())
  const salva = async () => {
    if (!valido || occupato) return
    setOccupato(true)
    try {
      const esito = await run(() => api.save<Prompt | null>('prompt', { ...f, titolo: f.titolo.trim(), descrizione: f.descrizione.trim() }))
      if (esito) onClose()
    } finally { setOccupato(false) }
  }
  const elimina = async () => {
    const id = f.id
    if (!id || occupato) return
    setOccupato(true)
    try {
      if (await confirm({ title: 'Eliminare il prompt?', text: prompt.titolo, ok: 'Elimina', danger: true }) &&
          await run(() => api.remove('prompt', id))) onClose()
    } finally { setOccupato(false) }
  }
  return <Modal title={f.id ? 'Modifica prompt' : 'Nuovo prompt'} className="prompter-dialog" width={780} onClose={() => { if (!occupato) onClose() }}
    footer={<>
      {f.id && <Btn variant="danger" disabled={occupato} onClick={elimina}><Trash2 size={15} /> Elimina</Btn>}
      <div className="spacer" />
      <Btn disabled={!f.corpo || occupato} onClick={() => run(() => navigator.clipboard.writeText(f.corpo), 'Prompt copiato')}><ClipboardCopy size={15} /> Copia prompt</Btn>
      <Btn variant="ghost" disabled={occupato} onClick={onClose}>Annulla</Btn>
      <Btn variant="primary" disabled={!valido || occupato} onClick={salva}>Salva</Btn>
    </>}>
    <form className="prompter-form" onSubmit={e => { e.preventDefault(); void salva() }}>
      <Field label="Titolo *"><Input required value={f.titolo} onChange={e => setF({ ...f, titolo: e.target.value })} /></Field>
      <Field label="Descrizione"><Textarea rows={2} value={f.descrizione} onChange={e => setF({ ...f, descrizione: e.target.value })} /></Field>
      <Field label="Corpo del prompt *"><Textarea className="prompter-corpo" required spellCheck={false} value={f.corpo} onChange={e => setF({ ...f, corpo: e.target.value })} /></Field>
      <button type="submit" hidden />
    </form>
  </Modal>
}

export default function Prompter() {
  const [voci, setVoci] = useState<Voce[] | null>(null)
  const [errore, setErrore] = useState(false)
  const [tentativo, riprova] = useState(0)
  const [q, setQ] = useState('')
  const [prompt, setPrompt] = useState<Bozza | null>(null)
  const elenco = useRef<HTMLDivElement>(null)
  const apertura = useRef(0)
  const run = useAction()

  useEffect(() => {
    let richiesta = 0
    const leggi = async () => {
      const corrente = ++richiesta
      const elenco = await run(api.indicePrompt)
      if (corrente !== richiesta) return
      if (elenco) setVoci(elenco)
      setErrore(!elenco)
    }
    const off = window.mngmnt.on('data-changed', (tabelle: string[]) => { if (tabelle.includes('prompt')) void leggi() })
    void leggi()
    return () => { richiesta++; off() }
  }, [run, tentativo])

  const rows = useMemo(() => {
    const termini = normalizzaRicerca(q)
    return (voci || []).filter(x => normalizzaRicerca(x.titolo + ' ' + x.descrizione).includes(termini))
      .sort((a, b) => confrontaAlfanumerico(a.titolo, b.titolo) || a.id - b.id)
  }, [voci, q])
  const { visible, controls } = usePagination(rows, q)
  const primaVoce = visible[0]?.id
  useEffect(() => { if (elenco.current) elenco.current.scrollTop = 0 }, [primaVoce, q])
  const nuovo = () => { apertura.current++; setPrompt({ titolo: '', descrizione: '', corpo: '' }) }
  const apri = async (id: number) => {
    const corrente = ++apertura.current
    const voce = await run(() => api.get<Prompt>('prompt', id))
    if (voce && corrente === apertura.current) setPrompt(voce)
  }

  return <div className="page prompter-page">
    <PageHeader title="Prompter" subtitle={voci ? `${rows.length} prompt` : undefined}
      actions={<Btn variant="primary" onClick={nuovo}><Plus size={16} /> Nuovo prompt</Btn>} />
    <div className="toolbar"><div className="search-box"><Search size={15} />
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca per titolo o descrizione…" aria-label="Cerca prompt" />
    </div></div>
    {errore && <Btn onClick={() => riprova(i => i + 1)}>Riprova a caricare i prompt</Btn>}
    {!voci && !errore && <p role="status">Caricamento dei prompt…</p>}
    {voci && (rows.length ? <div className="list-pane prompter-list" ref={elenco}><ul aria-label="Prompt salvati">
      {visible.map(voce => <li key={voce.id}><button className="contact" onClick={() => apri(voce.id)}>
        <span className="grow">
          <b>{voce.titolo}</b>{voce.descrizione && <small className="muted">{voce.descrizione}</small>}
        </span>
      </button></li>)}
    </ul></div> : <Empty title={q.trim() ? 'Nessun risultato' : 'Nessun prompt salvato'} />)}
    {controls}
    {prompt && <EditorPrompt prompt={prompt} onClose={() => setPrompt(null)} />}
  </div>
}
