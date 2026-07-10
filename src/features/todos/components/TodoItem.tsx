import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

import type { Todo } from '../types'

interface TodoItemProps {
  todo: Todo
  readOnly: boolean
  onToggle: (todo: Todo) => void
}

function DragHandleIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 fill-current">
      <circle cx="5" cy="5" r="1.2" />
      <circle cx="5" cy="10" r="1.2" />
      <circle cx="5" cy="15" r="1.2" />
      <circle cx="10" cy="5" r="1.2" />
      <circle cx="10" cy="10" r="1.2" />
      <circle cx="10" cy="15" r="1.2" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-[2.2]">
      <path d="m4.5 10.5 3.2 3.2L15.5 5.8" />
    </svg>
  )
}

export function TodoItem({ todo, readOnly, onToggle }: TodoItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: todo.id,
    disabled: readOnly,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`touch-manipulation rounded-2xl border bg-white p-3 shadow-sm transition ${
        todo.completed ? 'border-emerald-200 bg-emerald-50/70' : 'border-zinc-200'
      }`}
    >
      <div className="flex items-start gap-3">
        <button
          aria-label={`Drag ${todo.title}`}
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500 ${
            readOnly ? 'pointer-events-none opacity-30' : 'active:cursor-grabbing'
          }`}
          type="button"
          {...attributes}
          {...listeners}
        >
          <DragHandleIcon />
        </button>

        <button
          aria-label={todo.completed ? `Mark ${todo.title} as pending` : `Mark ${todo.title} as completed`}
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
            todo.completed
              ? 'border-emerald-200 bg-emerald-600 text-white'
              : 'border-zinc-200 bg-white text-zinc-400'
          } ${readOnly ? 'pointer-events-none opacity-50' : ''}`}
          onClick={() => onToggle(todo)}
          type="button"
          disabled={readOnly}
        >
          <CheckIcon />
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-zinc-400">
            {todo.section}
          </p>
          <p
            className={`mt-1 text-sm font-medium leading-5 sm:text-[15px] ${
              todo.completed ? 'text-zinc-500 line-through' : 'text-zinc-900'
            }`}
          >
            {todo.title}
          </p>
        </div>
      </div>
    </li>
  )
}
