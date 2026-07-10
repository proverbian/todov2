import { useEffect, useMemo, useState } from 'react'
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable'

import { TodoEditor } from '../components/TodoEditor'
import { TodoItem } from '../components/TodoItem'
import { deleteTodoList, getTodos, renameTodoList, replaceTodosForDate, updateTodo } from '../data/repository'
import { groupTodosByDate } from '../utils/grouping'
import { DEFAULT_PLAN_TEMPLATE, parseTodoPlan, serializeTodoPlan } from '../utils/plan'
import type { Todo } from '../types'

type ViewMode = 'lists' | 'detail'
type EditorOrigin = 'lists' | 'detail'

interface TodoListGroup {
  listName: string
  todos: Todo[]
  dates: string[]
  latestDate: string
  totalCount: number
  completedCount: number
}

function getTodayIsoDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function parseIsoDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`)
}

function addDaysIso(date: string, delta: number): string {
  const next = parseIsoDate(date)
  next.setUTCDate(next.getUTCDate() + delta)

  const year = next.getUTCFullYear()
  const month = String(next.getUTCMonth() + 1).padStart(2, '0')
  const day = String(next.getUTCDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatDateLabel(date: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
    .format(parseIsoDate(date))
    .toUpperCase()
}

function groupTodosByListName(todos: Todo[]): TodoListGroup[] {
  const grouped = new Map<string, Todo[]>()

  for (const todo of todos) {
    const listName = todo.listName.trim() || 'Default'
    const bucket = grouped.get(listName) ?? []
    bucket.push(todo)
    grouped.set(listName, bucket)
  }

  return [...grouped.entries()]
    .map(([listName, listTodos]) => {
      const dateGroups = groupTodosByDate(listTodos, 'oldest')
      const latestGroup = dateGroups[dateGroups.length - 1] ?? null
      const latestTodos = latestGroup ? latestGroup.sections.flatMap((section) => section.todos) : listTodos
      const uniqueDates = [...new Set(listTodos.map((todo) => todo.date))].sort()
      const completedCount = latestTodos.filter((todo) => todo.completed).length
      const totalCount = latestTodos.length

      return {
        listName,
        todos: [...listTodos].sort((a, b) => {
          const dateDelta = b.date.localeCompare(a.date)

          if (dateDelta !== 0) {
            return dateDelta
          }

          const sortDelta = a.sortIndex - b.sortIndex

          if (sortDelta !== 0) {
            return sortDelta
          }

          return a.createdAt.localeCompare(b.createdAt)
        }),
        dates: uniqueDates,
        latestDate: uniqueDates[uniqueDates.length - 1] ?? getTodayIsoDate(),
        totalCount,
        completedCount,
      }
    })
    .sort((a, b) => a.listName.localeCompare(b.listName))
}

function buildPlanItemsFromGroup(group: { sections: Array<{ section: string; todos: Todo[] }> }) {
  return group.sections.flatMap((section) =>
    section.todos.map((todo) => ({
      section: section.section,
      title: todo.title,
    })),
  )
}

function TodoListCard({
  title,
  onClick,
}: {
  title: string
  onClick: () => void
}) {
  return (
    <button
      className="flex w-full items-center justify-between px-1 py-3 text-left transition active:opacity-70"
      onClick={onClick}
      type="button"
    >
      <div className="min-w-0">
        <h3 className="truncate text-[15px] font-medium text-zinc-900">{title}</h3>
      </div>
      <span className="ml-3 text-xs text-zinc-400">Open</span>
    </button>
  )
}

export function TodoListPage() {
  const [todos, setTodos] = useState<Todo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('lists')
  const [selectedListName, setSelectedListName] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIsoDate())
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorOrigin, setEditorOrigin] = useState<EditorOrigin>('lists')
  const [editorOriginalListName, setEditorOriginalListName] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [editorListName, setEditorListName] = useState('')
  const [editorDate, setEditorDate] = useState(getTodayIsoDate())
  const [editorContent, setEditorContent] = useState(DEFAULT_PLAN_TEMPLATE)

  const today = getTodayIsoDate()
  const listGroups = useMemo(() => groupTodosByListName(todos), [todos])
  const currentListTodos = useMemo(
    () => todos.filter((todo) => todo.listName === selectedListName),
    [todos, selectedListName],
  )
  const groupedTodosByDate = useMemo(
    () => groupTodosByDate(currentListTodos, 'oldest'),
    [currentListTodos],
  )
  const selectedGroup = useMemo(
    () => groupedTodosByDate.find((group) => group.date === selectedDate) ?? null,
    [groupedTodosByDate, selectedDate],
  )
  const latestGroup = useMemo(() => groupedTodosByDate[groupedTodosByDate.length - 1] ?? null, [groupedTodosByDate])
  const displayGroup = selectedGroup ?? latestGroup
  const selectedItems = displayGroup ? displayGroup.sections.flatMap((section) => section.todos) : []
  const completedCount = selectedItems.filter((todo) => todo.completed).length
  const totalCount = selectedItems.length
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0
  const canEditDay = selectedDate === today
  const canPlanDay = canEditDay

  useEffect(() => {
    let cancelled = false

    const loadTodos = async () => {
      setLoading(true)
      setError(null)

      try {
        const loadedTodos = await getTodos()

        if (cancelled) {
          return
        }

        setTodos(loadedTodos)
      } catch (loadError) {
        if (!cancelled) {
          const message = loadError instanceof Error ? loadError.message : 'Failed to load todos'
          setError(message)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadTodos()

    return () => {
      cancelled = true
    }
  }, [])

  const refreshTodos = async () => {
    const loadedTodos = await getTodos()
    setTodos(loadedTodos)
  }

  const openCreateList = () => {
    setEditorOrigin('lists')
    setEditorOriginalListName('')
    setEditorListName('')
    setEditorDate(today)
    setEditorContent(DEFAULT_PLAN_TEMPLATE)
    setEditorOpen(true)
  }

  const openList = (listName: string) => {
    setSelectedListName(listName)
    setSelectedDate(today)
    setViewMode('detail')
  }

  const openEditorForSelectedDate = () => {
    const listName = selectedListName ?? ''
    setEditorOrigin('detail')
    setEditorOriginalListName(listName)
    setEditorListName(listName)
    setEditorDate(selectedDate)
    setEditorContent(selectedItems.length > 0 ? serializeTodoPlan(selectedItems) : DEFAULT_PLAN_TEMPLATE)
    setEditorOpen(true)
  }

  const closeEditor = () => {
    setEditorOpen(false)
    setEditorOrigin('lists')
    setEditorOriginalListName('')
    setEditorListName('')
    setEditorDate(today)
    setEditorContent(DEFAULT_PLAN_TEMPLATE)
  }

  const handleSave = async ({
    listName,
    date,
    content,
  }: {
    listName: string
    date: string
    content: string
  }) => {
    const normalizedListName = listName.trim()

    if (!normalizedListName) {
      setError('Todo name is required')
      return
    }

    setIsSaving(true)
    setError(null)

    try {
      const planItems = parseTodoPlan(content)

      if (
        editorOrigin === 'detail' &&
        editorOriginalListName &&
        normalizedListName !== editorOriginalListName
      ) {
        await renameTodoList(editorOriginalListName, normalizedListName)
      }

      await replaceTodosForDate(normalizedListName, date, planItems)
      await refreshTodos()

      if (editorOrigin === 'detail') {
        setSelectedListName(normalizedListName)
        setSelectedDate(date)
        setViewMode('detail')
      } else {
        setSelectedListName(null)
        setViewMode('lists')
      }

      closeEditor()
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Failed to save todo plan'
      setError(message)
    } finally {
      setIsSaving(false)
    }
  }

  const handleToggle = async (todo: Todo) => {
    if (!canEditDay || !selectedGroup) {
      return
    }

    setError(null)

    try {
      await updateTodo(todo.id, { completed: !todo.completed })
      await refreshTodos()
    } catch (toggleError) {
      const message = toggleError instanceof Error ? toggleError.message : 'Failed to update todo'
      setError(message)
    }
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    if (!canEditDay || !selectedGroup || !selectedListName) {
      return
    }

    const { active, over } = event

    if (!over || active.id === over.id) {
      return
    }

    const activeTodo = currentListTodos.find((todo) => todo.id === active.id)
    const overTodo = currentListTodos.find((todo) => todo.id === over.id)

    if (!activeTodo || !overTodo) {
      return
    }

    if (activeTodo.date !== selectedGroup.date || overTodo.date !== selectedGroup.date) {
      return
    }

    if (activeTodo.section !== overTodo.section) {
      return
    }

    const section = selectedGroup.sections.find((item) => item.section === activeTodo.section)
    if (!section) {
      return
    }

    const oldIndex = section.todos.findIndex((todo) => todo.id === active.id)
    const newIndex = section.todos.findIndex((todo) => todo.id === over.id)

    if (oldIndex < 0 || newIndex < 0) {
      return
    }

    const reorderedSectionTodos = arrayMove(section.todos, oldIndex, newIndex)
    const nextGroup = {
      ...selectedGroup,
      sections: selectedGroup.sections.map((currentSection) =>
        currentSection.section === section.section
          ? { ...currentSection, todos: reorderedSectionTodos }
          : currentSection,
      ),
    }

    try {
      await replaceTodosForDate(selectedListName, selectedGroup.date, buildPlanItemsFromGroup(nextGroup))
      await refreshTodos()
    } catch (dragError) {
      const message = dragError instanceof Error ? dragError.message : 'Failed to reorder todo'
      setError(message)
    }
  }

  const handleDeleteList = async () => {
    if (!selectedListName) {
      return
    }

    const confirmed = window.confirm(`Delete "${selectedListName}"? This removes the whole list.`)
    if (!confirmed) {
      return
    }

    setError(null)

    try {
      await deleteTodoList(selectedListName)
      await refreshTodos()
      setSelectedListName(null)
      setSelectedDate(today)
      setViewMode('lists')
    } catch (deleteError) {
      const message = deleteError instanceof Error ? deleteError.message : 'Failed to delete todo list'
      setError(message)
    }
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
  )

  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl bg-[radial-gradient(circle_at_top,_rgba(79,70,229,0.08),_transparent_45%),linear-gradient(180deg,#f8fafc_0%,#f4f4f5_100%)] px-3 pb-28 pt-3 sm:px-4 sm:pt-4">
      <header className="sticky top-0 z-20 -mx-3 mb-4 border-b border-zinc-200/70 bg-white/90 px-3 py-3 backdrop-blur sm:-mx-4 sm:px-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-indigo-600">Offline-first</p>
            <h1 className="text-lg font-semibold text-zinc-900 sm:text-2xl">
              {viewMode === 'lists' ? 'Todo Lists' : 'Todo List'}
            </h1>
          </div>

          {viewMode === 'detail' ? (
            <button
              className="rounded-full border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 shadow-sm"
              onClick={() => {
                setViewMode('lists')
                setSelectedListName(null)
              }}
              type="button"
            >
              Back to Todo Lists
            </button>
          ) : (
            <button
              className="rounded-full border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 shadow-sm"
              onClick={openCreateList}
              type="button"
            >
              Create Todo
            </button>
          )}
        </div>

        {viewMode === 'detail' ? (
          <>
            <div className="mt-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-zinc-400">Selected list</p>
                <h2 className="truncate text-sm font-semibold text-zinc-900 sm:text-base">
                  {selectedListName ?? 'No list selected'}
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  {formatDateLabel(selectedDate)} {canEditDay ? 'Today' : 'Read only'}
                </p>
              </div>
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-600">
                {progressPercent}%
              </span>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-700 shadow-sm"
                onClick={() => setSelectedDate((current) => addDaysIso(current, -1))}
                type="button"
                aria-label="Previous day"
              >
                ←
              </button>

              <button
                className={`min-w-0 flex-1 rounded-full border px-3 py-2 text-sm font-semibold shadow-sm ${
                  canEditDay
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-zinc-200 bg-white text-zinc-700'
                }`}
                onClick={() => setSelectedDate(today)}
                type="button"
              >
                {canEditDay ? 'Today' : 'Jump to Today'}
              </button>

              <button
                className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-700 shadow-sm"
                onClick={() => setSelectedDate((current) => addDaysIso(current, 1))}
                type="button"
                aria-label="Next day"
              >
                →
              </button>
            </div>

            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-400">
                <span>Progress</span>
                <span>
                  {completedCount}/{totalCount} {totalCount > 0 ? `(${progressPercent}%)` : ''}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-zinc-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-lime-500 to-indigo-500 transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {!canEditDay ? (
              <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                History and future dates are read only. You can browse them, but cannot drag or check todos.
              </p>
            ) : null}
          </>
        ) : (
          <p className="mt-3 text-xs text-zinc-500">
            Tap a routine to open it. Create Todo adds a new routine using the mobile-friendly single box editor.
          </p>
        )}
      </header>

      {error ? (
        <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
      ) : null}

      {loading ? (
        <p className="rounded-2xl border border-zinc-200 bg-white p-3 text-sm text-zinc-600 shadow-sm">
          Loading todos…
        </p>
      ) : null}

      {!loading && viewMode === 'lists' ? (
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white px-3">
          {listGroups.map((group) => (
            <div key={group.listName} className="border-b border-zinc-200 last:border-b-0">
              <TodoListCard title={group.listName} onClick={() => openList(group.listName)} />
            </div>
          ))}

          {listGroups.length === 0 ? (
            <p className="p-3 text-sm text-zinc-600">
              No todo lists yet. Tap <strong>Create Todo</strong> to add one.
            </p>
          ) : null}
        </div>
      ) : null}

      {!loading && viewMode === 'detail' ? (
        <section className="space-y-3">
          {canPlanDay ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-zinc-500">
                Drag cards by the handle on today. Past days stay locked for review.
              </p>
              <button
                className="rounded-full border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold uppercase tracking-wide text-zinc-700 shadow-sm"
                onClick={openEditorForSelectedDate}
                type="button"
              >
                Edit
              </button>
            </div>
          ) : null}

          {displayGroup ? (
            <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd} sensors={sensors}>
              <div className="space-y-3">
                {displayGroup.sections.map((section) => (
                  <section key={`${displayGroup.date}-${section.section}`} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.24em] text-zinc-500">
                        {section.label}
                      </h3>
                      <span className="text-[11px] text-zinc-400">{section.todos.length}</span>
                    </div>

                    {section.todos.length > 0 ? (
                      <SortableContext
                        items={section.todos.map((todo) => todo.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <ul className="space-y-2">
                          {section.todos.map((todo) => (
                            <TodoItem key={todo.id} onToggle={handleToggle} readOnly={!canEditDay} todo={todo} />
                          ))}
                        </ul>
                      </SortableContext>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/70 p-4 text-sm text-zinc-400">
                        No todos in this section.
                      </div>
                    )}
                  </section>
                ))}
              </div>
            </DndContext>
          ) : (
            <div className="rounded-3xl border border-dashed border-zinc-300 bg-white/70 p-5 text-sm text-zinc-500">
              <p>No todos for {formatDateLabel(selectedDate)} yet.</p>
              {canPlanDay ? (
                <button
                  className="mt-3 rounded-full border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold uppercase tracking-wide text-zinc-700 shadow-sm"
                  onClick={openEditorForSelectedDate}
                  type="button"
                >
                  Create Todo
                </button>
              ) : null}
            </div>
          )}

          <button
            className="mt-6 w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
            onClick={handleDeleteList}
            type="button"
          >
            Delete Todo List
          </button>
        </section>
      ) : null}

      <TodoEditor
        content={editorContent}
        date={editorDate}
        isSaving={isSaving}
        listName={editorListName}
        title={editorOrigin === 'detail' ? 'Edit Todo List' : 'Create Todo'}
        onClose={closeEditor}
        onContentChange={setEditorContent}
        onListNameChange={setEditorListName}
        onSubmit={handleSave}
        open={editorOpen}
      />
    </main>
  )
}
