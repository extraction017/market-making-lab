import { Check, Clipboard, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { shareFragment, type ReplayRecipe } from './model'

export function SharePanel({ recipe, onClose }: { recipe: ReplayRecipe; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = shareFragment(recipe)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url.href)
      setCopied(true)
    } catch {
      input.current?.focus()
      input.current?.select()
    }
  }

  return <dialog ref={dialog} className="share-panel" aria-labelledby="share-title" onCancel={event => {
    event.preventDefault()
    onClose()
  }}>
    <header>
      <h2 id="share-title">Share an exact replay</h2>
      <button className="icon-btn" onClick={onClose} aria-label="Close share link"><X size={16} /></button>
    </header>
    <p>The link carries the quote rules, market seed, replay event and fingerprints. Notebook notes and tags stay in this browser.</p>
    <label htmlFor="replay-share-link">Replay link</label>
    <input id="replay-share-link" ref={input} value={url.href} readOnly onFocus={event => event.currentTarget.select()} />
    <button className="primary" onClick={() => void copy()}>{copied ? <><Check size={16} /> Copied</> : <><Clipboard size={16} /> Copy link</>}</button>
  </dialog>
}
