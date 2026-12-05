const magic = 0x4d4d5231
const recordBytes = 33
const headerLimit = 16_384
export const maxEvents = 2_000_000
export const maxTapeBytes = 8 + headerLimit + maxEvents * recordBytes
export const second = 1_000_000
export const minute = 60 * second
export const hour = 60 * minute
export const quoteKind = 1
export const regularTradeKind = 2
export const otherTradeKind = 3

export type Feed = 'IEX' | 'SIP_DELAYED' | 'SIP_REALTIME' | 'synthetic'

export interface TradingSession {
  date: string
  open: number
  close: number
}

export interface TapeHeader {
  source: 'DEMO' | 'ALPACA'
  symbol: string
  feed: Feed
  startDate: string
  endDate: string
  requestedThrough: number
  quoteSizeUnit: 'shares' | 'round lots'
  events: number
  sessions: TradingSession[]
}

export interface StockEvent {
  stamp: number
  kind: number
  price: number
  size: number
  ask: number
  askSize: number
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/
const tickerPattern = /^[A-Z][A-Z0-9.-]{0,9}$/
const feeds = new Set(['IEX', 'SIP_DELAYED', 'SIP_REALTIME', 'synthetic'])
const day = 24 * hour

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function timestamp(input: unknown): input is number {
  return typeof input === 'number' && Number.isSafeInteger(input) && input >= 0
}

function isSession(value: unknown): value is TradingSession {
  return isRecord(value) && typeof value.date === 'string' && datePattern.test(value.date)
    && timestamp(value.open) && timestamp(value.close) && value.open < value.close && value.close - value.open <= day
}

function validateHeader(value: unknown): TapeHeader {
  if (!isRecord(value) || (value.source !== 'DEMO' && value.source !== 'ALPACA')
      || typeof value.symbol !== 'string' || !tickerPattern.test(value.symbol)
      || typeof value.feed !== 'string' || !feeds.has(value.feed)
      || (value.source === 'DEMO') !== (value.feed === 'synthetic')
      || typeof value.startDate !== 'string' || !datePattern.test(value.startDate)
      || typeof value.endDate !== 'string' || !datePattern.test(value.endDate) || value.endDate < value.startDate
      || !timestamp(value.requestedThrough)
      || (value.quoteSizeUnit !== 'shares' && value.quoteSizeUnit !== 'round lots')
      || typeof value.events !== 'number' || !Number.isInteger(value.events) || value.events < 1 || value.events > maxEvents
      || !Array.isArray(value.sessions) || value.sessions.length < 1 || value.sessions.length > 7 || !value.sessions.every(isSession)) {
    throw new Error('The market tape header is invalid.')
  }
  const sessions = value.sessions as TradingSession[]
  for (let i = 0; i < sessions.length; i++) {
    const session = sessions[i]
    if (session.date < value.startDate || session.date > value.endDate || session.open > value.requestedThrough
      || (i > 0 && (session.date <= sessions[i - 1].date || session.open < sessions[i - 1].close))) {
      throw new Error('The market tape has an invalid trading calendar.')
    }
  }
  return value as unknown as TapeHeader
}

export class StockTape {
  readonly header: TapeHeader
  readonly start: number
  readonly end: number
  readonly quoteCount: number
  readonly tradeCount: number
  private readonly view: DataView
  private readonly records: number
  private readonly quotes: Int32Array
  private readonly trades: Int32Array

  constructor(buffer: ArrayBuffer) {
    if (buffer.byteLength < 8 || buffer.byteLength > maxTapeBytes) throw new Error('Invalid market tape size.')
    this.view = new DataView(buffer)
    if (this.view.getUint32(0) !== magic) throw new Error('Choose a Market Making Lab .mmtape recording.')
    const headerBytes = this.view.getUint32(4)
    this.records = 8 + headerBytes
    if (headerBytes < 2 || headerBytes > headerLimit || this.records > buffer.byteLength) {
      throw new Error('The recording has a damaged tape header.')
    }
    try {
      this.header = validateHeader(JSON.parse(new TextDecoder('utf-8', { fatal: true })
        .decode(new Uint8Array(buffer, 8, headerBytes))))
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof TypeError) throw new Error('The recording has a damaged tape header.')
      throw error
    }
    if (this.records + this.header.events * recordBytes !== buffer.byteLength) {
      throw new Error('The recording is incomplete or has an invalid event count.')
    }
    this.start = this.header.sessions[0].open
    this.end = Math.min(this.header.sessions.at(-1)!.close, this.header.requestedThrough)

