import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

export function openDatabase(filename) {
  const db = new DatabaseSync(filename)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  db.exec(readFileSync('drizzle/0001_initial.sql','utf8'))
  return {
    close: () => db.close(),
    prepare(sql) {
      const statement = db.prepare(sql)
      return {bind(...args) {
        const values = args.map(value => value instanceof ArrayBuffer ? new Uint8Array(value) : value)
        return {
          first: async () => statement.get(...values) || null,
          all: async () => ({results: statement.all(...values)}),
          run: async () => ({meta: statement.run(...values)})
        }
      }}
    }
  }
}
