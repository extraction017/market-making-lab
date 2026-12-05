import { maxTapeBytes, StockTape, type TapeHeader } from './tape'

export interface SavedTape {
  id: string
  added: number
  header: TapeHeader
}

export async function decodeFile(file: Blob) {
  if (file.size > maxTapeBytes) throw new Error('This recording exceeds the two-million-event limit.')
  return new StockTape(await file.arrayBuffer())
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('market-making-stock-replay', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('recordings')
      request.result.createObjectStore('metadata', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Browser storage is unavailable. Download the tape to keep a local copy.'))
    request.onblocked = () => reject(new Error('Close other Stock Replay tabs to open browser storage.'))
  })
}

async function transaction<T>(names: string[], mode: IDBTransactionMode, use: (transaction: IDBTransaction) => IDBRequest<T>) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    try {
      const tx = db.transaction(names, mode)
      const request = use(tx)
      tx.oncomplete = () => {
        db.close()
        resolve(request.result)
      }
      tx.onabort = () => {
        db.close()
        reject(new Error('Browser storage could not complete the request. Download the tape to keep a local copy.'))
      }
    } catch (error) {
      db.close()
      reject(error)
    }
  })
}

export function listTapes() {
  return transaction(['metadata'], 'readonly', tx => tx.objectStore('metadata').getAll() as IDBRequest<SavedTape[]>)
}

export function readSaved(id: string) {
  return transaction(['recordings'], 'readonly', tx => tx.objectStore('recordings').get(id) as IDBRequest<Blob | undefined>)
}

export async function putTape(file: Blob, header: TapeHeader) {
  const id = crypto.randomUUID()
  await transaction(['recordings', 'metadata'], 'readwrite', tx => {
    tx.objectStore('recordings').put(file, id)
    return tx.objectStore('metadata').put({ id, header, added: Date.now() })
  })
  return id
}

export async function removeTape(id: string) {
  await transaction(['recordings', 'metadata'], 'readwrite', tx => {
    tx.objectStore('recordings').delete(id)
    return tx.objectStore('metadata').delete(id)
  })
}

export function downloadTape(file: Blob, header: TapeHeader) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = header.symbol + '-' + header.startDate + '-' + header.endDate + '.mmtape'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
