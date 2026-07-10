/// <reference types="vite/client" />

declare module 'sql.js' {
  export type SqlJsConfig = {
    locateFile?: (file: string, prefix: string) => string
  }

  export type SqlJsStatic = {
    Database: new (data?: Uint8Array) => Database
  }

  export type Statement = {
    bind: (values: unknown[]) => void
    free: () => void
    getAsObject: () => Record<string, unknown>
    run: (values?: unknown[]) => void
    step: () => boolean
  }

  export type Database = {
    export: () => Uint8Array
    prepare: (sql: string) => Statement
    run: (sql: string) => void
  }

  export default function initSqlJs(config?: SqlJsConfig): Promise<SqlJsStatic>
}

declare module 'virtual:pwa-register' {
  export function registerSW(options?: { immediate?: boolean }): () => void
}
