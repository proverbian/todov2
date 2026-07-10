import type { SortOrder, Todo } from '../types'
import { formatSectionLabel, getSectionOrderRank } from './plan'

export interface TodoSectionGroup {
  section: string
  label: string
  todos: Todo[]
}

export interface TodoDateGroup {
  date: string
  label: string
  sections: TodoSectionGroup[]
}

function parseIsoDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

export function formatDisplayDate(date: string): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })

  return formatter.format(parseIsoDate(date)).toUpperCase()
}

export function groupTodosByDate(todos: Todo[], sortOrder: SortOrder): TodoDateGroup[] {
  const grouped = new Map<
    string,
    {
      date: string
      label: string
      sections: Map<string, Todo[]>
      sectionOrder: string[]
    }
  >()

  const sortedTodos = [...todos].sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  for (const todo of sortedTodos) {
    if (!grouped.has(todo.date)) {
      grouped.set(todo.date, {
        date: todo.date,
        label: formatDisplayDate(todo.date),
        sections: new Map<string, Todo[]>(),
        sectionOrder: [],
      })
    }

    const group = grouped.get(todo.date)

    if (!group) {
      continue
    }

    if (!group.sections.has(todo.section)) {
      group.sections.set(todo.section, [])
      group.sectionOrder.push(todo.section)
    }

    group.sections.get(todo.section)?.push(todo)
  }

  const sortedGroups = [...grouped.values()].sort((a, b) => {
    return sortOrder === 'newest' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)
  })

  return sortedGroups.map((group) => {
    const sectionOrder = [...group.sectionOrder].sort((a, b) => {
      const rankDelta = getSectionOrderRank(a) - getSectionOrderRank(b)

      if (rankDelta !== 0) {
        return rankDelta
      }

      return a.localeCompare(b)
    })

    return {
      date: group.date,
      label: group.label,
      sections: sectionOrder.map((section) => ({
        section,
        label: formatSectionLabel(section),
        todos: (group.sections.get(section) ?? []).sort((a, b) => {
          const orderDelta = a.sortIndex - b.sortIndex

          if (orderDelta !== 0) {
            return orderDelta
          }

          return a.createdAt.localeCompare(b.createdAt)
        }),
      })),
    }
  })
}
