declare module 'bun:sqlite' {
  export class Database {
    constructor(
      filename: string,
      options?: { readonly?: boolean; create?: boolean },
    )
    close(): void
    exec(sql: string): void
    query(sql: string): {
      get(): Record<string, unknown> | null
    }
  }
}
