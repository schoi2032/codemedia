import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

export function openDatabase(filename) {
  const db = new DatabaseSync(filename)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  db.exec(readFileSync('drizzle/0001_initial.sql','utf8'))
  db.exec('BEGIN IMMEDIATE')
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version
    if (version < 1) {
      db.exec(readFileSync('drizzle/0002_community.sql','utf8'))
      db.exec('PRAGMA user_version=1')
    }
    if (version < 2) {
      db.exec(readFileSync('drizzle/0003_search_and_bookmarks.sql','utf8'))
      db.exec('PRAGMA user_version=2')
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    db.close()
    throw error
  }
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
