
'use strict';

const main = document.querySelector('#main');
const modal = document.querySelector('#modal');
const modalBody = document.querySelector('#modalBody');
const toast = document.querySelector('#toast');
const by = (id) => document.getElementById(id);
const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials = name => (name || 'N').trim().split(/\s+/).slice(0,2).map(v=>v[0]).join('').toUpperCase();
const stages = ['New','Contacted','Interested','Meeting','Proposal','Won','Lost'];
const channels = ['whatsapp','email','meeting','thanks','introduction'];
const channelNames = ['WhatsApp message','Email draft','Meeting request','Thank-you message','Business introduction'];
const options = (items,value,labels=items) => items.map((s,i)=>`<option value="${esc(s)}" ${s===value?'selected':''}>${esc(labels[i])}</option>`).join('');
const icons = {
 overview:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 profile:'<rect x="2" y="5" width="20" height="14" rx="3"/><circle cx="8" cy="11" r="2"/><path d="M5 16q3-4 6 0m3-6h5m-5 4h4"/>',
 share:'<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/><path d="M14 14h3v3h4v4h-3m-4-3v3"/>',
 requests:'<path d="M4 7h16l2 12H2zM3 14h5l1 2h6l1-2h5"/>',
 connections:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m0-15a3 3 0 0 1 0 6m3 3q4 1 4 6"/>',
 leads:'<path d="M4 20V4m0 16h16M8 16l4-6 3 3 5-7"/>',
 assistant:'<path d="M11 3q1.5 7 8 8-6.5 1.5-8 8-1-6.5-8-8 7-1 8-8zm8 12q.8 3.2 4 4-3.2.8-4 4-.8-3.2-4-4 3.2-.8 4-4z"/>',
 settings:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2" fill="#16201c"/><circle cx="15" cy="12" r="2" fill="#16201c"/><circle cx="9" cy="18" r="2" fill="#16201c"/>'
};
const titles={overview:'Overview',profile:'Business profile',share:'QR & sharing',requests:'Connection requests',connections:'Connections',leads:'Leads',assistant:'Private assistant',settings:'Settings & privacy'};
const icon=k=>`<svg class="ico" aria-hidden="true" viewBox="0 0 24 24">${icons[k]}</svg>`;
const link=(to,label,cls='secondary')=>`<a class="${cls}" href="#${to}">${esc(label)}</a>`;
const button=(text,action,cls='secondary',val='')=>`<button type="button" class="${cls}" data-action="${action}" data-value="${esc(val)}">${esc(text)}</button>`;
const page=(title,sub='',action='')=>`<div class="pagehead"><div><h1>${esc(title)}</h1>${sub?`<p>${esc(sub)}</p>`:''}</div>${action}</div>`;
const field=(name,label,value='',type='text',extra='')=>`<label class="field">${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const area=(name,label,value='',max=2000)=>`<label class="field">${esc(label)}<textarea name="${esc(name)}" maxlength="${max}">${esc(value)}</textarea></label>`;
const select=(name,label,vals,value,labels=vals)=>`<label class="field">${esc(label)}<select name="${name}">${options(vals,value,labels)}</select></label>`;
const check=(name,label,checked=false)=>`<label class="check"><input type="checkbox" name="${name}" ${checked?'checked':''}>${esc(label)}</label>`;
const fmt=(value)=>{if(!value)return '—';const d=new Date(value.length===10?value+'T12:00:00':value);return Number.isNaN(d.getTime())?'—':d.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});};
const avatar=(name,photo='')=>photo && safeLink(photo)?`<img class="avatar" src="${esc(safeLink(photo))}" alt="">`:`<span class="avatar" aria-hidden="true">${esc(initials(name))}</span>`;
function safeLink(input){if(!input)return '';try{let url=new URL(input,location.origin);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}}
function approvedProfileURL(url){try{const u=new URL(url,location.origin);return /^\/u\/[a-z0-9_-]+\/?$/i.test(u.pathname)&&[location.origin, state.profile?.public_url?new URL(state.profile.public_url,location.origin).origin:''].includes(u.origin)&&!u.username&&!u.password?u.href:'';}catch{return '';}}
const state={profile:{},owner:{},contacts:[],requests:[],analytics:{},conversations:[],messages:[],conversation:'',draft:'',filter:'All',stage:'All stages',sort:'Newest',query:'',requestFilter:'Pending',contactForDraft:'',tab:'overview',seq:0};
let noticeTimer,stopCamera,stopNfc;
function tell(message){toast.textContent=message;toast.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>toast.hidden=true,4400);}
async function api(path,method='GET',data){
 const opts={method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
 if(method!=='GET' && state.owner.id)opts.headers['X-Nisarga-Owner']=state.owner.id;
 if(data instanceof FormData)opts.body=data;
 else if(data!==undefined){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(data);}
 let r;try{r=await fetch(path,opts);}catch{throw Error('Connection unavailable. Reconnect and try again.');}
 if(r.status===401 && path!=='/api/auth/delete'){
   if(!state.owner.id){location.assign('/login');throw Error('Sign in to open your workspace.');}
   const expired=Error('Your session expired. Sign in to the same account in another tab, then retry here.');
   expired.signIn=true;
   throw expired;
 }
 return readApiResponse(r);
}
function showDialog(title,html){by('modalTitle').textContent=title;modalBody.innerHTML=html;modal.querySelector('.dialogError')?.remove();if(!modal.open)modal.showModal();}
function formError(error,target){let box=target.querySelector('.actionError');if(!box){box=document.createElement('p');box.className='actionError error';box.setAttribute('role','alert');target.append(box);}box.textContent=error.message||'Please try again.';if(error.signIn){const login=document.createElement('a');login.href='/login';login.target='_blank';login.rel='noopener';login.textContent='Sign in';box.append(' ',login);}box.scrollIntoView({block:'nearest'});}
function toggleMenu(open){document.body.classList.toggle('menuopen',open);by('scrim').hidden=!open;by('menuToggle').setAttribute('aria-expanded',String(open));if(open)by('menu').querySelector('[aria-current=page]')?.focus();}
by('menuToggle').onclick=()=>toggleMenu(!document.body.classList.contains('menuopen'));
by('scrim').onclick=()=>toggleMenu(false);
by('closeDialog').onclick=()=>modal.close();
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleMenu(false);});
function side(){by('sideName').textContent=state.profile.full_name||state.owner.email;by('userMark').textContent=initials(state.profile.full_name||state.owner.email);}
function cardHeading(title,action=''){return `<div class="cardhead"><h2>${esc(title)}</h2>${action}</div>`;}
function pending(){return state.requests.filter(r=>['pending','new','requested'].includes(String(r.status||'pending').toLowerCase()));}
function identity(){
 const p=state.profile, title=p.company || 'Your business identity';
 return `<div class="card identity"><div class="row between"><h3>Digital profile</h3><span class="status">${p.published?'Published':'Draft'}</span></div><div class="identityName">${avatar(title,p.logo_url||p.photo_url)}<div><h2>${esc(title)}</h2><p class="muted">${esc([p.full_name,p.designation].filter(Boolean).join(' · ')||'Add your name and business details')}</p></div></div><div class="actions">${link('profile','Edit profile','quiet')}${p.published&&safeLink(p.public_url)?`<a class="secondary" href="${esc(safeLink(p.public_url))}" target="_blank" rel="noopener">View public profile</a>`:''}</div></div>`;
}
function overview(){
 const a=state.analytics,p=state.profile,req=pending(),metrics=[['Profile views',a.profile_views],['QR visits',a.qr_scans],['Requests received',a.connection_requests],['Accepted connections',a.accepted_connections],['Leads created',a.leads_created],['Acceptance rate',Number(a.conversion_rate||0).toLocaleString('en-IN',{maximumFractionDigits:1})+'%']];
 const due=state.contacts.filter(c=>!c.archived&&c.next_follow_up).sort((a,b)=>a.next_follow_up.localeCompare(b.next_follow_up));
 return page('Network overview',p.full_name?`Welcome back, ${p.full_name.split(' ')[0]}.`:'Publish your business profile to start meeting people.')+
 `<div class="split">${identity()}<section class="card">${cardHeading('Request inbox',link('requests','View requests','quiet'))}${req.length?req.slice(0,2).map(r=>`<div class="entry">${avatar(r.name)}<div><h3>${esc(r.name)}</h3><small>${esc(r.company||'Connection request')} · ${esc(fmt(r.created_at))}</small></div></div>`).join(''):'<p class="empty"><strong>No pending requests.</strong><br>Visitor requests will arrive here when someone shares their details.</p>'}</section></div><div class="metricGrid">${metrics.map(([l,n])=>`<div class="metric"><small>${esc(l)}</small><strong>${esc(n??0)}</strong></div>`).join('')}</div><section class="card">${cardHeading('Upcoming follow-ups',link('connections','Open CRM','quiet'))}${due.length?due.slice(0,5).map(c=>`<div class="entry"><div><h3>${esc(c.name)}</h3><small>${esc(fmt(c.next_follow_up))} · ${esc(c.company||'Contact')}</small></div>${button('Open','contact','secondary end',c.id)}</div>`).join(''):'<p class="empty">Add a follow-up date to a connection to see it here.</p>'}</section>`;
}
function knowledgeRow(k={}){return `<div class="knowledge">${field('q','Question',k.question||'','text','maxlength="240"')}${area('a','Approved answer',k.answer||'',1500)}<div>${button('Remove question','remove-qa','quiet')}</div></div>`;}
function profileEditor(){
 const p=state.profile;
 return page('Business profile','Choose what visitors see when they scan your code.')+`<form id="profileForm" class="stack"><section class="card">${cardHeading('Identity',`<span class="status">${p.published?'Published':'Draft'}</span>`)}<div class="formgrid">${field('full_name','Full name',p.full_name)}${field('designation','Designation',p.designation)}${field('company','Company name',p.company)}${field('category','Business category',p.category)}<label class="field">Public username<input name="slug" value="${esc(p.slug)}" minlength="3" maxlength="40" autocapitalize="none" spellcheck="false" ${p.slug_locked?'readonly':''}><small>Use 3–40 lowercase letters, numbers or internal hyphens. First publication reserves the username.</small></label>${field('location','Location',p.location)}<div class="full">${area('description','Business description',p.description)}</div><div class="full">${area('services','Products and services',p.services)}</div></div></section><section class="card">${cardHeading('Photos')}<div class="twocol">${['photo','logo'].map(k=>`<div class="stack">${p[k+'_url']?`<img class="previewPic" src="${esc(safeLink(p[k+'_url']))}" alt="Current ${k}">`:''}<div class="uploadrow"><label class="field">${k==='photo'?'Profile photograph':'Company logo'}<input type="file" id="file-${k}" accept="image/jpeg,image/png,image/webp"></label>${button('Upload','upload','secondary',k)}</div></div>`).join('')}</div></section><section class="card">${cardHeading('Contact & social links')}<div class="formgrid">${field('email','Business email',p.email,'email')}${field('phone','Business phone',p.phone,'tel')}${check('show_email','Display email on public profile',p.show_email)}${check('show_phone','Display phone on public profile',p.show_phone)}${field('website','Website',p.website,'url')}${field('linkedin','LinkedIn URL',p.linkedin,'url')}${field('instagram','Instagram URL',p.instagram,'url')}${field('other_social','Other social URL',p.other_social,'url')}<div class="full">${field('contact_preferences','Contact preferences',p.contact_preferences)}</div></div></section><section class="card">${cardHeading('Business knowledge')}<p class="hint">Visitors can ask your representative about the information you approve here.</p><div id="knowledgeList">${(p.knowledge||[]).map(knowledgeRow).join('')}</div><div class="actions">${button('Add question','add-qa','quiet')}</div></section><div class="actions tight">${p.published?'<button class="primary" name="intent" value="publish">Save changes</button><button class="secondary" name="intent" value="unpublish">Unpublish profile</button>':'<button class="primary" name="intent" value="publish">Publish profile</button><button class="secondary" name="intent" value="draft">Save draft</button>'}</div></form>`;
}
function share(){
 const p=state.profile;
 if(!p.published)return page('QR & sharing')+`<section class="card">${cardHeading('Publish your profile first')}<p class="muted">Your QR code will open your public profile on any phone.</p><div class="actions">${link('profile','Edit profile','primary')}</div></section>`;
 return page('QR & sharing','Open your code at the event or download it for print.')+`<div class="split"><section class="card"><div class="cardhead"><h2>${esc(p.company||p.full_name)}</h2><span class="status">Published</span></div><div class="qrwrap"><img src="/api/profile/qr.png" width="250" height="250" alt="QR code for ${esc(p.company||p.full_name)}"></div><div class="actions"><a class="primary" href="/api/profile/qr.png?download=1" download>Download PNG</a><a class="secondary" href="/api/profile/qr.svg?download=1" download>Download SVG</a>${navigator.share?button('Share QR','share-qr','secondary'):''}</div></section><div class="stack"><section class="card">${cardHeading('Public link')}<label class="field">Profile URL<input readonly value="${esc(p.public_url)}"></label><div class="actions">${button('Copy link','copy-link','primary')}<a class="secondary" target="_blank" rel="noopener" href="${esc(safeLink(p.public_url))}">Open profile</a></div></section><section class="card">${cardHeading('Scan a QR code')}<p class="muted">${canScan()?'Use this device’s camera to open a Nisarga profile.':'Open the camera app on your phone and point it at a Nisarga QR code.'}</p>${canScan()?`<div class="actions">${button('Start camera','scan')}</div>`:''}<div id="cameraArea"></div></section><section class="card">${cardHeading('NFC smart card')}<p class="muted">${canNfc()?'This browser exposes Web NFC. Hold an unlocked, compatible phone close to an NFC tag when prompted.':'Web NFC is unavailable here. Compatible phones can open a URL tag with their built-in reader.'}</p>${canNfc()?`<div class="actions">${button('Program tag','write-nfc')}${button('Read tag','read-nfc')}</div>`:''}<div id="nfcArea"></div><details class="hardware"><summary>Program a physical tag</summary><ol><li>Copy the public profile link above.</li><li>Use an NFC writer on a compatible phone. Add a URL record with the link.</li><li>Choose Write and hold a writable tag to the phone until writing completes.</li><li>Tap the tag with a second phone and verify the public profile opens.</li></ol></details></section></div></div>`;
}


function infoFacts(item,names){const fields=names.filter(([key])=>item[key]);return fields.length?`<dl class="facts">${fields.map(([key,label])=>`<dt>${esc(label)}</dt><dd>${esc(item[key])}</dd>`).join('')}</dl>`:'';}
function requestList(){
 const filters=['Pending','Accepted','Rejected','Blocked','All'],selected=state.requestFilter,waiting=new Set(pending().map(x=>x.id));
 const req=state.requests.filter(r=>selected==='All'||(selected==='Pending'?waiting.has(r.id):String(r.status).toLowerCase()===selected.toLowerCase()));
 return page('Connection requests','Review what each visitor agreed to share.')+`<section class="card"><div class="filters">${filters.map(f=>`<button type="button" aria-pressed="${f===selected}" data-action="request-filter" data-value="${f}">${f}</button>`).join('')}</div>${req.length?req.map(r=>`<article class="requestcard"><div class="row between"><div><h3>${esc(r.name)}</h3><small>${esc(r.company||r.designation||'Visitor')} · ${esc(fmt(r.created_at))}</small></div><span class="chip">${esc(r.status)}</span></div>${infoFacts(r,[['designation','Role'],['email','Email'],['phone','Phone'],['website','Website'],['message','Message'],['source','Source']])}<details><summary>Sharing consent</summary><p class="hint">Consented ${esc(fmt(r.consent_at))}. Shared fields: ${esc((r.share||[]).join(', '))}.</p></details>${waiting.has(r.id)?`<div class="actions">${button('Accept','accept','primary',r.id)}${button('Reject','reject','quiet',r.id)}${button('Block','block','quiet',r.id)}</div>`:''}</article>`).join(''):'<p class="empty">No requests in this view.</p>'}</section>`;
}
function filteredContacts(){
 let rows=state.contacts.filter(c=>{
  if(state.tab==='leads')return !c.archived&&!!c.stage&&(state.stage==='All stages'||c.stage===state.stage);
  switch(state.filter){case 'Archived':return c.archived;case 'Important':return !c.archived&&c.important;case 'Follow-ups':return !c.archived&&!!c.next_follow_up;case 'Accepted':return !c.archived&&c.source!=='manual';default:return !c.archived;}
 });
 const query=state.query.trim().toLowerCase();
 if(query)rows=rows.filter(c=>[c.name,c.company,c.designation,c.email,c.phone,c.notes,...(c.tags||[])].join(' ').toLowerCase().includes(query));
 return rows.sort((a,b)=>state.sort==='Name A–Z'?a.name.localeCompare(b.name):state.sort==='Follow-up date'?String(a.next_follow_up||'9999').localeCompare(String(b.next_follow_up||'9999')):String(b.created_at).localeCompare(String(a.created_at)));
}
function contactRows(){
 const rows=filteredContacts();
 return rows.length?rows.map(c=>`<article class="entry"><span class="avatar small" aria-hidden="true">${esc(initials(c.name))}</span><div><h3>${esc(c.name)}</h3><small>${esc([c.company,c.designation].filter(Boolean).join(' · ')||c.email||'Contact')}</small>${c.next_follow_up?`<small>Follow up ${esc(fmt(c.next_follow_up))}</small>`:''}<div class="pills">${[c.important?'Important':'',c.stage,c.archived?'Archived':'',...(c.tags||[]) .slice(0,3)].filter(Boolean).map(t=>`<span class="chip">${esc(t)}</span>`).join('')}</div></div>${button('Open','contact','secondary end',c.id)}</article>`).join(''):`<p class="empty">${state.contacts.length?'No contacts match this view.':'Your saved contacts will appear here. Accept a request or add someone you met.'}</p>`;
}
function contactsPage(leads=false){
 const filters=['All','Accepted','Important','Follow-ups','Archived'];
 return page(leads?'Lead pipeline':'Connections',leads?'Track opportunities from first conversation to a decision.':'Manage the people in your private network.',button(leads?'New lead':'Add contact',leads?'new-lead':'new-contact','primary'))+
 `<section class="card"><div class="tools"><label class="field search">Search<input id="searchContacts" type="search" value="${esc(state.query)}" placeholder="Name, company or tag"></label><label class="field">Sort by<select id="sortContacts">${options(['Newest','Name A–Z','Follow-up date'],state.sort)}</select></label>${leads?`<label class="field">Lead stage<select id="leadFilter">${options(['All stages',...stages],state.stage)}</select></label>`:''}</div>${leads?'':`<div class="filters">${filters.map(f=>`<button data-action="filter" data-value="${f}" aria-pressed="${f===state.filter}">${f}</button>`).join('')}</div>`}<div id="contactRows">${contactRows()}</div></section>`;
}
function contactForm(c={},isLead=false){
 const id=!!c.id;
 return `<form id="contactForm" data-id="${esc(c.id||'')}"><div class="formgrid">${field('name','Name',c.name,'text','required maxlength="100"')}${field('company','Company',c.company)}${field('designation','Designation',c.designation)}${field('email','Email',c.email,'email')}${field('phone','Phone',c.phone,'tel')}${field('website','Website',c.website,'url')}<div class="full">${area('notes','Notes',c.notes||'')}</div><div class="full">${field('tags','Tags (comma-separated)',(c.tags||[]).join(', '))}</div>${select('stage','Lead stage',['',...stages],c.stage||(isLead?'New':''),['Not a lead',...stages])}${select('priority','Priority',['Low','Normal','High'],c.priority||'Normal')}${field('next_follow_up','Next follow-up',c.next_follow_up||'','date')}${check('important','Important contact',c.important)}</div><div class="actions"><button class="primary" type="submit">Save contact</button>${id&&!c.stage?button('Create lead','create-lead','secondary',c.id):''}</div></form>${id?`<div class="divide"><small>Added ${esc(fmt(c.created_at))} · Source ${esc(c.source||'manual')}</small><div class="actions">${button('Draft follow-up','draft-contact','secondary',c.id)}${button(c.archived?'Restore':'Archive',c.archived?'restore':'archive','quiet',c.id)}${button('Delete contact','delete-contact','danger',c.id)}</div></div><details class="hardware"><summary>Interaction history</summary>${c.history?.length?c.history.map(e=>`<p>${esc(e.description||e.detail||e.event||e.action||e.kind||'Contact updated')} <small>${esc(fmt(e.created_at))}</small></p>`).join(''):'<p>No history recorded.</p>'}</details>`:''}`;
}
function convoHTML(){
 return state.messages.map(m=>`<div class="bubble ${m.role==='user'?'user':'assistant'}"><strong>${m.role==='user'?'You':'Nisarga'}</strong><p>${esc(m.content)}</p></div>`).join('');
}
function assistant(){
 const available=state.contacts.filter(c=>!c.archived);
 return page('Private assistant','Ask about your network or prepare a personal follow-up.')+`<div class="split"><section class="card">${cardHeading('Conversation',button('New chat','new-chat','quiet'))}<div id="chatLog" class="chatlog" aria-live="polite">${convoHTML()}</div>${!state.messages.length?`<div class="pills">${['Summarize today’s new connections','Find my recent leads','Which contacts need a follow-up?'].map(q=>button(q,'suggest','quiet suggestion',q)).join('')}</div>`:''}<form id="chatForm" class="divide">${area('message','Your message','',2000)}<div class="actions"><button class="primary">Ask assistant</button></div></form></section><div class="stack"><section class="card">${cardHeading('Follow-up drafts')}<form id="draftForm" class="stack"><label class="field">Connection<select name="contact_id" required><option value="">Select a contact</option>${options(available.map(c=>c.id),state.contactForDraft,available.map(c=>[c.name,c.company].filter(Boolean).join(' · ')))}</select></label>${select('draft_type','Draft format',channels,'whatsapp',channelNames)}<button class="primary" ${available.length?'':'disabled'}>Generate draft</button></form>${!available.length?'<p class="hint">Save a connection to prepare a draft.</p>':''}${state.draft?`<div class="divide">${area('generatedDraft','Draft to review',state.draft,30000)}<div class="actions">${button('Copy draft','copy-draft')}</div></div>`:''}</section><section class="card">${cardHeading('Conversation history')}${historyHTML()}</section></div></div>`;
}
function historyHTML(){return state.conversations.length?state.conversations.map(c=>`<button class="historybutton" data-action="conversation" data-value="${esc(c.id)}">${esc(c.title||'Conversation')}<small>${esc(fmt(c.created_at))}</small></button>`).join(''):'<p class="empty">Your conversations will appear here.</p>';}
function settings(){
 const p=state.profile;
 return page('Settings & privacy','Manage your public visibility and account.')+`<div class="stack"><section class="card">${cardHeading('Profile visibility',`<span class="status">${p.published?'Published':'Draft'}</span>`)}<dl class="facts"><dt>Email</dt><dd>${p.show_email&&p.email?'Visible on published profile':'Private'}</dd><dt>Phone</dt><dd>${p.show_phone&&p.phone?'Visible on published profile':'Private'}</dd></dl><p class="hint">Only your selected business details and approved answers appear on your public profile. Your contacts and private conversations stay in your owner workspace.</p><div class="actions">${link('profile','Edit visibility')}</div></section><section class="card">${cardHeading('Account')}<p class="word">${esc(state.owner.email)}</p><div class="actions"><a class="secondary" href="/recover">Reset password</a>${button('Log out','logout','quiet')}</div></section><section class="card">${cardHeading('Delete account')}<p class="muted">Permanently remove your profile, private network and conversations.</p><div class="actions">${button('Delete my account','delete-account','danger')}</div></section></div>`;
}
const draws={overview,profile:profileEditor,share,requests:requestList,connections:contactsPage,leads:()=>contactsPage(true),assistant,settings};
function render(){main.innerHTML=draws[state.tab]();main.removeAttribute('aria-busy');side();}
function stopHardware(){if(stopCamera)stopCamera();if(stopNfc)stopNfc();}
async function loadTab(){
 const route=location.hash.slice(1);state.tab=Object.hasOwn(draws,route)?route:'overview';const seq=++state.seq;
 if(modal.open)modal.close();stopHardware();toggleMenu(false);
 by('menu').innerHTML=Object.entries(titles).map(([k,v])=>`<a href="#${k}" ${state.tab===k?'aria-current="page"':''}>${icon(k)}${v}</a>`).join('');
 by('crumb').textContent=titles[state.tab];document.title=titles[state.tab]+' · Nisarga';main.setAttribute('aria-busy','true');main.innerHTML='<p class="load">Loading workspace…</p>';
 try{
  const calls={profile:api('/api/profile')};
  if(['overview','requests'].includes(state.tab))calls.requests=api('/api/requests').then(v=>v.requests);
  if(['connections','leads','overview','assistant'].includes(state.tab))calls.contacts=api('/api/contacts').then(v=>v.contacts);
  if(state.tab==='overview')calls.analytics=api('/api/analytics');
  if(state.tab==='assistant')calls.conversations=api('/api/assistant/history').then(v=>v.conversations);
  const results=await Promise.all(Object.entries(calls).map(async([key,promise])=>[key,await promise]));if(seq!==state.seq)return;
  Object.assign(state,Object.fromEntries(results));render();window.scrollTo(0,0);
 }catch(err){if(seq!==state.seq)return;main.removeAttribute('aria-busy');main.innerHTML=page(titles[state.tab])+`<section class="card"><p class="error">${esc(err.message)}</p><div class="actions">${button('Try again','reload')}</div></section>`;}
}
async function copyText(value){
 if(navigator.clipboard&&window.isSecureContext){try{await navigator.clipboard.writeText(value);tell('Copied to clipboard.');return;}catch{}}
 showDialog('Copy text',`<label class="field">Select and copy this text<textarea id="manualCopy" readonly>${esc(value)}</textarea></label>`);by('manualCopy').select();
}
async function saveProfile(form,intent){
 const entries=new FormData(form),data={};
 for(const k of ['full_name','designation','company','category','slug','location','description','services','email','phone','website','linkedin','instagram','other_social','contact_preferences'])data[k]=String(entries.get(k)||'').trim();
 data.show_email=entries.has('show_email');data.show_phone=entries.has('show_phone');data.published=intent==='publish';
 data.knowledge=[...form.querySelectorAll('.knowledge')].map(row=>({question:row.querySelector('[name=q]').value.trim(),answer:row.querySelector('[name=a]').value.trim()})).filter(k=>k.question||k.answer);
 if(data.knowledge.some(k=>!k.question||!k.answer))throw Error('Enter both a question and its approved answer.');
 if(intent==='unpublish'&&!window.confirm('Unpublish this profile? Visitors will lose access until you publish it again.'))return;
 state.profile=await api('/api/profile','PUT',data);render();tell(intent==='publish'?'Published profile saved.':intent==='unpublish'?'Profile unpublished.':'Draft saved.');
}
async function saveContact(form){
 const f=new FormData(form),id=form.dataset.id,input=Object.fromEntries(f.entries());
 input.tags=String(input.tags||'').split(',').map(t=>t.trim()).filter(Boolean);input.important=f.has('important');input.stage=input.stage||null;input.next_follow_up=input.next_follow_up||null;
 await api('/api/contacts'+(id?'/'+encodeURIComponent(id):''),id?'PATCH':'POST',input);modal.close();await loadTab();tell('Contact saved.');
}
async function postChat(message,details={}){
 const tabSeq=state.seq;
 const response=await api('/api/assistant/chat','POST',{message,...(state.conversation?{conversation_id:state.conversation}:{}),...details});
 if(state.seq!==tabSeq)return;
 state.conversation=response.conversation_id;state.messages.push({role:'user',content:message},{role:'assistant',content:response.reply});state.draft=response.draft||(details.draft_type?response.reply:state.draft);if(details.contact_id)state.contactForDraft=details.contact_id;
 render();const log=by('chatLog');const status=document.createElement('small');status.textContent=response.mode==='ai'?'AI-generated response':'Generated from your workspace records';log.append(status);log.scrollTop=log.scrollHeight;
 try{const history=await api('/api/assistant/history');if(tabSeq===state.seq){state.conversations=history.conversations;const list=main.querySelector('.stack > .card:last-child');if(list)list.innerHTML=cardHeading('Conversation history')+historyHTML();}}catch{tell('Response saved. Reopen the assistant to refresh history.');}
}


function canScan(){return !!(window.isSecureContext && window.BarcodeDetector && navigator.mediaDevices?.getUserMedia);}
function canNfc(){return !!(window.isSecureContext && window.NDEFReader);}
async function startCamera(){
 if(!canScan())throw Error('Use the phone camera app to scan this QR.');
 const seq=state.seq;
 const formats=await BarcodeDetector.getSupportedFormats();
 if(!formats.includes('qr_code'))throw Error('QR detection is unavailable. Use the phone camera app.');
 if(stopCamera)stopCamera();
 const area=by('cameraArea'),stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
 if(seq!==state.seq){stream.getTracks().forEach(track=>track.stop());return;}
 area.innerHTML=`<video playsinline muted autoplay aria-label="Live camera"></video>${button('Stop camera','stop-camera')}`;
 const video=area.querySelector('video'),detector=new BarcodeDetector({formats:['qr_code']});
 let active=true,timer;
 stopCamera=()=>{
   active=false;clearTimeout(timer);stream.getTracks().forEach(track=>track.stop());
   video.srcObject=null;area.replaceChildren();stopCamera=null;
 };
 try{
   video.srcObject=stream;await video.play();
   const scan=async()=>{
     if(!active)return;
     try{
       const codes=await detector.detect(video);
       if(!active)return;
       const found=codes.map(c=>approvedProfileURL(c.rawValue)).find(Boolean);
       if(found){stopCamera();location.assign(found);return;}
     }catch(error){if(active){stopCamera();formError(error,area);}return;}
     if(active)timer=setTimeout(scan,280);
   };
   await scan();
 }catch(error){if(stopCamera)stopCamera();throw error;}
}
async function nfc(mode){
 if(!canNfc())throw Error('Use a compatible NFC writer or share the QR code.');
 if(stopNfc)stopNfc();
 const reader=new NDEFReader(),controller=new AbortController(),area=by('nfcArea');
 stopNfc=()=>{controller.abort();reader.onreading=null;reader.onreadingerror=null;area.replaceChildren();stopNfc=null;};
 area.innerHTML=`<p class="notice">Hold the tag against the phone.</p>${button('Cancel NFC','stop-nfc')}`;
 try{
   if(mode==='write'){
     const target=new URL(state.profile.public_url);target.searchParams.set('via','nfc');
     await reader.write({records:[{recordType:'url',data:target.href}]},{signal:controller.signal,overwrite:false});
     if(!controller.signal.aborted){stopNfc();tell('URL written. Tap the tag with another phone to verify.');}
   }else{
     reader.onreading=e=>{
       const found=e.message.records.filter(r=>r.recordType==='url').map(r=>approvedProfileURL(new TextDecoder().decode(r.data))).find(Boolean);
       if(!found){tell('This tag does not contain a Nisarga profile link.');return;}
       stopNfc();location.assign(found);
     };
     reader.onreadingerror=()=>tell('The phone could not read that tag. Try again or use the QR code.');
     await reader.scan({signal:controller.signal});
   }
 }catch(error){if(!controller.signal.aborted){stopNfc();throw Error(error.message||'NFC operation failed. Check permissions and use a blank writable tag.');}}
}
async function shareQr(){
 const r=await fetch('/api/profile/qr.png',{credentials:'same-origin',cache:'no-store'});
 if(!r.ok)throw Error('QR download failed. Please try again.');
 const file=new File([await r.blob()],`nisarga-${state.profile.slug}.png`,{type:'image/png'});
 const payload={title:state.profile.company,url:state.profile.public_url};
 if(navigator.canShare?.({files:[file]}))payload.files=[file];
 try{await navigator.share(payload);}catch(error){if(error.name!=='AbortError')throw error;}
}
async function changeRequest(action,id){
 if(action==='block'&&!window.confirm('Block future requests using this visitor’s shared contact details?'))return;
 await api(`/api/requests/${encodeURIComponent(id)}/decision`,'POST',{decision:action});
 await loadTab();
 tell({accept:'Connection accepted and saved to your CRM.',reject:'Connection request rejected.',block:'Visitor blocked.'}[action]);
}
async function upload(kind,trigger){
 const input=by('file-'+kind),file=input.files[0];
 if(!file)throw Error('Choose an image first.');
 if(file.size>2*1024*1024)throw Error('Choose an image under 2 MiB.');
 const data=new FormData();data.set('file',file);
 state.profile=await api('/api/profile/assets/'+kind,'POST',data);
 const holder=trigger.closest('.uploadrow').parentElement;
 const preview=holder.querySelector('img')||document.createElement('img');
 preview.className='previewPic';preview.src=safeLink(state.profile[kind+'_url']);preview.alt='Current '+kind;
 holder.prepend(preview);input.value='';tell('Image saved.');
}
async function perform(action,value,trigger){
 switch(action){
  case 'reload':return loadTab();
  case 'add-qa':{
    const list=by('knowledgeList');if(list.children.length>=30)throw Error('Use up to 30 approved questions.');
    list.insertAdjacentHTML('beforeend',knowledgeRow());list.lastElementChild.querySelector('input').focus();return;
  }
  case 'remove-qa':trigger.closest('.knowledge').remove();return;
  case 'upload':return upload(value,trigger);
  case 'copy-link':return copyText(state.profile.public_url);
  case 'share-qr':return shareQr();
  case 'scan':return startCamera();
  case 'stop-camera':return stopCamera?.();
  case 'write-nfc':return nfc('write');
  case 'read-nfc':return nfc('read');
  case 'stop-nfc':return stopNfc?.();
  case 'accept':case 'reject':case 'block':return changeRequest(action,value);
  case 'request-filter':state.requestFilter=value;return render();
  case 'filter':state.filter=value;return render();
  case 'new-lead':case 'new-contact':return showDialog(action==='new-lead'?'New lead':'Add contact',contactForm({},action==='new-lead'));
  case 'contact':{
    const c=await api('/api/contacts/'+encodeURIComponent(value));
    return showDialog(c.name,contactForm(c));
  }
  case 'create-lead':{
    const form=by('contactForm');form.elements.stage.value=form.elements.stage.value||'New';
    if(form.reportValidity())await saveContact(form);return;
  }
  case 'archive':case 'restore':{
    await api('/api/contacts/'+encodeURIComponent(value),'PATCH',{archived:action==='archive'});
    await loadTab();tell(action==='archive'?'Contact archived.':'Contact restored.');return;
  }
  case 'delete-contact':{
    if(!window.confirm('Permanently delete this contact, notes and follow-ups?'))return;
    await api('/api/contacts/'+encodeURIComponent(value),'DELETE');await loadTab();tell('Contact deleted.');return;
  }
  case 'draft-contact':{
    state.contactForDraft=value;state.draft='';state.conversation='';state.messages=[];modal.close();location.hash='assistant';return;
  }
  case 'suggest':return postChat(value);
  case 'new-chat':state.conversation='';state.messages=[];state.draft='';return render();
  case 'conversation':{
    const data=await api('/api/assistant/history/'+encodeURIComponent(value));
    state.messages=data.messages;state.conversation=value;state.draft='';render();return;
  }
  case 'copy-draft':return copyText(main.querySelector('[name=generatedDraft]').value);
  case 'logout':await api('/api/auth/logout','POST',{});location.replace('/login');return;
  case 'delete-account':
    showDialog('Delete your account',`<form id="deleteForm" class="stack"><p>Your profile, connections, leads, notes and conversations will be permanently deleted.</p>${field('password','Current password','','password','autocomplete="current-password" required')}<label class="check"><input name="confirmed" type="checkbox" required>I confirm permanent deletion of my account and its data.</label><button class="danger">Permanently delete account</button></form>`);return;
 }
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-action]');
 if(!el||el.disabled)return;
 const target=el.closest('form,section,.requestcard')||(modal.open?modalBody:main);
 target.querySelector('.actionError')?.remove();
 el.disabled=true;
 try{await perform(el.dataset.action,el.dataset.value,el);}
 catch(error){if(target.isConnected)formError(error,target);}
 finally{if(el.isConnected)el.disabled=false;}
});
document.addEventListener('submit',async e=>{
 const form=e.target;if(!(form instanceof HTMLFormElement))return;
 e.preventDefault();if(form.dataset.busy==='true')return;
 form.dataset.busy='true';const btn=e.submitter;const original=btn?.textContent;
 if(btn){btn.disabled=true;btn.textContent='Saving…';}
 form.querySelector('.actionError')?.remove();
 try{
   const fields=new FormData(form);
   switch(form.id){
     case 'profileForm':await saveProfile(form,btn?.value||'draft');break;
     case 'contactForm':await saveContact(form);break;
     case 'chatForm':{
       const message=String(fields.get('message')||'').trim();if(!message)throw Error('Enter a question first.');
       await postChat(message);break;
     }
     case 'draftForm':await postChat('Draft a '+channelNames[channels.indexOf(fields.get('draft_type'))].toLowerCase()+' for this connection.',{contact_id:fields.get('contact_id'),draft_type:fields.get('draft_type')});break;
     case 'deleteForm':
       if(!fields.has('confirmed'))throw Error('Confirm permanent deletion first.');
       await api('/api/auth/delete','POST',{password:fields.get('password')});location.replace('/');break;
   }
 }catch(error){if(form.isConnected)formError(error,form);}
 finally{delete form.dataset.busy;if(btn?.isConnected){btn.disabled=false;btn.textContent=original;}}
});
document.addEventListener('input',event=>{
 if(event.target.id==='searchContacts'){state.query=event.target.value;by('contactRows').innerHTML=contactRows();}
});
document.addEventListener('change',event=>{
 if(event.target.id==='sortContacts')state.sort=event.target.value;
 else if(event.target.id==='leadFilter')state.stage=event.target.value;
 else return;
 by('contactRows').innerHTML=contactRows();
});
window.addEventListener('pagehide',stopHardware);
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
async function init(){
 try{state.owner=await api('/api/auth/me');window.addEventListener('hashchange',loadTab);await loadTab();}
 catch(error){main.innerHTML=`<p class="error">${esc(error.message)}</p><p><a href="/dashboard">Retry</a></p>`;}
}
init();

