import type { Todo, TodoInput } from '../types'
import type { ParsedPlanItem } from '../utils/plan'

const API_BASE = '/api'

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text()
  let payload: unknown = null

  if (text) {
    try {
      payload = JSON.parse(text) as unknown
    } catch {
      payload = text
    }
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error?: unknown }).error ?? 'Request failed')
        : typeof payload === 'string' && payload.trim()
          ? payload.trim()
        : `Request failed with status ${response.status}`

    throw new Error(message)
  }

  return payload as T
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  return readJson<T>(response)
}

export async function getTodos(): Promise<Todo[]> {
  return requestJson<Todo[]>('/todos')
}

export async function createTodo(input: TodoInput): Promise<Todo> {
  return requestJson<Todo>('/todos', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function updateTodo(id: string, updates: Partial<TodoInput>): Promise<Todo> {
  return requestJson<Todo>(`/todos/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  })
}

export async function deleteTodo(id: string): Promise<void> {
  await requestJson<{ ok: true }>(`/todos/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function replaceTodosForDate(
  listName: string,
  date: string,
  planItems: ParsedPlanItem[],
): Promise<void> {
  await requestJson<{ ok: true }>(`/days/${encodeURIComponent(date)}`, {
    method: 'PUT',
    body: JSON.stringify({ listName, items: planItems }),
  })
}

export async function renameTodoList(oldListName: string, newListName: string): Promise<void> {
  await requestJson<{ ok: true }>(`/lists/${encodeURIComponent(oldListName)}`, {
    method: 'PUT',
    body: JSON.stringify({ listName: newListName }),
  })
}

export async function deleteTodoList(listName: string): Promise<void> {
  await requestJson<{ ok: true }>(`/lists/${encodeURIComponent(listName)}`, {
    method: 'DELETE',
  })
}

export async function seedTodosIfEmpty(): Promise<void> {
  return
}
