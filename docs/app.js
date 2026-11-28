const $ = selector => document.querySelector(selector)
const main = $('#main')
const hostedApi = $('meta[name=codemedia-api]')?.content
const apiBase = hostedApi || '/api/'
const sessionKey = 'codemedia-session:' + apiBase
let sessionToken = hostedApi ? localStorage.getItem(sessionKey) : null
const dialog = $('#dialog')
const filters = ['All','Project','Help','Issue','Showcase']
const state = {me:null,view:'feed',tag:'All',revision:0}
const samples = [
  {id:'sample-orbit',uid:'vectorbyte',name:'vectorbyte',tag:'Project',title:'I built a planetarium in my terminal',body:'Orbit is a tiny Rust CLI that renders the night sky with braille characters. The preview shows the first pass at drawing planetary rings.'},
  {id:'sample-parser',uid:'stackmoss',name:'stackmoss',tag:'Help',title:'How would you test this markdown parser?',body:'I have basic cases for nested lists and code blocks. What edge cases would you add before publishing it?'},
  {id:'sample-palette',uid:'pixelroot',name:'pixelroot',tag:'Showcase',title:'A small color palette tool for the command line',body:'Paste a hex color to get accessible foreground colors and export the result as CSS variables.'},
  {id:'sample-keyboard',uid:'keyframe',name:'keyframe',tag:'Issue',title:'Scrolling skips the last item on mobile',body:'My list snaps correctly on desktop. On a smaller viewport the last item appears to stop a few pixels short.'}
]
const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const avatar = name => '<span class="avatar" aria-hidden="true">'+safe(name.slice(0,2).toUpperCase())+'</span>'
const heading = (crumb,title,caption='') => `<div class="page-head"><div class="eyebrow">${crumb}</div><h1>${title}</h1>${caption?'<p class="subtitle">'+caption+'</p>':''}</div>`
const button = (label,action,id='',classes='') => `<button class="${classes}" data-action="${action}" data-id="${safe(id)}">${label}</button>`
const empty = text => '<div class="empty">'+text+'</div>'
let noticeTimer
function notice(message) {
  $('#notice').textContent = message
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { $('#notice').textContent = '' },4500)
}
async function api(path,data) {
  const options = data === undefined ? {} : {method:'POST',body:data instanceof FormData ? data : JSON.stringify(data)}
  options.headers = {}
  if (data !== undefined && !(data instanceof FormData)) options.headers['Content-Type'] = 'application/json'
  if (sessionToken) options.headers['X-Codemedia-Session'] = sessionToken
  if (hostedApi) options.credentials = 'omit'
  const res = await fetch(apiBase+path,options)
  if (!(res.headers.get('Content-Type') || '').includes('application/json')) {
    throw new Error('CODEMEDIA could not reach its API.')
  }
  const json = await res.json()
  if (!res.ok) throw new Error(json.error || 'Request failed.')
  if (hostedApi && json?.sessionToken) {
    sessionToken = json.sessionToken
    localStorage.setItem(sessionKey,sessionToken)
    delete json.sessionToken
  }
  if (hostedApi && (path==='logout' || (path==='me' && !json))) {
    sessionToken = null
    localStorage.removeItem(sessionKey)
  }
  return json
}
const date = value => new Date(Number(value)).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
function showDialog(label,html) {
  $('#dialog-label').textContent = label
  $('#dialog-body').innerHTML = html
  if (!dialog.open) dialog.showModal()
}
function auth(register=false) {
  showDialog(register?'CREATE ACCOUNT':'SIGN IN',`<h2>${register?'Create your account':'Sign in to CODEMEDIA'}</h2><form data-form="${register?'register':'login'}">
    <label>Username / ID<input name="id" required pattern="[a-zA-Z0-9_]{3,24}" autocomplete="username" placeholder="your_handle"></label>
    <label>Password<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="${register?'new-password':'current-password'}" placeholder="At least 8 characters"></label>
    <div class="error" role="alert"></div><button class="primary">${register?'Create account':'Sign in'}</button>
    ${register?button('Already have an account? Sign in','login'):button('Create an account','register')}
  </form>`)
}
function compose() {
  showDialog('NEW POST',`<h2>New post</h2><form data-form="posts"><label>Title<input name="title" required maxlength="100"></label>
    <label>Tag<select name="tag">${filters.slice(1).map(tag=>'<option>'+tag+'</option>').join('')}</select></label>
    <label>Description<textarea name="body" required maxlength="3000"></textarea></label>
    <label>Image · optional · up to 1.5 MB<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label>
    <div class="error" role="alert"></div><button class="primary">Publish post</button></form>`)
}
function profileEditor() {
  showDialog('EDIT PROFILE',`<h2>Edit profile</h2><form data-form="profile">
    <label>Display name<input name="name" maxlength="48" required value="${safe(state.me.name)}"></label>
    <label>Bio<textarea name="bio" maxlength="500">${safe(state.me.bio)}</textarea></label>
    <div class="error" role="alert"></div><button class="primary">Save profile</button></form>`)
}
function route() {
  const [view,id] = location.hash.slice(1).split('/')
  state.view = ['profile','thread'].includes(view) ? view : 'feed'
  state.id = /^[a-z0-9_]{3,24}$/.test(id || '') ? id : ''
  state.tag = 'All'
  render()
}
function nav(view,id='') {
  const hash = '#'+view+(id?'/'+id:'')
  if (location.hash === hash) render()
  else location.hash = hash
}
function renderChrome() {
  $('#path').textContent = state.view === 'thread' ? 'messages / '+state.id : state.view==='feed'?'home':state.view
  $('#top-account').textContent = state.me ? 'Sign out' : 'Sign in'
  $('#identity').innerHTML = state.me
    ? `<button class="identity" data-nav="profile">${avatar(state.me.name)}<span>${safe(state.me.name)}<small>@${safe(state.me.id)}</small></span></button>`
    : '<button class="identity" data-action="login"><span class="avatar">?</span><span>Guest<small>Sign in</small></span></button>'
  document.querySelectorAll('nav button').forEach(el=>{
    const active = el.dataset.nav === (state.view==='thread'?'profile':state.view)
    el.classList.toggle('active',active)
    if (active) el.setAttribute('aria-current','page')
    else el.removeAttribute('aria-current')
  })
}
function postMarkup(post) {
  const demo = post.id.startsWith('sample-')
  const own = state.me?.id === post.uid
  const preview = post.body.length > 115 ? post.body.slice(0,115)+'…' : post.body
  const clipped = preview !== post.body || post.body.split('\n').length > 3 || post.title.length > 42
  const author = avatar(post.name)+`<span>${safe(post.name)}<small>@${safe(post.uid)} · ${demo?'Sample post':date(post.created)}</small></span>`
  const image = post.mime ? `<img class="picture" src="${safe(apiBase)}image/${safe(post.id)}" alt="Image attached to ${safe(post.title)}" loading="lazy">` :
    post.id === 'sample-orbit' ? '<div class="terminal"><div class="terminal-bar"><span class="dots">● ● ●</span><span>orbit — terminal preview</span></div><canvas role="img" aria-label="A green terminal rendering of a ringed planet"></canvas></div>' : ''
  return `<article class="post"><div class="post-stage ${image?'has-media':'text-post'}">
    <span class="tag ${safe(post.tag)}"># ${safe(post.tag)}</span>${image||'<span class="prompt" aria-hidden="true">&gt;_</span>'}
    <div class="post-copy"><h2>${safe(post.title)}</h2><p>${safe(preview)}</p>
    ${clipped?button('Read more','read',post.id,'text-button'):''}</div></div>
    <footer class="post-header">${demo?'<div class="author">'+author+'</div>':button(author,'profile',post.uid,'author')}
    ${own?button('Delete','delete',post.id,'text-button'):''}</footer></article>`
}
function drawOrbit() {
  const canvas = $('canvas')
  if (!canvas) return
  const W = 860, H = 290
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')
  const glow = c.createRadialGradient(445,147,12,445,147,340)
  glow.addColorStop(0,'#17321e')
  glow.addColorStop(1,'#07100a')
  c.fillStyle = glow
  c.fillRect(0,0,W,H)
  c.fillStyle = '#17351f'
  for (let x=0;x<W;x+=15) for (let y=0;y<H;y+=15) c.fillRect(x,y,1,1)
  for (let i=0;i<125;i++) {
    const x = (i*139.713)%W, y = (i*i*15.517)%H
    c.fillStyle = i%7 ? '#416a4e' : '#91cfa2'
    c.fillRect(x,y,i%7?1:2,i%7?1:2)
  }
  const cx = 463, cy = 147
  function rings(start,end) {
    for (let r=119;r<=194;r+=5) {
      c.beginPath()
      c.strokeStyle = r%3?'#3e7b50':'#7bd390'
      c.ellipse(cx,cy,r,r*.25,-.23,start,end)
      c.stroke()
    }
  }
  rings(Math.PI,Math.PI*2)
  c.save()
  c.beginPath()
  c.arc(cx,cy,77,0,Math.PI*2)
  c.clip()
  const sphere = c.createRadialGradient(cx-35,cy-33,0,cx,cy,80)
  sphere.addColorStop(0,'#a4fcb0')
  sphere.addColorStop(.6,'#3b8e54')
  sphere.addColorStop(1,'#132c1b')
  c.fillStyle = sphere
  c.fillRect(cx-80,cy-80,160,160)
  for (let y=-76;y<=76;y+=4) {
    c.strokeStyle = y%12?'#0a291b55':'#b1fdac55'
    c.beginPath()
    c.moveTo(cx-82,cy+y+13)
    c.quadraticCurveTo(cx-7,cy+y+34,cx+85,cy+y-18)
    c.stroke()
  }
  c.restore()
  rings(0,Math.PI)
  c.font = '700 13px monospace'
  c.fillStyle = '#95d4a5'
  c.fillText('$ orbit render saturn',22,29)
  c.fillStyle = '#6a9b78'
  c.fillText('MODE  BRAILLE',22,H-20)
  c.fillText('SATURN / 06',W-126,H-20)
}
function tabs() {
  return '<div class="tabs" aria-label="Filter by tag">'+filters.map(tag=>button(tag,'filter',tag,state.tag===tag?'active':'')).join('')+'</div>'
}
async function loadFeed(feed,revision,{user='',append=false}={}) {
  const query = new URLSearchParams({tag:state.tag==='All'?'':state.tag,user})
  if (append) {
    query.set('before',feed.dataset.before)
    query.set('cursor',feed.dataset.cursor)
  }
  const posts = await api('feed?'+query)
  if (revision !== state.revision) return
  const showSamples = !posts.length && !append && !state.me && !user
  const visible = showSamples ? samples.filter(p=>state.tag==='All'||p.tag===state.tag) : posts
  visible.forEach(post=>state.posts.set(post.id,post))
  const markup = visible.map(postMarkup).join('')
  if (append) feed.querySelector('.more')?.remove()
  if (append) feed.insertAdjacentHTML('beforeend',markup)
  else feed.innerHTML = markup || empty('No posts here yet.')
  if (posts.length===12) {
    const last = posts.at(-1)
    feed.dataset.before = last.created
    feed.dataset.cursor = last.id
    feed.insertAdjacentHTML('beforeend',button('Load more posts','more','','more'))
  }
  if (feed.matches('.feed')) $('.stepper').hidden = feed.querySelectorAll('.post,.more').length < 2
  drawOrbit()
}
async function refreshFollowBacks(revision=state.revision) {
  const container = $('#follow-backs')
  if (!container || !state.me) return
  const followers = await api('follow-backs')
  if (revision !== state.revision || !container.isConnected) return
  const signature = JSON.stringify(followers)
  if (container.dataset.followers === signature) return
  container.dataset.followers = signature
  container.hidden = !followers.length
  container.innerHTML = followers.length ? '<details open><summary>Follow back <span>'+followers.length+'</span></summary><div class="follow-list">'+followers.map(user=>
    `<div class="row">${button(avatar(user.name)+'<span>'+safe(user.name)+'<small>@'+safe(user.id)+'</small></span>','profile',user.id,'author')}${button('Follow back','follow',user.id,'quiet')}</div>`).join('')+'</div></details>' : ''
}
async function render() {
  const revision = ++state.revision
  renderChrome()
  state.posts = new Map()
  const {view,id,me} = state
  const titles = {profile:'Profile',thread:'Messages'}
  if (!me && view !== 'feed') {
    main.innerHTML = heading('> WORKSPACE',titles[view])+empty('Sign in to use this part of CODEMEDIA.'+ '<br>'+button('Sign in','login','','primary'))
    return
  }
  try {
    if (view==='feed') {
      main.innerHTML = '<div class="home-head"><h1>Home</h1>'+tabs()+'</div><div id="follow-backs" hidden></div><div class="viewer"><section class="feed" tabindex="0" aria-label="Recent posts"><p class="muted">Loading posts…</p></section><div class="stepper" hidden aria-label="Move between posts">'+button('↑','previous','','step')+button('↓','next','','step')+'</div></div>'
      $('.stepper button:first-child').setAttribute('aria-label','Previous post')
      $('.stepper button:last-child').setAttribute('aria-label','Next post')
      const feed = $('.feed')
      feed.addEventListener('scroll',()=> {
        const more = feed.querySelector('.more')
        if (more && !more.disabled && more.getBoundingClientRect().top <= feed.getBoundingClientRect().bottom + 30) more.click()
      },{passive:true})
      await Promise.all([loadFeed(feed,revision),refreshFollowBacks(revision).catch(error=>notice(error.message))])
    } else if (view==='profile') {
      const user = await api('profile?id='+encodeURIComponent(id))
      if (revision !== state.revision) return
      const own = user.id===me.id
      main.innerHTML = heading('> WORKSPACE',own?'Your profile':'Profile')+`<section class="panel profile-card"><div class="row">${avatar(user.name)}<div><h2>${safe(user.name)}</h2><div class="muted">@${safe(user.id)}</div></div></div>
        ${user.bio?'<p class="text">'+safe(user.bio)+'</p>':''}<p class="subtitle">${user.followers} followers · ${user.following_count} following</p><div class="tabs">
        ${own?button('Edit profile','edit','','primary'):(user.blocked?'':button(user.following?'Unfollow':user.followed_by?'Follow back':'+ Follow',user.following?'unfollow':'follow',user.id)+(user.following&&user.followed_by?button('DM','message',user.id,'primary'):''))+button(user.blocked?'Unblock':'Block',user.blocked?'unblock':'block',user.id)}</div></section><section class="stack" id="profile-posts"></section>`
      await loadFeed($('#profile-posts'),revision,{user:user.id})
    } else if (view==='thread') {
      const [person,messages] = await Promise.all([api('profile?id='+encodeURIComponent(id)),api('messages?id='+encodeURIComponent(id))])
      if (revision !== state.revision) return
      main.innerHTML = heading('> MESSAGES',safe(person.name),'@'+safe(person.id))+button('Back to profile','profile',id)+
        `<div id="thread" class="thread stack" aria-label="Conversation">${messages.length===100?button('Load earlier messages','older',messages[0].id):''}${messages.map(bubble).join('') || empty('No messages yet.')}</div>${person.following&&person.followed_by&&!person.blocked?`<form data-form="message">
        <label>Message<textarea name="body" required maxlength="2000"></textarea></label><div class="error" role="alert"></div><button class="primary">Send message</button></form>`:empty('You can send a DM once you both follow each other.')}`
      $('#thread').scrollTop = $('#thread').scrollHeight
    }
  } catch (error) {
    if (revision === state.revision) main.innerHTML = empty(safe(error.message)+ '<br>'+button('Try again','refresh'))
  }
}
function bubble(m) {
  return `<div class="bubble ${m.sender===state.me.id?'mine':''}" data-created="${m.created}" data-mid="${safe(m.id)}"><small class="muted">@${safe(m.sender)} · ${date(m.created)}</small><p class="text">${safe(m.body)}</p></div>`
}
document.addEventListener('click',async event=>{
  const el = event.target.closest('button')
  if (!el) return
  const {nav:destination,action,id} = el.dataset
  if (destination) { nav(destination); return }
  if (!action) return
  event.preventDefault()
  try {
    if (action==='close') dialog.close()
    else if (action==='login' || action==='register') auth(action==='register')
    else if (action==='auth') {
      if (!state.me) auth()
      else {
        await api('logout',{})
        state.me = null
        nav('feed')
      }
    } else if (action==='filter') {
      state.tag = id
      render()
    } else if (action==='refresh') render()
    else if (action==='read') {
      const post = state.posts.get(id)
      if (post) showDialog('POST','<h2>'+safe(post.title)+'</h2><p class="text">'+safe(post.body)+'</p>')
    } else if (action==='previous' || action==='next') movePost(action==='next'?1:-1)
    else if (action==='more') {
      el.disabled = true
      try {await loadFeed(el.parentElement,state.revision,{user:state.view==='profile'?(state.id||state.me.id):'',append:true})}
      finally {el.disabled = false}
    } else if (!state.me) auth()
    else if (action==='compose') compose()
    else if (action==='edit') profileEditor()
    else if (action==='profile') nav('profile',id)
    else if (action==='message') nav('thread',id)
    else if (['follow','unfollow','block','unblock','delete'].includes(action)) {
      if (action==='delete' && !confirm('Delete this post?')) return
      el.disabled = true
      try {
        const endpoint = action==='delete'?'delete-post':action.endsWith('follow')?'follow':'block'
        await api(endpoint,{id,enabled:['follow','block'].includes(action)})
        if (state.view==='feed' && endpoint==='follow') await refreshFollowBacks()
        else render()
      } finally {el.disabled = false}
    } else if (action==='older') {
      const thread = $('#thread')
      const first = thread.querySelector('.bubble')
      const earlier = await api('messages?'+new URLSearchParams({id:state.id,before:first.dataset.created,cursor:first.dataset.mid}))
      if (!thread.isConnected || !el.isConnected) return
      el.remove()
      thread.insertAdjacentHTML('afterbegin',earlier.map(bubble).join(''))
      if (earlier.length===100) thread.insertAdjacentHTML('afterbegin',button('Load earlier messages','older',earlier[0].id))
      first.scrollIntoView({block:'nearest'})
    }
  } catch (error) { notice(error.message) }
})
document.addEventListener('submit',async event=>{
  const form = event.target
  if (!form.dataset.form) return
  event.preventDefault()
  const action = form.dataset.form
  const data = new FormData(form)
  const submit = form.querySelector('button:not([data-action])')
  submit.disabled = true
  const errorBox = form.querySelector('.error')
  if (errorBox) errorBox.textContent = ''
  try {
    if (action==='posts') {
      await api('posts',data)
      dialog.close()
      state.tag = 'All'
      nav('feed')
      notice('Post published.')
    } else if (action==='message') {
      await api('messages',{id:state.id,body:data.get('body')})
      render()
    } else {
      const result = await api(action,Object.fromEntries(data))
      state.me = action==='profile' ? await api('me') : result
      dialog.close()
      if (action==='register') {
        nav('profile')
        profileEditor()
      } else render()
    }
  } catch (error) {
    if (errorBox) errorBox.textContent = error.message
    else notice(error.message)
  } finally {submit.disabled=false}
})
function movePost(direction) {
  const feed = $('.feed')
  const cards = [...(feed?.querySelectorAll('.post,.more') || [])]
  if (!cards.length) return false
  const offset = feed.getBoundingClientRect().top
  const current = cards.reduce((best,card,i)=> Math.abs(card.getBoundingClientRect().top-offset)<Math.abs(cards[best].getBoundingClientRect().top-offset)?i:best,0)
  const next = cards[Math.min(cards.length-1,Math.max(0,current+direction))]
  if (next.matches('.more')) next.click()
  else feed.scrollTo({top:next.getBoundingClientRect().top-feed.getBoundingClientRect().top+feed.scrollTop,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
  return true
}
document.addEventListener('keydown',event=>{
  if (!['ArrowUp','ArrowDown'].includes(event.key) || dialog.open || event.target.closest('input,textarea,select')) return
  if (movePost(event.key==='ArrowDown'?1:-1)) event.preventDefault()
})
window.addEventListener('hashchange',route)
window.addEventListener('focus',()=>refreshFollowBacks().catch(()=>{}))
setInterval(()=>{
  if (!document.hidden) refreshFollowBacks().catch(()=>{})
},20000)
api('me').then(me=>{state.me=me}).catch(error=>notice(error.message)).finally(route)
