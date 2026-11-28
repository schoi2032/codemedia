import postgres from 'npm:postgres@3.4.7'
import { Buffer } from 'node:buffer'
import worker from './worker.generated.js'
import { postgresAdapter } from './postgres-adapter.js'
import { serveApi } from './http.js'

const connection = Deno.env.get('SUPABASE_DB_URL')
if (!connection) throw new Error('SUPABASE_DB_URL is unavailable.')

const client = postgres(connection, { prepare: false, max: 1, idle_timeout: 20 })
const DB = postgresAdapter((query, values) => client.unsafe(query, values.map(value =>
  value instanceof ArrayBuffer ? Buffer.from(value) : value
)))
Deno.serve(request => serveApi(request, worker, DB))
