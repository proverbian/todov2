import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import initSqlJs from 'sql.js'

import { initialSeedTodos } from './seedTodos.js'

const PORT = Number(process.env.PORT ?? 8787)
const ROOT_DIR = process.cwd()
const DATA_DIR = resolve(ROOT_DIR, 'data')
const DB_PATH = join(DATA_DIR, 'todo.sqlite')
const DIST_DIR = resolve(ROOT_DIR, 'dist')
const SQL_WASM_PATH = fileURLToPath(new URL('../node_modules/sql.js/dist/sql-wasm.wasm', import.meta.url))
const SQL_PROMISE = initSqlJs({
  locateFile: () => SQL_WASM_PATH,
})

function createSchema(db) {
  db.run(`
    CREATE TABLE IF NOT EXISTS todos (
      id TEXT PRIMARY KEY NOT NULL,
      listName TEXT NOT NULL DEFAULT 'Default',
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      section TEXT NOT NULL,
      sortIndex INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      notes TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_todos_date ON todos(date);
    CREATE INDEX IF NOT EXISTS idx_todos_section ON todos(section);
    CREATE INDEX IF NOT EXISTS idx_todos_createdAt ON todos(createdAt);
  `)
}

function ensureSortIndexColumn(db) {
  const statement = db.prepare('PRAGMA table_info(todos)')
  let hasSortIndex = false

  try {
    while (statement.step()) {
      const row = statement.getAsObject()
      if (row.name === 'sortIndex') {
        hasSortIndex = true
        break
      }
    }
  } finally {
    statement.free()
  }

  if (hasSortIndex) {
    return
  }

  db.run('ALTER TABLE todos ADD COLUMN sortIndex INTEGER NOT NULL DEFAULT 0')

  const todosStatement = db.prepare(
    'SELECT id, listName, date, section FROM todos ORDER BY listName ASC, date ASC, section ASC, createdAt ASC',
  )
  const counters = new Map()
  const updateStatement = db.prepare('UPDATE todos SET sortIndex = ? WHERE id = ?')

  try {
    while (todosStatement.step()) {
      const row = todosStatement.getAsObject()
      const key = `${row.listName ?? 'Default'}\u0000${row.date}\u0000${row.section}`
      const nextIndex = (counters.get(key) ?? 0)
      counters.set(key, nextIndex + 1)
      updateStatement.run([nextIndex, row.id])
    }
  } finally {
    todosStatement.free()
    updateStatement.free()
  }

  persistDatabase(db)
}

function ensureListNameColumn(db) {
  const statement = db.prepare('PRAGMA table_info(todos)')
  let hasListName = false

  try {
    while (statement.step()) {
      const row = statement.getAsObject()
      if (row.name === 'listName') {
        hasListName = true
        break
      }
    }
  } finally {
    statement.free()
  }

  if (!hasListName) {
    db.run("ALTER TABLE todos ADD COLUMN listName TEXT NOT NULL DEFAULT 'Default'")
  }

  db.run("UPDATE todos SET listName = 'Default' WHERE listName IS NULL OR listName = ''")
  persistDatabase(db)
}

function rowToTodo(row) {
  return {
    id: row.id,
    listName: row.listName ?? 'Default',
    title: row.title,
    date: row.date,
    section: row.section,
    sortIndex: Number(row.sortIndex ?? 0),
    completed: row.completed === 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    notes: row.notes ?? undefined,
  }
}

function normalizeSection(section) {
  return String(section).trim().toLowerCase()
}

function persistDatabase(db) {
  mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(DB_PATH, Buffer.from(db.export()))
}

