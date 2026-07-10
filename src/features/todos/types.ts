export type TodoSection = string

export type SortOrder = 'newest' | 'oldest'

export interface Todo {
  id: string
  listName: string
  title: string
  date: string
  section: TodoSection
  sortIndex: number
  completed: boolean
  createdAt: string
  updatedAt: string
  notes?: string
}

export interface TodoInput {
  listName: string
  title: string
  date: string
  section: TodoSection
  sortIndex?: number
  completed: boolean
  notes?: string
}
