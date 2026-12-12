export async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (response.status === 422) {
    const body = await response.json().catch(() => null)
    if (typeof body?.message === 'string') throw new Error(body.message)
  }
  if (!response.ok) throw new Error('The simulation request failed. Check your settings and try again.')
  return response.json() as Promise<T>
}

export function download(filename: string, contents: string, mime = 'application/json') {
  const href = URL.createObjectURL(new Blob([contents], { type: mime }))
  const link = document.createElement('a')
  link.href = href
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 1000)
}
