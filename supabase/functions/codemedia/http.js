const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, X-Codemedia-Session',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
}

export async function serveApi(request, worker, DB) {
  if (request.method === 'OPTIONS') return new Response(null, {status:204,headers:cors})
  const pathname = new URL(request.url).pathname
  const match = /^(?:\/functions\/v1)?\/codemedia(\/api\/.*)$/.exec(pathname)
  if (!match) return Response.json({error:'Page unavailable.'}, {status:404,headers:cors})
  const response = await worker.fetch(request, {DB, apiPath:match[1], bearerSessions:true})
  const headers = new Headers(response.headers)
  for (const [name,value] of Object.entries(cors)) headers.set(name,value)
  return new Response(response.body,{status:response.status,headers})
}
