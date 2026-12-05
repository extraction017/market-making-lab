import { ArrowDownToLine, ArrowRight, ArrowUpToLine, Bookmark, Link2, Pencil, Trash2 } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { download } from '../api'
import { lessons, scenarioIds, type Scenario } from '../model'
import { maxEntries, maxNoteLength, maxTitleLength, normalizeTags, parseNotebook, type NotebookEntry, type ReplayRecipe } from './model'
import { SharePanel } from './SharePanel'
import './notebook.css'

function EditEntry({ item, onSave, onCancel }: {
  item: NotebookEntry
  onSave: (item: NotebookEntry) => boolean
  onCancel: () => void
}) {
  const [title, setTitle] = useState(item.title)
  const [note, setNote] = useState(item.note)
  const [tags, setTags] = useState(item.tags.join(', '))
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (title.trim()) onSave({ ...item, title: title.trim(), note: note.trim(),
      tags: normalizeTags(tags.split(',')), revisedAt: new Date().toISOString() })
  }

  return <form className="notebook-edit" onSubmit={submit}>
    <label>Entry title<input type="text" value={title} required maxLength={maxTitleLength} onChange={event => setTitle(event.target.value)} /></label>
    <label>Observation<textarea value={note} rows={4} maxLength={maxNoteLength}
      onChange={event => setNote(event.target.value)}
      placeholder="What changed? Which fill or metric supports your explanation?" /></label>
    <label>Tags, separated by commas<input type="text" value={tags} maxLength={160} onChange={event => setTags(event.target.value)} /></label>
    <div className="market-inline"><button className="primary" type="submit" disabled={!title.trim()}>Save observation</button>
      <button className="secondary" type="button" onClick={onCancel}>Cancel</button></div>
  </form>
}

