// Queries are server-owned SQL. Values are always passed separately.
export function postgresAdapter(execute) {
  return {
    prepare(query) {
      let index = 0
      const statement = query.replace(/\?/g, () => '$'+(++index))
      return {
        bind(...values) {
          const run = () => execute(statement, values)
          return {
            first: async () => (await run())[0] ?? null,
            all: async () => ({results: await run()}),
            run
          }
        }
      }
    }
  }
}
