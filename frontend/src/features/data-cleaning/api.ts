import type { Dataset, Options } from './types'

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

async function request(path: string, init?: RequestInit) {
  let response: Response
  try {
    response = await fetch(`${apiBase}/api/${path}`, init)
  } catch {
    throw new Error('The Data Cleaning API is unreachable. Check that the backend is running.')
  }
  if (!response.ok) {
    const body: { detail?: unknown } = await response.json().catch(() => ({}))
    if (typeof body.detail === 'string') throw new Error(body.detail)
    if (response.status >= 500)
      throw new Error('The Data Cleaning API could not process the request. Check that the backend is running.')
    throw new Error(`The request could not be completed (HTTP ${response.status}).`)
  }
  return response
}

function uploadBody(file: File, options: Options) {
  const body = new FormData()
  body.append('file', file)
  body.append('options', JSON.stringify(options))
  return { method: 'POST', body }
}

export async function getUploadLimit(): Promise<number> {
  const response = await request('health')
  const { max_upload_bytes } = await response.json()
  return max_upload_bytes
}

export async function getDataset(
  endpoint: 'inspect' | 'transform',
  file: File,
  options: Options,
): Promise<Dataset> {
  const response = await request(`data/${endpoint}`, uploadBody(file, options))
  return response.json()
}

export async function downloadDataset(file: File, options: Options) {
  const response = await request('data/export', uploadBody(file, options))
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = `${file.name.replace(/\.[^.]+$/, '')}-cleaned.${options.format}`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
