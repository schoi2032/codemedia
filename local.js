import { createServer } from 'node:http'
import { openDatabase } from './sqlite.js'
import { Readable } from 'node:stream'
import './build.js'

const { default: worker } = await import('./dist/server/index.js')
const DB = openDatabase(process.env.CODEMEDIA_DB || 'codemedia.sqlite')
const origin = process.env.CODEMEDIA_ORIGIN || 'http://localhost:' + (process.env.PORT || 3000)
createServer(async (req,res) => {
  try {
    const url = new URL(origin)
    const incoming = new URL(req.url, 'http://localhost')
    url.pathname = incoming.pathname
    url.search = incoming.search
    const body = ['GET','HEAD'].includes(req.method) ? undefined : Readable.toWeb(req)
    const response = await worker.fetch(new Request(url,{method:req.method,headers:req.headers,body,duplex:'half'}),{DB})
    res.writeHead(response.status,Object.fromEntries(response.headers))
    if (response.body) Readable.fromWeb(response.body).pipe(res)
    else res.end()
  } catch (error) {
    console.error(error)
    res.writeHead(500).end()
  }
}).listen(process.env.PORT || 3000,process.env.CODEMEDIA_HOST || '127.0.0.1',() => console.log(origin))