function seedDatabase(db) {
  const statement = db.prepare(`
    INSERT INTO todos (id, listName, title, date, section, sortIndex, completed, createdAt, updatedAt, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const timestamp = new Date().toISOString()
  const counters = new Map()

  try {
    for (const todo of initialSeedTodos) {
      const key = `${todo.date}\u0000${todo.section}`
      const sortIndex = counters.get(key) ?? 0
      counters.set(key, sortIndex + 1)

      statement.run([
        crypto.randomUUID(),
        'Default',
        todo.title,
        todo.date,
        normalizeSection(todo.section),
        sortIndex,
        todo.completed ? 1 : 0,
        timestamp,
        timestamp,
        null,
      ])
    }
  } finally {
    statement.free()
  }
}

function ensureSeedData(db) {
  const statement = db.prepare('SELECT COUNT(*) AS count FROM todos')

  try {
    if (statement.step()) {
      const row = statement.getAsObject()
      const count = Number(row.count ?? 0)

      if (count === 0) {
        seedDatabase(db)
        persistDatabase(db)
      }
    }
  } finally {
    statement.free()
  }
}

async function openDatabase() {
  const SQL = await SQL_PROMISE

  if (!existsSync(DB_PATH)) {
    const db = new SQL.Database()
    createSchema(db)
    seedDatabase(db)
    persistDatabase(db)
    return db
  }

  const data = readFileSync(DB_PATH)
  const db = new SQL.Database(new Uint8Array(data))
  createSchema(db)
  ensureListNameColumn(db)
  ensureSortIndexColumn(db)
  ensureSeedData(db)
  return db
}

async function getTodosForDate(db, date, listName) {
  const normalizedListName = String(listName ?? 'Default').trim() || 'Default'
  const statement = db.prepare(
    'SELECT * FROM todos WHERE date = ? AND listName = ? ORDER BY section ASC, sortIndex ASC, createdAt ASC',
  )
  const todos = []

  try {
    statement.bind([date, normalizedListName])

    while (statement.step()) {
      todos.push(rowToTodo(statement.getAsObject()))
    }
  } finally {
    statement.free()
  }

  return todos
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
  })
  res.end(JSON.stringify(body))
}

function sendText(res, statusCode, body, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
  })
  res.end(body)
}

async function readJsonBody(req) {
  const chunks = []

  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk))
  }

  if (chunks.length === 0) {
    return {}
  }

  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

function parseRoute(url) {
  const pathname = new URL(url, 'http://localhost').pathname
  const parts = pathname.split('/').filter(Boolean)

  return { pathname, parts }
}

async function handleApi(req, res) {
  const { pathname, parts } = parseRoute(req.url ?? '/')
  const method = req.method ?? 'GET'
  const db = await openDatabase()

  try {
    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true })
      return
    }

    if (method === 'GET' && pathname === '/api/todos') {
      const statement = db.prepare(
        'SELECT * FROM todos ORDER BY listName ASC, date DESC, section ASC, sortIndex ASC, createdAt ASC',
      )
      const todos = []

      try {
        while (statement.step()) {
          todos.push(rowToTodo(statement.getAsObject()))
        }
      } finally {
        statement.free()
      }

      sendJson(res, 200, todos)
      return
    }

    if (method === 'GET' && parts[1] === 'days' && parts.length === 3) {
      const date = decodeURIComponent(parts[2])
      const requestUrl = new URL(req.url ?? '/', 'http://localhost')
      const listName = requestUrl.searchParams.get('listName') ?? 'Default'
      const todos = await getTodosForDate(db, date, listName)
      sendJson(res, 200, { date, todos })
      return
    }

    if (method === 'POST' && pathname === '/api/todos') {
      const body = await readJsonBody(req)
      const timestamp = new Date().toISOString()
      const listName = String(body.listName ?? '').trim() || 'Default'
      const section = normalizeSection(body.section ?? '')
      const date = String(body.date ?? '').trim()
      const sortStatement = db.prepare(
        'SELECT COALESCE(MAX(sortIndex), -1) + 1 AS nextIndex FROM todos WHERE listName = ? AND date = ? AND section = ?',
      )
      let sortIndex = 0

      try {
        sortStatement.bind([listName, date, section])

        if (sortStatement.step()) {
          const row = sortStatement.getAsObject()
          sortIndex = Number(row.nextIndex ?? 0)
        }
      } finally {
        sortStatement.free()
      }

      const todo = {
        id: crypto.randomUUID(),
        listName,
        title: String(body.title ?? '').trim(),
        date,
        section,
        sortIndex,
        completed: Boolean(body.completed),
        createdAt: timestamp,
        updatedAt: timestamp,
        notes: body.notes ? String(body.notes).trim() : undefined,
      }

      if (!todo.title) {
        sendJson(res, 400, { error: 'Title is required' })
        return
      }

      const statement = db.prepare(`
        INSERT INTO todos (id, listName, title, date, section, sortIndex, completed, createdAt, updatedAt, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)

      try {
        statement.run([
          todo.id,
          todo.listName,
          todo.title,
          todo.date,
          todo.section,
          todo.sortIndex,
          todo.completed ? 1 : 0,
          todo.createdAt,
          todo.updatedAt,
          todo.notes ?? null,
        ])
      } finally {
        statement.free()
      }

      persistDatabase(db)
      sendJson(res, 201, todo)
      return
    }

    if (parts[1] === 'lists' && parts.length === 3 && method === 'PUT') {
      const oldListName = decodeURIComponent(parts[2])
      const body = await readJsonBody(req)
      const newListName = String(body.listName ?? '').trim()

      if (!newListName) {
        sendJson(res, 400, { error: 'List name is required' })
        return
      }

      if (oldListName === newListName) {
        sendJson(res, 200, { ok: true })
        return
      }

      const updateStatement = db.prepare('UPDATE todos SET listName = ?, updatedAt = ? WHERE listName = ?')
      const timestamp = new Date().toISOString()

      try {
        updateStatement.run([newListName, timestamp, oldListName])
      } finally {
        updateStatement.free()
      }

      persistDatabase(db)
      sendJson(res, 200, { ok: true })
      return
    }

    if (parts[1] === 'lists' && parts.length === 3 && method === 'DELETE') {
      const listName = decodeURIComponent(parts[2])
      const countStatement = db.prepare('SELECT COUNT(*) AS count FROM todos WHERE listName = ?')
      let existingCount = 0

      try {
        countStatement.bind([listName])

        if (countStatement.step()) {
          const row = countStatement.getAsObject()
          existingCount = Number(row.count ?? 0)
        }
      } finally {
        countStatement.free()
      }

      if (existingCount === 0) {
        sendJson(res, 404, { error: 'Todo list not found' })
        return
      }

      const deleteStatement = db.prepare('DELETE FROM todos WHERE listName = ?')

      try {
        deleteStatement.run([listName])
      } finally {
        deleteStatement.free()
      }

      persistDatabase(db)
      sendJson(res, 200, { ok: true })
      return
    }

    if (parts[1] === 'todos' && parts.length === 3) {
      const id = parts[2]

      if (method === 'PUT') {
        const body = await readJsonBody(req)
        const statement = db.prepare('SELECT * FROM todos WHERE id = ? LIMIT 1')

        try {
          statement.bind([id])

          if (!statement.step()) {
            sendJson(res, 404, { error: 'Todo not found' })
            return
          }

          const existing = rowToTodo(statement.getAsObject())
          const listName = body.listName !== undefined ? String(body.listName).trim() || 'Default' : existing.listName
          const date = body.date !== undefined ? String(body.date).trim() : existing.date
          const section = body.section !== undefined ? normalizeSection(body.section) : existing.section
          const movedBucket =
            listName !== existing.listName || date !== existing.date || section !== existing.section
          let sortIndex = existing.sortIndex

          if (movedBucket) {
            const sortStatement = db.prepare(
              'SELECT COALESCE(MAX(sortIndex), -1) + 1 AS nextIndex FROM todos WHERE listName = ? AND date = ? AND section = ?',
            )

            try {
              sortStatement.bind([listName, date, section])

              if (sortStatement.step()) {
                const row = sortStatement.getAsObject()
                sortIndex = Number(row.nextIndex ?? 0)
              }
            } finally {
              sortStatement.free()
            }
          }

          const updatedTodo = {
            ...existing,
            listName,
            title: body.title !== undefined ? String(body.title).trim() : existing.title,
            date,
            section,
            sortIndex,
            completed: body.completed !== undefined ? Boolean(body.completed) : existing.completed,
            notes: body.notes !== undefined ? String(body.notes).trim() || undefined : existing.notes,
            updatedAt: new Date().toISOString(),
          }

          if (!updatedTodo.title) {
            sendJson(res, 400, { error: 'Title is required' })
            return
          }

          const updateStatement = db.prepare(`
            UPDATE todos
            SET listName = ?, title = ?, date = ?, section = ?, sortIndex = ?, completed = ?, updatedAt = ?, notes = ?
            WHERE id = ?
          `)

          try {
            updateStatement.run([
              updatedTodo.listName,
              updatedTodo.title,
              updatedTodo.date,
              updatedTodo.section,
              updatedTodo.sortIndex,
              updatedTodo.completed ? 1 : 0,
              updatedTodo.updatedAt,
              updatedTodo.notes ?? null,
              updatedTodo.id,
            ])
          } finally {
            updateStatement.free()
          }

          persistDatabase(db)
          sendJson(res, 200, updatedTodo)
          return
        } finally {
          statement.free()
        }
      }

      if (method === 'DELETE') {
        const statement = db.prepare('DELETE FROM todos WHERE id = ?')

        try {
          statement.run([id])
        } finally {
          statement.free()
        }

        persistDatabase(db)
        sendJson(res, 200, { ok: true })
        return
      }
    }

    if (parts[1] === 'days' && parts.length === 3 && method === 'PUT') {
      const date = decodeURIComponent(parts[2])
      const body = await readJsonBody(req)
      const items = Array.isArray(body.items) ? body.items : []
      const listName = String(body.listName ?? '').trim() || 'Default'
      const existingTodos = await getTodosForDate(db, date, listName)
      const existingByKey = new Map()

      for (const todo of existingTodos) {
        const key = `${todo.section}\u0000${todo.title}`
        const bucket = existingByKey.get(key) ?? []
        bucket.push(todo)
        existingByKey.set(key, bucket)
      }

      const now = new Date().toISOString()
      const nextTodos = []
      const sectionCounters = new Map()

      for (const item of items) {
        const section = normalizeSection(item.section)
        const title = String(item.title ?? '').trim()

        if (!title) {
          continue
        }

        const key = `${section}\u0000${title}`
        const bucket = existingByKey.get(key)
        const match = bucket?.shift()

        if (match) {
          const nextSortIndex = sectionCounters.get(section) ?? 0
          sectionCounters.set(section, nextSortIndex + 1)
          nextTodos.push({
            ...match,
            listName,
            date,
            section,
            title,
            sortIndex: nextSortIndex,
            updatedAt: now,
          })
          continue
        }

        const nextSortIndex = sectionCounters.get(section) ?? 0
        sectionCounters.set(section, nextSortIndex + 1)

        nextTodos.push({
          id: crypto.randomUUID(),
          listName,
          title,
          date,
          section,
          sortIndex: nextSortIndex,
          completed: false,
          createdAt: now,
          updatedAt: now,
          notes: undefined,
        })
      }

      db.run('BEGIN TRANSACTION')

      try {
        const deleteStatement = db.prepare('DELETE FROM todos WHERE date = ? AND listName = ?')

        try {
          deleteStatement.run([date, listName])
        } finally {
          deleteStatement.free()
        }

        const insertStatement = db.prepare(`
          INSERT INTO todos (id, listName, title, date, section, sortIndex, completed, createdAt, updatedAt, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)

        try {
          for (const todo of nextTodos) {
            insertStatement.run([
              todo.id,
              todo.listName,
              todo.title,
              todo.date,
              todo.section,
              todo.sortIndex,
              todo.completed ? 1 : 0,
              todo.createdAt,
              todo.updatedAt,
              todo.notes ?? null,
            ])
          }
        } finally {
          insertStatement.free()
        }

        db.run('COMMIT')
      } catch (error) {
        db.run('ROLLBACK')
        throw error
      }

      persistDatabase(db)
      sendJson(res, 200, { ok: true })
      return
    }

    sendJson(res, 404, { error: 'Not found' })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown server error'
    sendJson(res, 500, { error: message })
  }
}

async function serveStatic(req, res) {
  const requestUrl = new URL(req.url ?? '/', 'http://localhost')
  let pathname = decodeURIComponent(requestUrl.pathname)

  if (pathname === '/') {
    pathname = '/index.html'
  }

  const filePath = resolve(DIST_DIR, `.${pathname}`)

  if (!filePath.startsWith(DIST_DIR)) {
    sendJson(res, 403, { error: 'Forbidden' })
    return
  }

  if (existsSync(filePath) && !filePath.endsWith('/')) {
    const ext = extname(filePath)
    const contentType =
      ext === '.html'
        ? 'text/html; charset=utf-8'
        : ext === '.js'
          ? 'application/javascript; charset=utf-8'
          : ext === '.css'
            ? 'text/css; charset=utf-8'
            : ext === '.svg'
              ? 'image/svg+xml'
              : ext === '.json'
                ? 'application/json; charset=utf-8'
                : ext === '.wasm'
                  ? 'application/wasm'
                  : 'application/octet-stream'

    const data = readFileSync(filePath)
    res.writeHead(200, { 'Content-Type': contentType })
    res.end(data)
    return
  }

  const indexPath = resolve(DIST_DIR, 'index.html')

  if (existsSync(indexPath)) {
    sendText(res, 200, readFileSync(indexPath, 'utf8'), 'text/html; charset=utf-8')
    return
  }

  sendJson(res, 404, { error: 'Build output not found' })
}

async function main() {
  mkdirSync(DATA_DIR, { recursive: true })
  await openDatabase()

  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname

      if (pathname.startsWith('/api/')) {
        await handleApi(req, res)
        return
      }

      await serveStatic(req, res)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown server error'
      sendJson(res, 500, { error: message })
    }
  })

  server.listen(PORT, () => {
    console.log(`Todo server listening on http://127.0.0.1:${PORT}`)
    console.log(`SQLite database: ${DB_PATH}`)
  })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
