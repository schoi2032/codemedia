const day = 86400000
const tags = ['Project','Help','Issue','Showcase']
const encode = new TextEncoder()
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('')
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const digest = async value => hex(await crypto.subtle.digest('SHA-256',encode.encode(value)))
async function derive(password,salt) {
  const key = await crypto.subtle.importKey('raw',encode.encode(password),'PBKDF2',false,['deriveBits'])
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encode.encode(salt),iterations:100000},key,256))
}
function same(a,b) {
  let diff = a.length ^ b.length
  for (let i=0;i<b.length;i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
const fail = (message,status=400) => { throw Object.assign(new Error(message),{status}) }
function field(value,max,min=0) {
  const content = typeof value === 'string' ? value.trim() : ''
  if (content.length < min || content.length > max) fail('Check the length of your entries.')
  return content
}
function link(value) {
  const content = field(value,2000)
  if (!content) return null
  try {
    const url = new URL(content)
    if (['http:','https:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {}
  fail('Use a valid http or https link.')
}
function hashtags(value) {
  const entries = field(value,240).toLowerCase().split(/[\s,]+/).filter(Boolean).map(tag=>tag.replace(/^#/,''))
  const unique = [...new Set(entries)]
  if (unique.length > 8 || unique.some(tag=>!/^[a-z0-9][a-z0-9-]{0,23}$/.test(tag))) {
    fail('Use up to 8 hashtags, each up to 24 letters, numbers, or hyphens.')
  }
  return unique.join(' ')
}
const searchPattern = value => '%'+value.replace(/[!%_]/g,'!$&')+'%'
const headers = {'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Cache-Control':'no-store'}
const json = (data,status=200,extra={}) => Response.json(data,{status,headers:{...headers,...extra}})

export default {
  async fetch(req,env) {
    try {
      const url = new URL(req.url)
      const path = env.apiPath || url.pathname
      if (path === '/' && req.method === 'GET') return new Response(page,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'"}})
      const write = req.method === 'POST'
      if (!write && req.method !== 'GET') fail('Method unavailable.',405)
      if (write && !env.bearerSessions && req.headers.get('Origin') !== url.origin) fail('Invalid request origin.',403)
      const sql = (query,...args) => env.DB.prepare(query).bind(...args)
      const rows = async (...args) => (await sql(...args).all()).results
      const now = Date.now()
      const token = env.bearerSessions
        ? /^[a-f0-9]{64}$/.exec(req.headers.get('X-Codemedia-Session') || '')?.[0]
        : /(?:^|;\s*)cm_session=([0-9a-f]{64})(?:;|$)/.exec(req.headers.get('Cookie') || '')?.[1]
      const session = token && await digest(token)
      const me = session && await sql('SELECT users.id,name,bio FROM users JOIN sessions ON sessions.uid=users.id WHERE token=? AND expires>?',session,now).first()
      const cookie = (value,age) => 'cm_session='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(url.protocol==='https:'?'; Secure':'')
      const read = async (limit, multipart = false) => {
        const reader = req.body?.getReader()
        if (!reader) fail('Missing request body.')
        const chunks = []
        let size = 0
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > limit) { await reader.cancel(); fail('Upload is too large.',413) }
          chunks.push(value)
        }
        const body = new Response(new Blob(chunks),{headers:{'Content-Type':req.headers.get('Content-Type') || ''}})
        try { return await (multipart ? body.formData() : body.json()) } catch { fail('Invalid request body.') }
      }
      if (path === '/api/me' && !write) return json(me || null)
      if (write && ['/api/register','/api/login'].includes(path)) {
        const data = (await read(4096)) || {}
        const id = field(data.id,24,3).toLowerCase()
        const password = data.password
        if (!/^[a-z0-9_]{3,24}$/.test(id)) fail('Use 3–24 letters, digits, or underscores for your ID.')
        if (typeof password !== 'string' || password.length < 8 || password.length > 128) fail('Use a password with 8–128 characters.')
        const ip = req.headers.get('CF-Connecting-IP') || req.headers.get('X-Real-IP') || 'unknown'
        for (const [key,limit] of [['ip:'+ip,40],['account:'+id,10]]) {
          const bucket = await digest(key)
          const attempt = await sql('INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN attempts.expires<=? THEN 1 ELSE attempts.count+1 END, expires=CASE WHEN attempts.expires<=? THEN excluded.expires ELSE attempts.expires END RETURNING count',bucket,now+900000,now,now).first()
          if (attempt.count > limit) fail('Too many attempts. Try again in 15 minutes.',429)
        }
        let account = await sql('SELECT * FROM users WHERE id=?',id).first()
        if (path.endsWith('register')) {
          if (account) fail('That ID is already in use.',409)
          const salt = random()
          account = await sql("INSERT INTO users (id,salt,password,name) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id,name,bio",id,salt,await derive(password,salt),id).first()
          if (!account) fail('That ID is already in use.',409)
        } else {
          const hash = await derive(password,account?.salt || '0'.repeat(64))
          if (!account || !same(hash,account.password)) fail('Check your ID and password.',401)
        }
        const value = random()
        await sql('INSERT INTO sessions VALUES (?,?,?)',await digest(value),id,now+30*day).run()
        if (session) await sql('DELETE FROM sessions WHERE token=?',session).run()
        await sql('DELETE FROM sessions WHERE expires<=?',now).run()
        await sql('DELETE FROM attempts WHERE expires<=?',now).run()
        const user = {id,name:account.name,bio:account.bio}
        if (env.bearerSessions) return json({...user,sessionToken:value})
        return json(user,200,{'Set-Cookie':cookie(value,30*86400)})
      }
      if (path === '/api/logout' && write) {
        if (session) await sql('DELETE FROM sessions WHERE token=?',session).run()
        return env.bearerSessions ? json({}) : json({},200,{'Set-Cookie':cookie('',0)})
      }
      const blocked = 'EXISTS (SELECT 1 FROM blocks WHERE (uid=? AND target=?) OR (uid=? AND target=?))'
      const visiblePost = 'NOT EXISTS (SELECT 1 FROM blocks WHERE (uid=? AND target=p.uid) OR (uid=p.uid AND target=?))'
      if (path === '/api/feed' && !write) {
        const tag = url.searchParams.get('tag')
        const uid = me?.id || ''
        const before = Number(url.searchParams.get('before') || now+1)
        const cursor = url.searchParams.get('cursor') || ''
        const following = url.searchParams.get('following') === '1'
        const saved = url.searchParams.get('saved') === '1'
        if ((following || saved) && !me) fail('Sign in to continue.',401)
        const query = field(url.searchParams.get('q'),100)
        const hashtag = field(url.searchParams.get('hashtag'),24).toLowerCase()
        if (hashtag && !/^[a-z0-9][a-z0-9-]*$/.test(hashtag)) fail('Invalid hashtag.')
        const pattern = searchPattern(query)
        const results = await rows(`SELECT p.id,p.uid,p.title,p.body,p.tag,p.created,p.mime,p.hashtags,u.name,s.comment_id AS solution
          FROM posts p JOIN users u ON u.id=p.uid LEFT JOIN post_solutions s ON s.post_id=p.id
          WHERE (p.created,p.id)<(?,?)
          AND (?='' OR p.tag=?) AND (?='' OR p.uid=?)
          AND (?=0 OR EXISTS (SELECT 1 FROM follows WHERE uid=? AND target=p.uid))
          AND (?=0 OR EXISTS (SELECT 1 FROM bookmarks WHERE uid=? AND post_id=p.id))
          AND (?=0 OR s.comment_id IS NOT NULL)
          AND (?='' OR LOWER(p.title) LIKE LOWER(?) ESCAPE '!' OR LOWER(p.body) LIKE LOWER(?) ESCAPE '!')
          AND (?='' OR (' ' || p.hashtags || ' ') LIKE ?)
          AND ${visiblePost}
          ORDER BY p.created DESC,p.id DESC LIMIT 12`,before,cursor,tag||'',tag||'',url.searchParams.get('user')||'',url.searchParams.get('user')||'',
          Number(following),uid,Number(saved),uid,Number(url.searchParams.get('solved')==='1'),query,pattern,pattern,hashtag,'% '+hashtag+' %',uid,uid)
        return json(results)
      }
      if (path.startsWith('/api/image/') && !write) {
        const uid = me?.id || ''
        const image = await sql('SELECT mime,img FROM posts p WHERE id=? AND NOT EXISTS (SELECT 1 FROM blocks WHERE (uid=? AND target=p.uid) OR (uid=p.uid AND target=?))',path.slice(11),uid,uid).first()
        if (!image?.mime) fail('Image unavailable.',404)
        return new Response(new Uint8Array(image.img),{headers:{...headers,'Content-Type':image.mime}})
      }
      if (path === '/api/post' && !write) {
        const id = field(url.searchParams.get('id'),36,1)
        const uid = me?.id || ''
        const post = await sql(`SELECT p.id,p.uid,p.title,p.body,p.tag,p.repo_url,p.demo_url,p.snippet,p.hashtags,s.comment_id AS solution,
          EXISTS (SELECT 1 FROM bookmarks WHERE uid=? AND post_id=p.id) AS saved
          FROM posts p LEFT JOIN post_solutions s ON s.post_id=p.id WHERE p.id=? AND ${visiblePost}`,uid,id,uid,uid).first()
        if (!post) fail('Post unavailable.',404)
        const comments = await rows(`SELECT c.id,c.uid,c.body,c.created,u.name FROM post_comments c JOIN users u ON u.id=c.uid
          WHERE c.post_id=? AND NOT EXISTS (SELECT 1 FROM blocks WHERE (uid=? AND target=c.uid) OR (uid=c.uid AND target=?))
          ORDER BY CASE WHEN c.id=(SELECT comment_id FROM post_solutions WHERE post_id=c.post_id) THEN 0 ELSE 1 END,c.created,c.id`,id,uid,uid)
        return json({post,comments})
      }
      if (!me) fail('Sign in to continue.',401)
      if (path === '/api/inbox' && !write) {
        return json(await rows(`WITH conversation AS (
          SELECT id,recipient AS peer,sender,body,created FROM messages WHERE sender=?
          UNION ALL
          SELECT id,sender AS peer,sender,body,created FROM messages WHERE recipient=?
        ), latest AS (
          SELECT *,ROW_NUMBER() OVER (PARTITION BY peer ORDER BY created DESC,id DESC) AS position FROM conversation
        )
        SELECT u.id,u.name,m.sender,m.body,m.created,(
          SELECT COUNT(*) FROM messages incoming
          WHERE incoming.sender=u.id AND incoming.recipient=?
          AND (r.message_id IS NULL OR (incoming.created,incoming.id)>(r.created,r.message_id))
        ) AS unread FROM latest m JOIN users u ON u.id=m.peer
        LEFT JOIN message_reads r ON r.uid=? AND r.peer=u.id
        WHERE m.position=1 AND NOT EXISTS (SELECT 1 FROM blocks WHERE (uid=? AND target=u.id) OR (uid=u.id AND target=?))
        ORDER BY m.created DESC,m.id DESC`,me.id,me.id,me.id,me.id,me.id,me.id))
      }
      if (path === '/api/profile' && !write) {
        const id = url.searchParams.get('id') || me.id
        const user = await sql(`SELECT id,name,bio,(SELECT COUNT(*) FROM follows WHERE target=users.id) followers,
          (SELECT COUNT(*) FROM follows WHERE uid=users.id) following_count,
          EXISTS(SELECT 1 FROM follows WHERE uid=? AND target=users.id) following,
          EXISTS(SELECT 1 FROM blocks WHERE uid=? AND target=users.id) blocked,
          EXISTS(SELECT 1 FROM follows WHERE uid=users.id AND target=?) followed_by
          FROM users WHERE id=?`,me.id,me.id,me.id,id).first()
        if (!user) fail('Profile unavailable.',404)
        return json(user)
      }
      if (['/api/followers','/api/following'].includes(path) && !write) {
        const followers = path === '/api/followers'
        const account = followers ? 'uid' : 'target'
        const owner = followers ? 'target' : 'uid'
        return json(await rows(`SELECT users.id,users.name,
          EXISTS (SELECT 1 FROM follows reciprocal WHERE reciprocal.${account}=? AND reciprocal.${owner}=users.id) AS can_message
          FROM follows relationship JOIN users ON users.id=relationship.${account}
          WHERE relationship.${owner}=?
          AND NOT EXISTS (SELECT 1 FROM blocks WHERE (uid=? AND target=users.id) OR (uid=users.id AND target=?))
          ORDER BY users.id`,me.id,me.id,me.id,me.id))
      }
      if (path === '/api/follow-backs' && !write) {
        return json(await rows(`SELECT users.id,users.name FROM follows incoming
          JOIN users ON users.id=incoming.uid WHERE incoming.target=?
          AND NOT EXISTS (SELECT 1 FROM follows WHERE uid=? AND target=users.id)
          AND NOT EXISTS (SELECT 1 FROM blocks WHERE (uid=? AND target=users.id) OR (uid=users.id AND target=?))
          ORDER BY users.id`,me.id,me.id,me.id,me.id))
      }
      if (path === '/api/messages' && !write) {
        const id = field(url.searchParams.get('id'),24,3)
        const before = Number(url.searchParams.get('before') || now+1)
        return json((await rows(`SELECT id,sender,body,created FROM messages WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?))
          AND (created,id)<(?,?) ORDER BY created DESC,id DESC LIMIT 100`,me.id,id,id,me.id,before,url.searchParams.get('cursor') || '')).reverse())
      }
      if (!write) fail('Page unavailable.',404)
      if (path === '/api/posts' || path === '/api/edit-post') {
        const form = await read(1600000,true)
        const title = field(form.get('title'),100,1)
        const body = field(form.get('body'),3000,1)
        const editing = path === '/api/edit-post'
        const id = editing ? field(form.get('id'),36,1) : crypto.randomUUID()
        const existing = editing && await sql('SELECT tag FROM posts WHERE id=? AND uid=?',id,me.id).first()
        if (editing && !existing) fail('Post unavailable.',404)
        const tag = editing ? existing.tag : form.get('tag')
        if (!tags.includes(tag)) fail('Select a post tag.')
        const file = form.get('image')
        let mime = null, img = null
        if (file?.size) {
          if (file.size > 1500000) fail('Choose an image under 1.5 MB.',413)
          img = await file.arrayBuffer()
          const bytes = new Uint8Array(img)
          const signature = hex(bytes.slice(0,12))
          if (signature.startsWith('89504e470d0a1a0a')) mime = 'image/png'
          if (signature.startsWith('ffd8ff')) mime = 'image/jpeg'
          if (/^52494646........57454250/.test(signature)) mime = 'image/webp'
          if (!mime) fail('Use a PNG, JPEG, or WebP image.')
        }
        const project = ['Project','Showcase'].includes(tag)
        const rawSnippet = form.get('snippet')
        if (rawSnippet != null && typeof rawSnippet !== 'string') fail('Paste your code as text.')
        const snippet = rawSnippet?.replaceAll('\r\n','\n') || ''
        if (snippet.length > 6000) fail('Use a code snippet up to 6,000 characters.')
        const details = [project?link(form.get('repo_url')):null,project?link(form.get('demo_url')):null,snippet.trim()?snippet:null,hashtags(form.get('hashtags'))]
        if (editing) {
          const result = await sql(`UPDATE posts SET title=?,body=?,repo_url=?,demo_url=?,snippet=?,hashtags=?,
            mime=COALESCE(?,mime),img=COALESCE(?,img) WHERE id=? AND uid=? RETURNING id`,title,body,...details,mime,img,id,me.id).first()
          if (!result) fail('Post unavailable.',404)
          return json({})
        }
        await sql('INSERT INTO posts (id,uid,title,body,tag,mime,img,created,repo_url,demo_url,snippet,hashtags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          id,me.id,title,body,tag,mime,img,now,...details).run()
        return json({},201)
      }
      const data = (await read(12000)) || {}
      if (path === '/api/bookmark') {
        const id = field(data.id,36,1)
        if (data.enabled === true) {
          await sql(`INSERT INTO bookmarks (uid,post_id) SELECT CAST(? AS TEXT),p.id FROM posts p
            WHERE p.id=? AND ${visiblePost} ON CONFLICT DO NOTHING`,me.id,id,me.id,me.id).run()
        } else await sql('DELETE FROM bookmarks WHERE uid=? AND post_id=?',me.id,id).run()
        return json({})
      }
      if (path === '/api/edit-comment') {
        const result = await sql(`UPDATE post_comments SET body=? WHERE id=? AND uid=?
          AND EXISTS (SELECT 1 FROM posts p WHERE p.id=post_comments.post_id AND ${visiblePost}) RETURNING id`,
          field(data.body,1500,1),field(data.id,36,1),me.id,me.id,me.id).first()
        if (!result) fail('Comment unavailable.',404)
        return json({})
      }
      if (path === '/api/read-messages') {
        const peer = field(data.peer,24,3)
        await sql(`INSERT INTO message_reads (uid,peer,created,message_id)
          SELECT recipient,sender,created,id FROM messages WHERE recipient=? AND sender=? AND id=?
          ON CONFLICT (uid,peer) DO UPDATE SET created=excluded.created,message_id=excluded.message_id
          WHERE (excluded.created,excluded.message_id)>(message_reads.created,message_reads.message_id)`,
          me.id,peer,field(data.id,36,1)).run()
        return json({})
      }
      if (path === '/api/comments') {
        const result = await sql(`INSERT INTO post_comments (id,post_id,uid,body,created)
          SELECT CAST(? AS TEXT),p.id,CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS BIGINT) FROM posts p
          WHERE p.id=? AND ${visiblePost} RETURNING id`,crypto.randomUUID(),me.id,field(data.body,1500,1),now,
          field(data.id,36,1),me.id,me.id).first()
        if (!result) fail('Post unavailable.',404)
        return json({},201)
      }
      if (path === '/api/solution') {
        const id = field(data.id,36,1)
        const comment = field(data.comment,36)
        if (comment) {
          const result = await sql(`INSERT INTO post_solutions (post_id,comment_id)
            SELECT p.id,c.id FROM posts p JOIN post_comments c ON c.post_id=p.id
            WHERE p.id=? AND p.uid=? AND p.tag='Help' AND c.id=?
            AND NOT EXISTS (SELECT 1 FROM blocks WHERE (uid=? AND target=c.uid) OR (uid=c.uid AND target=?))
            ON CONFLICT (post_id) DO UPDATE SET comment_id=excluded.comment_id RETURNING post_id`,id,me.id,comment,me.id,me.id).first()
          if (!result) fail('This comment cannot be marked as the solution.',403)
        } else {
          await sql(`DELETE FROM post_solutions WHERE post_id IN (SELECT id FROM posts WHERE id=? AND uid=? AND tag='Help')`,id,me.id).run()
        }
        return json({})
      }
      if (path === '/api/profile') {
        await sql('UPDATE users SET name=?,bio=? WHERE id=?',field(data.name,48,1),field(data.bio,500),me.id).run()
        return json({})
      }
      if (path === '/api/delete-post') {
        await sql('DELETE FROM posts WHERE id=? AND uid=?',field(data.id,36,1),me.id).run()
        return json({})
      }
      if (!['/api/follow','/api/block','/api/messages'].includes(path)) fail('Page unavailable.',404)
      const id = field(data.id,24,3)
      if (id === me.id || !await sql('SELECT id FROM users WHERE id=?',id).first()) fail('Account unavailable.',404)
      if (path === '/api/block') {
        if (data.enabled) {
          await sql('INSERT INTO blocks VALUES (?,?) ON CONFLICT DO NOTHING',me.id,id).run()
          await sql('DELETE FROM follows WHERE (uid=? AND target=?) OR (uid=? AND target=?)',me.id,id,id,me.id).run()
        } else await sql('DELETE FROM blocks WHERE uid=? AND target=?',me.id,id).run()
        return json({})
      }
      if (path === '/api/follow') {
        if (data.enabled) {
          if (await sql(`SELECT 1 AS blocked WHERE ${blocked}`,me.id,id,id,me.id).first()) fail('Following is unavailable for this account.',403)
          await sql(`INSERT INTO follows SELECT CAST(? AS TEXT),CAST(? AS TEXT) WHERE NOT ${blocked} ON CONFLICT DO NOTHING`,me.id,id,me.id,id,id,me.id).run()
        }
        else await sql('DELETE FROM follows WHERE uid=? AND target=?',me.id,id).run()
        return json({})
      }
      const body = field(data.body,2000,1)
      const result = await sql(`INSERT INTO messages SELECT CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS BIGINT) WHERE NOT ${blocked}
        AND EXISTS (SELECT 1 FROM follows WHERE uid=? AND target=?) AND EXISTS (SELECT 1 FROM follows WHERE uid=? AND target=?)
        RETURNING id`,crypto.randomUUID(),me.id,id,body,now,me.id,id,id,me.id,me.id,id,id,me.id).first()
      if (!result) fail('Messages are available when you follow each other and neither account has blocked the other.',403)
      return json({},201)
    } catch (error) {
      if (!error.status) console.error(error)
      return json({error:error.status ? error.message : 'Something went wrong. Try again.'},error.status || 500)
    }
  }
}
