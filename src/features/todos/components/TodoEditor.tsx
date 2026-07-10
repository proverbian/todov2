import type { FormEvent } from 'react'

interface TodoEditorProps {
  open: boolean
  title: string
  listName: string
  date: string
  content: string
  isSaving: boolean
  onClose: () => void
  onListNameChange: (listName: string) => void
  onContentChange: (content: string) => void
  onSubmit: (input: { listName: string; date: string; content: string }) => Promise<void>
}

export function TodoEditor({
  open,
  title,
  listName,
  date,
  content,
  isSaving,
  onClose,
  onListNameChange,
  onContentChange,
  onSubmit,
}: TodoEditorProps) {
  if (!open) {
    return null
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    await onSubmit({ listName, date, content })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/45 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:justify-center">
      <form
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white p-4 shadow-2xl sm:max-h-[90dvh] sm:p-6"
        onSubmit={submit}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">{title}</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Use `--morning--`, `--afternoon--`, `--evening--`, or any custom section heading.
            </p>
          </div>
          <button
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          <label className="block text-sm font-medium text-zinc-800">
            Todo name
            <input
              required
              className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              placeholder="sons routine"
              value={listName}
              onChange={(event) => onListNameChange(event.target.value)}
              type="text"
            />
          </label>

          <label className="block text-sm font-medium text-zinc-800">
            Todo box
            <textarea
              className="mt-1 min-h-[42vh] w-full rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-sm leading-6 text-zinc-900 outline-none focus:border-indigo-400 focus:bg-white sm:min-h-[360px]"
              value={content}
              onChange={(event) => onContentChange(event.target.value)}
              spellCheck={false}
            />
          </label>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-zinc-100 pt-4">
          <p className="text-xs text-zinc-500">
            Example:
            <span className="ml-1 font-mono text-zinc-700">--morning--</span>
          </p>

          <div className="flex justify-end gap-2">
            <button
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700"
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