function Card({ item, replayBusy, onReplay, onShare, onSave, onRemove }: {
  item: NotebookEntry
  replayBusy: boolean
  onReplay: (recipe: ReplayRecipe) => void
  onShare: (recipe: ReplayRecipe) => void
  onSave: (item: NotebookEntry) => boolean
  onRemove: (id: string) => boolean
}) {
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  return <article className="panel notebook-card">
    <div className="notebook-card-top">
      <div>
        <p>{lessons[item.setup.scenario].title} · Seed {item.setup.seed}{item.anchor !== undefined && ' · Event ' + item.anchor}</p>
        <h2>{item.title || lessons[item.setup.scenario].title}</h2>
      </div>
      <div className="market-inline">
        <button className="icon-btn" aria-label={'Share ' + item.title} onClick={() => onShare(item)}><Link2 size={15} /></button>
        <button className="icon-btn" aria-label={'Edit ' + item.title} onClick={() => setEditing(!editing)}><Pencil size={15} /></button>
        <button className="icon-btn" aria-label={'Remove ' + item.title} onClick={() => setRemoving(!removing)}><Trash2 size={15} /></button>
      </div>
    </div>
    {editing ? <EditEntry item={item} onSave={next => {
      const saved = onSave(next)
      if (saved) setEditing(false)
      return saved
    }} onCancel={() => setEditing(false)} />
      : <>
        {item.note && <p className="notebook-note">{item.note}</p>}
        {item.tags.length > 0 && <ul className="notebook-tags" aria-label="Tags">{item.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>}
      </>}
    {removing && <div className="notebook-remove"><p>Remove this entry from the notebook?</p>
      <button className="secondary small" onClick={() => { if (onRemove(item.id)) setRemoving(false) }}>Remove entry</button>
      <button className="secondary small" onClick={() => setRemoving(false)}>Keep entry</button>
    </div>}
    <div className="notebook-card-bottom">
      <span>{new Date(item.revisedAt).toLocaleDateString('en-GB')} · {item.manifest ? 'Fingerprinted replay' : 'Saved quote settings'}</span>
      <button className="secondary small" disabled={replayBusy} onClick={() => onReplay(item)}>Open replay <ArrowRight size={14} /></button>
    </div>
  </article>
}

export function Notebook({ entries, onUpdate, onReplay, replayBusy }: {
  entries: NotebookEntry[]
  onUpdate: (entries: NotebookEntry[]) => boolean
  onReplay: (recipe: ReplayRecipe) => void
  replayBusy: boolean
}) {
  const [filter, setFilter] = useState('')
  const [scenario, setScenario] = useState<Scenario | 'all'>('all')
  const [share, setShare] = useState<ReplayRecipe | null>(null)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const term = filter.trim().toLowerCase()
  const matches = entries.filter(entry => (scenario === 'all' || entry.setup.scenario === scenario)
    && [entry.title, entry.note, String(entry.setup.seed), ...entry.tags].some(field => field.toLowerCase().includes(term)))
    .sort((a, b) => Date.parse(b.revisedAt) - Date.parse(a.revisedAt))

  function persist(next: NotebookEntry[]) {
    const ok = onUpdate(next)
    if (!ok) setMessage({ text: 'Browser storage is unavailable or full.', error: true })
    return ok
  }

  async function importEntries(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0]
    event.target.value = ''
    if (!selected) return
    try {
      if (selected.size > 200_000) throw new Error('Choose a notebook file under 200 KB.')
      const imported = parseNotebook(JSON.parse(await selected.text()))
      if (!imported) throw new Error('Choose a valid notebook export.')
      const byId = new Map(entries.map(item => [item.id, item]))
      let accepted = 0
      for (const item of imported) {
        const existing = byId.get(item.id)
        if (existing ? Date.parse(existing.revisedAt) < Date.parse(item.revisedAt) : byId.size < maxEntries) {
          byId.set(item.id, item)
          accepted++
        }
      }
      if (persist([...byId.values()])) setMessage({ text: accepted + ' entries imported or updated.', error: false })
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true })
    }
  }

  return <div className="notebook">
    <header className="research-header">
      <div><p className="breadcrumb"><Bookmark size={14} /> Experiment notebook</p><h1>Keep the evidence.</h1>
        <p>Save a run with its exact replay event. Record what you observed and reopen the same experiment when you need to explain it.</p></div>
      <div className="market-inline">
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={event => void importEntries(event)} />
        <button className="secondary" onClick={() => file.current?.click()}><ArrowUpToLine size={15} /> Import notebook</button>
        <button className="secondary" disabled={!entries.length} onClick={() => download('market-making-notebook.json',
          JSON.stringify({ version: 1, entries }, null, 2))}><ArrowDownToLine size={15} /> Export notebook</button>
      </div>
    </header>
    {message && <p className={'feedback' + (message.error ? ' failure' : '')} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    <div className="notebook-filters">
      <label>Find an entry<input type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Title, observation, tag or seed" /></label>
      <label>Experiment<select value={scenario} onChange={event => setScenario(event.target.value as Scenario | 'all')}>
        <option value="all">All experiments</option>
        {scenarioIds.map(key => <option key={key} value={key}>{lessons[key].title}</option>)}
      </select></label>
      <span>{matches.length} of {entries.length} entries</span>
    </div>
    {matches.length ? <div className="notebook-grid">{matches.map(item => <Card key={item.id} item={item} replayBusy={replayBusy}
      onReplay={onReplay} onShare={setShare} onSave={next => persist(entries.map(entry => entry.id === next.id ? next : entry))}
      onRemove={id => persist(entries.filter(entry => entry.id !== id))} />)}</div>
      : <section className="panel research-empty"><Bookmark size={26} /><h2>{entries.length ? 'No matching entries.' : 'Save your first replay.'}</h2>
        <p>{entries.length ? 'Try another experiment or search term.' : 'Choose Save replay in the Workbench after you find an event you want to revisit.'}</p></section>}
    {share && <SharePanel recipe={share} onClose={() => setShare(null)} />}
  </div>
}
