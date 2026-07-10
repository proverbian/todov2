import type { Todo } from '../types'

export const DEFAULT_SECTION_ORDER = ['morning', 'afternoon', 'evening'] as const

export const DEFAULT_PLAN_TEMPLATE = [
  '--morning--',
  'todo1',
  'todo2',
  '',
  '--afternoon--',
  'todo3',
  'todo4',
  '',
  '--evening--',
  'todo5',
  'todo6',
  '',
  '--custom time here--',
  'todo7',
  'todo8',
].join('\n')

const sectionHeaderPattern = /^--\s*(.+?)\s*-{1,2}\s*$/

function normalizeSectionLabel(section: string): string {
  return section.trim().toLowerCase()
}

function sectionRank(section: string): number {
  const normalized = normalizeSectionLabel(section)
  const rank = DEFAULT_SECTION_ORDER.indexOf(normalized as (typeof DEFAULT_SECTION_ORDER)[number])

  return rank >= 0 ? rank : DEFAULT_SECTION_ORDER.length
}

export interface ParsedPlanItem {
  section: string
  title: string
}

export function parseTodoPlan(content: string): ParsedPlanItem[] {
  const items: ParsedPlanItem[] = []
  const lines = content.split(/\r?\n/)
  let currentSection: string = DEFAULT_SECTION_ORDER[0]

  for (const line of lines) {
    const trimmed = line.trim()

    if (!trimmed) {
      continue
    }

    const sectionMatch = trimmed.match(sectionHeaderPattern)

    if (sectionMatch) {
      currentSection = normalizeSectionLabel(sectionMatch[1])
      continue
    }

    items.push({
      section: currentSection,
      title: trimmed,
    })
  }

  return items
}

export function serializeTodoPlan(todos: Todo[]): string {
  if (todos.length === 0) {
    return DEFAULT_PLAN_TEMPLATE
  }

  const sectionBuckets = new Map<string, Todo[]>()
  const sectionOrder: string[] = []

  for (const todo of [...todos].sort((a, b) => {
    const orderDelta = a.sortIndex - b.sortIndex

    if (orderDelta !== 0) {
      return orderDelta
    }

    return a.createdAt.localeCompare(b.createdAt)
  })) {
    if (!sectionBuckets.has(todo.section)) {
      sectionBuckets.set(todo.section, [])
      sectionOrder.push(todo.section)
    }

    sectionBuckets.get(todo.section)?.push(todo)
  }

  sectionOrder.sort((a, b) => {
    const rankDelta = sectionRank(a) - sectionRank(b)

    if (rankDelta !== 0) {
      return rankDelta
    }

    return a.localeCompare(b)
  })

  return sectionOrder
    .map((section) => {
      const titles = sectionBuckets.get(section) ?? []

      return [`--${section}--`, ...titles.map((todo) => todo.title)].join('\n')
    })
    .join('\n\n')
}

export function formatSectionLabel(section: string): string {
  return section.toUpperCase()
}

export function getSectionOrderRank(section: string): number {
  return sectionRank(section)
}
