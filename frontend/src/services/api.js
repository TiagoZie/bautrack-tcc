export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:3333'
export async function apiRequest(path, options = {}) {
  const { body, token, headers, ...requestOptions } = options

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...requestOptions,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  })

  const text = await response.text()
  const data = text ? JSON.parse(text) : null

  if (!response.ok) {
    throw new Error(data?.error || 'Nao foi possivel completar a requisicao.')
  }

  return data
}