    // Keep indexes compact, then seek within each stream without traversing unrelated events.
    const quotes = new Int32Array(this.header.events)
    const trades = new Int32Array(this.header.events)
    let quoteCount = 0
    let tradeCount = 0
    let previous = this.start
    let sessionIndex = 0
    for (let i = 0; i < this.header.events; i++) {
      const offset = this.records + i * recordBytes
      const stamp = this.view.getFloat64(offset)
      while (sessionIndex < this.header.sessions.length && stamp >= this.header.sessions[sessionIndex].close) sessionIndex++
      const kind = this.view.getUint8(offset + 8)
      const price = this.view.getFloat64(offset + 9)
      const size = this.view.getInt32(offset + 17)
      const ask = this.view.getFloat64(offset + 21)
      const askSize = this.view.getInt32(offset + 29)
      if (!timestamp(stamp) || stamp < previous || stamp > this.end || sessionIndex >= this.header.sessions.length
          || stamp < this.header.sessions[sessionIndex].open || !Number.isFinite(price) || price < 0 || price > 1e9
          || !Number.isFinite(ask) || ask < 0 || ask > 1e9 || size < 0 || askSize < 0
          || (kind !== quoteKind && kind !== regularTradeKind && kind !== otherTradeKind)) {
        throw new Error('The recording has an invalid or out-of-order market event.')
      }
      if (kind === quoteKind) quotes[quoteCount++] = i
      else trades[tradeCount++] = i
      previous = stamp
    }
    this.quoteCount = quoteCount
    this.tradeCount = tradeCount
    this.quotes = quotes.subarray(0, quoteCount)
    this.trades = trades.subarray(0, tradeCount)
  }

  stamp(index: number) {
    return this.view.getFloat64(this.records + index * recordBytes)
  }

  event(index: number): StockEvent {
    const offset = this.records + index * recordBytes
    return {
      stamp: this.view.getFloat64(offset),
      kind: this.view.getUint8(offset + 8),
      price: this.view.getFloat64(offset + 9),
      size: this.view.getInt32(offset + 17),
      ask: this.view.getFloat64(offset + 21),
      askSize: this.view.getInt32(offset + 29),
    }
  }

  at(stamp: number) {
    let low = 0
    let high = this.header.events
    while (low < high) {
      const middle = (low + high) >>> 1
      if (this.stamp(middle) <= stamp) low = middle + 1
      else high = middle
    }
    return low - 1
  }

  quoteAt(index: number, after: number) {
    return this.latest(this.quotes, index, after)
  }

  tradeAt(index: number, after: number) {
    return this.latest(this.trades, index, after)
  }

  sessionAt(stamp: number) {
    return this.header.sessions.find(session => session.open <= stamp && stamp < session.close) ?? null
  }

  private latest(stream: Int32Array, index: number, after: number) {
    let low = 0
    let high = stream.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (stream[middle] <= index) low = middle + 1
      else high = middle
    }
    const ordinal = stream[low - 1]
    return ordinal === undefined || this.stamp(ordinal) < after ? null : this.event(ordinal)
  }
}

const marketDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
const marketTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const marketMillis = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, hourCycle: 'h23' })
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 })
const counts = new Intl.NumberFormat('en-US')

export function newYorkDate(stamp = Date.now() * 1000) {
  return marketDate.format(stamp / 1000)
}

export function clockText(stamp: number, precise = false) {
  return (precise ? marketMillis : marketTime).format(stamp / 1000)
}

export function eventTime(stamp: number) {
  return clockText(stamp) + '.' + String(stamp % second).padStart(6, '0')
}

export function usd(amount: number | null) {
  return amount === null ? '—' : dollars.format(amount)
}

export function quantity(amount: number) {
  return counts.format(amount)
}

export function validQuote(event: StockEvent | null): event is StockEvent {
  return event !== null && event.kind === quoteKind && event.price > 0 && event.ask >= event.price
    && event.size > 0 && event.askSize > 0
}
