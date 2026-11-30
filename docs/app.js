const $ = selector => document.querySelector(selector)
const main = $('#main')
const hostedApi = $('meta[name=codemedia-api]')?.content
const apiBase = hostedApi || '/api/'
const sessionKey = 'codemedia-session:' + apiBase
let sessionToken = hostedApi ? localStorage.getItem(sessionKey) : null
const dialog = $('#dialog')
const filters = ['All','Project','Help','Issue','Showcase']
const state = {me:null,view:'feed',tag:'All',revision:0}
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
async function showConnections(list) {
  const title = list === 'followers' ? 'Followers' : 'Following'
  showDialog(title.toUpperCase(),`<h2>${title}</h2><div id="connections" aria-live="polite">Loading…</div>`)
  const container = $('#connections')
  try {
    const users = await api(list)
    if (!dialog.open || !container.isConnected) return
    container.innerHTML = users.length ? `<ul class="connections">${users.map(user =>
      `<li class="row">${button(avatar(user.name)+`<span>${safe(user.name)}<small>@${safe(user.id)}</small></span>`,'profile',user.id,'author')}
        ${user.can_message ? button('DM','message',user.id,'primary') : ''}</li>`).join('')}</ul>`
      : empty(list === 'followers' ? 'You have no followers yet.' : 'You aren’t following anyone yet.')
  } catch (error) {
    if (dialog.open && container.isConnected) container.textContent = error.message
  }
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
  const own = state.me?.id === post.uid
  const preview = post.body.length > 115 ? post.body.slice(0,115)+'…' : post.body
  const clipped = preview !== post.body || post.body.split('\n').length > 3 || post.title.length > 42
  const author = avatar(post.name)+`<span>${safe(post.name)}<small>@${safe(post.uid)} · ${date(post.created)}</small></span>`
  const image = post.mime ? `<img class="picture" src="${safe(apiBase)}image/${safe(post.id)}" alt="Image attached to ${safe(post.title)}" loading="lazy">` : ''
  return `<article class="post"><div class="post-stage ${image?'has-media':'text-post'}">
    <span class="tag ${safe(post.tag)}"># ${safe(post.tag)}</span>${image||'<span class="prompt" aria-hidden="true">&gt;_</span>'}
    <div class="post-copy"><h2>${safe(post.title)}</h2><p>${safe(preview)}</p>
    ${clipped?button('Read more','read',post.id,'text-button'):''}</div></div>
    <footer class="post-header">${button(author,'profile',post.uid,'author')}
    ${own?button('Delete','delete',post.id,'text-button'):''}</footer></article>`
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
  posts.forEach(post=>state.posts.set(post.id,post))
  const markup = posts.map(postMarkup).join('')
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
        ${user.bio?'<p class="text">'+safe(user.bio)+'</p>':''}
        ${own ? `<div class="tabs" aria-label="Connections">${button(user.followers+' followers','connections','followers')}${button(user.following_count+' following','connections','following')}</div>`
          : `<p class="subtitle">${user.followers} followers · ${user.following_count} following</p>`}<div class="tabs">
        ${own?button('Edit profile','edit','','primary'):(user.blocked?'':button(user.following?'Unfollow':user.followed_by?'Follow back':'+ Follow',user.following?'unfollow':'follow',user.id)+(user.following&&user.followed_by?button('DM','message',user.id,'primary'):''))+button(user.blocked?'Unblock':'Block',user.blocked?'unblock':'block',user.id)}</div></section><section class="stack" id="profile-posts"></section>`
      await loadFeed($('#profile-posts'),revision,{user:user.id})
    } else if (view==='thread') {
      const [person,messages] = await Promise.all([api('profile?id='+encodeURIComponent(id)),api('messages?id='+encodeURIComponent(id))])
      if (revision !== state.revision) return
      main.innerHTML = `<section class="chat" aria-labelledby="chat-name">
        <header class="chat-header">
          ${avatar(person.name)}
          <div class="chat-person"><h1 id="chat-name">${safe(person.name)}</h1><small>@${safe(person.id)}</small></div>
          ${button('View profile','profile',id,'quiet')}
        </header>
        <div id="thread" class="thread" aria-label="Conversation" tabindex="0">
          ${messages.length===100?button('Load earlier messages','older',messages[0].id,'quiet chat-older'):''}
          ${messages.map(bubble).join('') || '<p class="chat-empty">No messages yet.</p>'}
        </div>
        ${person.following&&person.followed_by&&!person.blocked?`<form class="chat-composer" data-form="message">
          <textarea name="body" aria-label="Message" aria-keyshortcuts="Enter" placeholder="Write a message…" rows="2" required maxlength="2000" enterkeyhint="send"></textarea>
          <button class="primary">Send</button>
          <div class="error" role="alert"></div>
        </form>`:'<p class="chat-unavailable">You can send a DM once you both follow each other.</p>'}
      </section>`
      $('#thread').scrollTop = $('#thread').scrollHeight
    }
  } catch (error) {
    if (revision === state.revision) main.innerHTML = empty(safe(error.message)+ '<br>'+button('Try again','refresh'))
  }
}
function bubble(m) {
  const mine = m.sender === state.me.id
  return `<div class="bubble ${mine?'mine':''}" data-created="${m.created}" data-mid="${safe(m.id)}">
    <p class="text">${safe(m.body)}</p>
    <small class="muted">${mine?'You':'@'+safe(m.sender)} · ${date(m.created)}</small>
  </div>`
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
    else if (action==='connections') await showConnections(id)
    else if (action==='profile' || action==='message') {
      if (dialog.open) dialog.close()
      nav(action==='profile'?'profile':'thread',id)
    }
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
      if (earlier.length===100) thread.insertAdjacentHTML('afterbegin',button('Load earlier messages','older',earlier[0].id,'quiet chat-older'))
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
  if (submit.disabled) return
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
      const input = form.elements.body
      const draft = input.value
      const body = draft.trim()
      if (!body) return
      const id = state.id
      const thread = $('#thread')
      await api('messages',{id,body})
      if (!form.isConnected) return
      if (input.value === draft) input.value = ''
      if (document.activeElement === document.body) input.focus()
      try {
        const messages = await api('messages?id='+encodeURIComponent(id))
        if (!thread.isConnected) return
        const seen = new Set([...thread.querySelectorAll('.bubble')].map(message=>message.dataset.mid))
        thread.querySelector('.chat-empty')?.remove()
        thread.insertAdjacentHTML('beforeend',messages.filter(message=>!seen.has(message.id)).map(bubble).join(''))
        thread.scrollTop = thread.scrollHeight
      } catch {
        errorBox.textContent = 'Message sent. Refresh the conversation to see it.'
      }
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
  const composer = event.target.closest('.chat-composer textarea')?.form
  if (composer && event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault()
    if (!event.repeat && event.target.value.trim()) composer.requestSubmit()
    return
  }
  if (!['ArrowUp','ArrowDown'].includes(event.key) || dialog.open || event.target.closest('input,textarea,select')) return
  if (movePost(event.key==='ArrowDown'?1:-1)) event.preventDefault()
})
window.addEventListener('hashchange',route)
window.addEventListener('focus',()=>refreshFollowBacks().catch(()=>{}))
setInterval(()=>{
  if (!document.hidden) refreshFollowBacks().catch(()=>{})
},20000)
api('me').then(me=>{state.me=me}).catch(error=>notice(error.message)).finally(route)
