import { defaultPolicy, lessons, scenarioIds, type Comparison, type Config, type QuotePolicy,
  type ReplayManifest, type Scenario, type Setup } from '../model'
import { cleanMarket, isMarket, maxSteps } from '../market/program'

const storageKey = 'market-making-lab.setups.v1'
export const maxEntries = 24
export const maxNoteLength = 1000
export const maxTitleLength = 90
const maxTags = 6
const hash = /^[0-9a-f]{64}$/

export interface ReplayRecipe {
  setup: Setup
  anchor?: number
  manifest?: ReplayManifest
}

export interface NotebookEntry extends ReplayRecipe {
  id: string
  savedAt: string
  revisedAt: string
  title: string
  note: string
  tags: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function parsePolicy(input: unknown): QuotePolicy | null {
  if (input === undefined) return { ...defaultPolicy }
  if (!isRecord(input)) return null
  const { orderSize, positionLimit, repriceTicks, maxQuoteAgeMs } = input
  const adaptiveMode = input.adaptiveMode ?? 0
  const inventoryRisk = input.inventoryRisk ?? 0
  if (!integer(orderSize, 1, 25) || !integer(positionLimit, 0, 200) ||
      !integer(repriceTicks, 1, 10) || !integer(maxQuoteAgeMs, 0, 5000) || !integer(adaptiveMode, 0, 3) ||
      !integer(inventoryRisk, 0, 10)) return null
  return { orderSize, positionLimit, repriceTicks, maxQuoteAgeMs, adaptiveMode, ...(inventoryRisk ? { inventoryRisk } : {}) }
}

function parseConfig(input: unknown): Config | null {
  if (!isRecord(input)) return null
  const { halfSpread, latencyMs, skew, feeBps } = input
  const policy = parsePolicy(input.policy)
  if (!integer(halfSpread, 1, 12) || !integer(latencyMs, 0, 2000) || !integer(skew, 0, 5) ||
      !integer(feeBps, 0, 5) || !policy) return null
  return { halfSpread, latencyMs, skew, feeBps, policy }
}

export function parseSetup(input: unknown): Setup | null {
  if (!isRecord(input)) return null
  const { scenario, seed, market } = input
  const a = parseConfig(input.a)
  const b = parseConfig(input.b)
  if (typeof scenario !== 'string' || !scenarioIds.includes(scenario as Scenario) ||
      !integer(seed, 0, 999_999_999) || !a || !b) return null
  if (market !== undefined && market !== null && (scenario !== 'REGIME' || !isMarket(market))) return null
  return { scenario: scenario as Scenario, seed, a, b, market: isMarket(market) ? cleanMarket(market) : undefined }
}

function parseManifest(input: unknown): ReplayManifest | null {
  if (!isRecord(input)) return null
  const { version, tapeSha256, baselineSha256, variantSha256 } = input
  if (!integer(version, 1, 1000) || typeof tapeSha256 !== 'string' || !hash.test(tapeSha256) ||
      typeof baselineSha256 !== 'string' || !hash.test(baselineSha256) ||
      typeof variantSha256 !== 'string' || !hash.test(variantSha256)) return null
  return { version, tapeSha256, baselineSha256, variantSha256 }
}

export function parseRecipe(input: unknown): ReplayRecipe | null {
  if (!isRecord(input)) return null
  const setup = parseSetup(input.setup)
  const anchor = input.anchor === undefined ? undefined : integer(input.anchor, 0, maxSteps - 1) ? input.anchor : null
  const manifest = input.manifest === undefined ? undefined : parseManifest(input.manifest)
  if (!setup || anchor === null || manifest === null) return null
  return { setup, anchor, manifest }
}

export function normalizeTags(raw: string[]) {
  return [...new Set(raw.map(tag => tag.trim().toLowerCase().slice(0, 24)).filter(Boolean))].slice(0, maxTags)
}

function entry(input: unknown): NotebookEntry | null {
  if (!isRecord(input) || typeof input.id !== 'string' || input.id.length > 100 ||
      typeof input.savedAt !== 'string' || Number.isNaN(Date.parse(input.savedAt))) return null
  const recipe = parseRecipe(input)
  if (!recipe) return null
  return {
    ...recipe,
    id: input.id,
    savedAt: input.savedAt,
    revisedAt: typeof input.revisedAt === 'string' && !Number.isNaN(Date.parse(input.revisedAt)) ? input.revisedAt : input.savedAt,
    title: typeof input.title === 'string' ? input.title.slice(0, maxTitleLength).trim() : lessons[recipe.setup.scenario].title,
    note: typeof input.note === 'string' ? input.note.slice(0, maxNoteLength) : '',
    tags: normalizeTags(Array.isArray(input.tags) ? input.tags.filter(tag => typeof tag === 'string') : []),
  }
}

export function readNotebook(): NotebookEntry[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(raw) ? raw.slice(0, maxEntries).map(entry).filter(item => item !== null) : []
  } catch {
    return []
  }
}

export function writeNotebook(items: NotebookEntry[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(items))
    return true
  } catch {
    return false
  }
}

export function recipeFor(setup: Setup, data: Comparison, anchor: number): ReplayRecipe {
  return { setup: { ...setup, market: data.market ?? undefined }, anchor, manifest: data.manifest }
}

export function newEntry(recipe: ReplayRecipe): NotebookEntry {
  const now = new Date().toISOString()
  return { ...recipe, id: crypto.randomUUID(), savedAt: now, revisedAt: now,
    title: lessons[recipe.setup.scenario].title, note: '', tags: [] }
}

export function parseNotebook(input: unknown): NotebookEntry[] | null {
  if (!isRecord(input) || input.version !== 1 || !Array.isArray(input.entries) || input.entries.length > maxEntries) return null
  const items = input.entries.map(entry)
  if (items.some(item => item === null)) return null
  return items.filter(item => item !== null)
}

export function shareFragment(recipe: ReplayRecipe) {
  const payload = JSON.stringify({ version: 1, setup: recipe.setup, anchor: recipe.anchor, manifest: recipe.manifest })
  const bytes = new TextEncoder().encode(payload)
  return '#replay=' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function readShare(fragment: string): ReplayRecipe | null {
  if (!fragment.startsWith('#replay=') || fragment.length > 9000) return null
  const encoded = fragment.slice(8)
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null
  try {
    const bytes = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), letter => letter.charCodeAt(0))
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes))
    return isRecord(value) && value.version === 1 ? parseRecipe(value) : null
  } catch {
    return null
  }
}
