/* CaseManager PWA v4 - mobile-first app.js */
/* Uses IndexedDB to store clients, cases, hearings, payments, attachments. Calendar popup with dots, attachments via FileReader, notifications while app open, CSV export and print. */

const DB_NAME='case_manager_pwa_v4';
const DB_VERSION=2;
let db;
let scheduled = {};

async function openDB(){
  return new Promise((res,rej)=>{
    const rq = indexedDB.open(DB_NAME, DB_VERSION);
    rq.onupgradeneeded = ev => {
      db = ev.target.result;
      if(!db.objectStoreNames.contains('clients')) db.createObjectStore('clients',{keyPath:'id'});
      if(!db.objectStoreNames.contains('cases')) db.createObjectStore('cases',{keyPath:'id'});
      if(!db.objectStoreNames.contains('hearings')) db.createObjectStore('hearings',{keyPath:'id'});
      if(!db.objectStoreNames.contains('payments')) db.createObjectStore('payments',{keyPath:'id'});
      if(!db.objectStoreNames.contains('attachments')) db.createObjectStore('attachments',{keyPath:'id'});
    };
    rq.onsuccess = ev => { db = ev.target.result; res(db); };
    rq.onerror = ev => rej(ev);
  });
}
function id(){ return 'id_'+Math.random().toString(36).slice(2,9); }
function tx(store, mode='readonly'){ return db.transaction(store, mode).objectStore(store); }
function put(store, obj){ return new Promise((res,rej)=>{ const r=tx(store,'readwrite').put(obj); r.onsuccess=()=>res(obj); r.onerror=(e)=>rej(e); }); }
function getAll(store){ return new Promise((res,rej)=>{ const r=tx(store).getAll(); r.onsuccess=()=>res(r.result||[]); r.onerror=(e)=>rej(e); }); }
function get(store,key){ return new Promise((res,rej)=>{ const r=tx(store).get(key); r.onsuccess=()=>res(r.result); r.onerror=(e)=>rej(e); }); }
function deleteKey(store,key){ return new Promise((res,rej)=>{ const r=tx(store,'readwrite').delete(key); r.onsuccess=()=>res(); r.onerror=(e)=>rej(e); }); }

// seed realistic sample data if empty
async function seedIfEmpty(){
  const clients = await getAll('clients');
  if(clients.length) return;
  const now = Date.now();
  const c1 = {id:id(), name:'Amit Sharma', phone:'9876543210', email:'amit.sharma@lawfirm.com', address:'Flat 12, Green Apartments, Pune', dob:'1978-05-14', notes:'Corporate counsel for clients in Mumbai area'};
  const c2 = {id:id(), name:'Neha Reddy', phone:'9123456780', email:'neha.reddy@example.com', address:'21 Oak Street, Bangalore', dob:'1985-11-22', notes:'Family law client'};
  await put('clients', c1); await put('clients', c2);

  const case1 = {id:id(), title:'Amit vs XYZ Pvt Ltd - Breach of Contract', clientId:c1.id, status:'Active', court:'Commercial Court, Mumbai', caseType:'Contract', stage:'Discovery', created: now-1000*60*60*24*200, estimatedFees:120000, summary:'Claim for unpaid invoices and damages.'};
  const case2 = {id:id(), title:'Neha - Child Custody', clientId:c2.id, status:'Active', court:'Family Court, Bangalore', caseType:'Family', stage:'Mediation', created: now-1000*60*60*24*90, estimatedFees:45000, summary:'Child custody and maintenance dispute.'};
  const case3 = {id:id(), title:'State vs Kumar - Traffic Appeal', clientId:c2.id, status:'Closed', court:'Traffic Tribunal', caseType:'Criminal', stage:'Closed', created: now-1000*60*60*24*400, estimatedFees:8000, summary:'Appeal against fine.'};
  await put('cases', case1); await put('cases', case2); await put('cases', case3);

  const h1 = {id:id(), caseId:case1.id, date: new Date(now + 1000*60*60*24*3).toISOString(), type:'Pre-trial', outcome:'Pending', location:'Courtroom 2A', notes:'Submit discovery documents', reminderMinutes:120};
  const h2 = {id:id(), caseId:case2.id, date: new Date(now + 1000*60*60*24*7).toISOString(), type:'Mediation', outcome:'Pending', location:'Mediation Hall 1', notes:'Prepare family settlement proposal', reminderMinutes:1440};
  const h3 = {id:id(), caseId:case1.id, date: new Date(now + 1000*60*60*24*30).toISOString(), type:'Hearing', outcome:'Pending', location:'Courtroom 3', notes:'Hearing for damages', reminderMinutes:60};
  await put('hearings', h1); await put('hearings', h2); await put('hearings', h3);

  const p1 = {id:id(), caseId:case1.id, amount:50000, date: new Date(now - 1000*60*60*24*10).toISOString(), status:'Paid', method:'Bank Transfer', notes:'Initial retainer', invoice:'INV-2025-001'};
  const p2 = {id:id(), caseId:case2.id, amount:15000, date: new Date(now - 1000*60*60*24*2).toISOString(), status:'Pending', method:'Cash', notes:'Mediation fee', invoice:'INV-2025-002'};
  await put('payments', p1); await put('payments', p2);

  // small sample attachments (text as data URL)
  const a1 = {id:id(), ownerType:'case', ownerId:case1.id, name:'contract-summary.txt', type:'text/plain', data:'data:text/plain;base64,' + btoa('Summary of contract and claims')};
  await put('attachments', a1);
}

// UI helpers & routing
const view = document.getElementById('view');
const modal = document.getElementById('modal');
const modalBody = document.getElementById('modal-body');
document.getElementById('modal-close').onclick = closeModal;
function openModal(html){ modalBody.innerHTML = html; modal.classList.remove('hidden'); }
function closeModal(){ modal.classList.add('hidden'); modalBody.innerHTML=''; }

document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click', ()=> routeTo(b.dataset.route)) );
document.getElementById('calendar-btn').addEventListener('click', toggleCalendarPopup);

function routeTo(name){
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('active', b.dataset.route===name));
  if(name==='dashboard') renderDashboard();
  else renderList(name);
}

async function renderDashboard(){
  view.innerHTML='';
  const tpl = document.createElement('div'); tpl.className='card';
  tpl.innerHTML = `<h2>Overview</h2><div class="stats-row">
    <div class="stat-card" data-filter="cases"><div class="stat-icon">📁</div><div class="stat-num" id="stat-active-cases">0</div><div class="stat-label">Active Cases</div></div>
    <div class="stat-card" data-filter="clients"><div class="stat-icon">👥</div><div class="stat-num" id="stat-clients">0</div><div class="stat-label">Clients</div></div>
    <div class="stat-card" data-filter="hearings"><div class="stat-icon">📅</div><div class="stat-num" id="stat-hearings">0</div><div class="stat-label">Upcoming (7d)</div></div>
    <div class="stat-card" data-filter="payments"><div class="stat-icon">💰</div><div class="stat-num" id="stat-pending-payments">₹0</div><div class="stat-label">Pending Payments</div></div>
  </div>`;
  view.appendChild(tpl);

  const upcomingCard = document.createElement('div'); upcomingCard.className='card'; upcomingCard.innerHTML='<h3>Upcoming Hearings</h3><ul id="upcoming-hearings" class="list"></ul>';
  view.appendChild(upcomingCard);
  const recentCard = document.createElement('div'); recentCard.className='card'; recentCard.innerHTML='<h3>Recent Cases</h3><ul id="recent-cases" class="list"></ul>';
  view.appendChild(recentCard);

  const [cases,clients,hearings,payments] = await Promise.all([getAll('cases'), getAll('clients'), getAll('hearings'), getAll('payments')]);
  document.getElementById('stat-active-cases').textContent = cases.filter(c=>c.status==='Active').length;
  document.getElementById('stat-clients').textContent = clients.length;
  document.getElementById('stat-hearings').textContent = hearings.filter(h=> new Date(h.date) - Date.now() <= 7*24*3600*1000 && new Date(h.date) >= Date.now()).length;
  document.getElementById('stat-pending-payments').textContent = '₹' + payments.filter(p=>p.status==='Pending').reduce((s,p)=>s+p.amount,0).toLocaleString();

  document.querySelectorAll('.stat-card').forEach(el => el.addEventListener('click', ()=>{ const f = el.dataset.filter; if(f) routeTo(f); }));

  const upList = document.getElementById('upcoming-hearings'); upList.innerHTML='';
  hearings.sort((a,b)=>new Date(a.date)-new Date(b.date)).slice(0,6).forEach(h=>{
    const li=document.createElement('li'); li.innerHTML=`<div class="item-left"><div class="avatar">H</div><div><div class="item-title">${h.type}</div><div class="item-sub">${new Date(h.date).toLocaleString()} · ${h.location||''}</div></div></div><div class="meta small">Case: ${shortId(h.caseId)}</div>`;
    li.onclick = ()=> showHearingDetail(h.id); upList.appendChild(li);
  });

  const rc = document.getElementById('recent-cases'); rc.innerHTML='';
  cases.sort((a,b)=>(b.created||0)-(a.created||0)).slice(0,6).forEach(c=>{
    const li=document.createElement('li'); li.innerHTML=`<div class="item-left"><div class="avatar">${initials(c.title)}</div><div><div class="item-title">${c.title}</div><div class="item-sub">${c.court||''} · ${c.stage||''}</div></div></div><div class="meta small">${c.status}</div>`;
    li.onclick = ()=> showCaseDetail(c.id); rc.appendChild(li);
  });
}

async function renderList(kind){
  view.innerHTML='';
  const wrap=document.createElement('div'); wrap.className='card'; wrap.innerHTML=`<div class="list-header"><h2>${uc(kind)}</h2><div class="list-controls"><input id="list-search" placeholder="Search..."/></div></div><ul id="list-items" class="list"></ul>`;
  view.appendChild(wrap);
  const listItems=document.getElementById('list-items');
  const search=document.getElementById('list-search');
  async function refresh(){
    let items=[];
    if(kind==='clients') items=await getAll('clients');
    if(kind==='cases') items=await getAll('cases');
    if(kind==='hearings') items=await getAll('hearings');
    if(kind==='payments') items=await getAll('payments');
    const q=search.value.toLowerCase().trim();
    listItems.innerHTML='';
    items.filter(it=>{ if(!q) return true; return JSON.stringify(it).toLowerCase().includes(q); }).sort((a,b)=>(b.created||0)-(a.created||0)).forEach(it=>{
      const li=document.createElement('li'); li.innerHTML=`<div class="item-left"><div class="avatar">${initials(it.name||it.title||it.type)}</div><div><div class="item-title">${it.title||it.name||it.type}</div><div class="item-sub">${it.court||it.phone||(it.date?new Date(it.date).toLocaleDateString(): '')}</div></div></div><div class="meta small">${it.status || (it.amount?('₹'+it.amount):'')}</div>`;
      li.onclick = ()=> { if(kind==='clients') showClientDetail(it.id); if(kind==='cases') showCaseDetail(it.id); if(kind==='hearings') showHearingDetail(it.id); if(kind==='payments') showPaymentDetail(it.id); };
      listItems.appendChild(li);
    });
  }
  search.oninput = refresh;
  refresh();
}

// calendar popup (dots only)
let calendarPopup=null;
async function toggleCalendarPopup(){
  if(calendarPopup){ calendarPopup.remove(); calendarPopup=null; return; }
  calendarPopup = document.createElement('div'); calendarPopup.className='calendar-popup';
  calendarPopup.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><strong>Calendar</strong><div><button id="cal-close">Close</button></div></div><div class="calendar-grid" id="cal-grid"></div>`;
  document.body.appendChild(calendarPopup);
  document.getElementById('cal-close').onclick = ()=>{ calendarPopup.remove(); calendarPopup=null; };
  const grid = document.getElementById('cal-grid');
  // current month
  const now = new Date(); const year = now.getFullYear(); const month = now.getMonth();
  const first=new Date(year,month,1); const startDay=first.getDay(); const daysInMonth=new Date(year,month+1,0).getDate();
  for(let i=0;i<startDay;i++){ const c=document.createElement('div'); c.className='cal-cell'; grid.appendChild(c); }
  const hearings = await getAll('hearings');
  for(let d=1; d<=daysInMonth; d++){
    const cell=document.createElement('div'); cell.className='cal-cell';
    cell.innerHTML = `<div class="cal-date">${d}</div><div class="cal-events" id="ev-${d}"></div>`;
    const events = hearings.filter(h=>{ const hd=new Date(h.date); return hd.getFullYear()===year && hd.getMonth()===month && hd.getDate()===d; });
    const evDiv = cell.querySelector('.cal-events');
    // show up to 4 dots, if more show "+n" small badge
    events.slice(0,4).forEach(e => { const dot=document.createElement('div'); dot.className='cal-dot'; dot.title = e.type + ' — ' + new Date(e.date).toLocaleTimeString(); dot.onclick = (ev)=>{ ev.stopPropagation(); showHearingDetail(e.id); }; evDiv.appendChild(dot); });
    if(events.length>4){ const more = document.createElement('div'); more.className='small'; more.textContent = '+' + (events.length-4); evDiv.appendChild(more); }
    cell.onclick = ()=> { openAddHearingForDate(new Date(year,month,d)); };
    grid.appendChild(cell);
  }
}

// modal detail views
async function showClientDetail(id){ const client=await get('clients', id); const cases=(await getAll('cases')).filter(c=>c.clientId===id); const attachments=(await getAll('attachments')).filter(a=>a.ownerType==='client' && a.ownerId===id);
  openModal(`<h3>${client.name}</h3><div class="small">Phone: ${client.phone||'-'}</div><div class="small">Email: ${client.email||'-'}</div><div class="small">Address: ${client.address||'-'}</div><p>${client.notes||''}</p><h4>Cases (${cases.length})</h4><ul>${cases.map(c=>`<li><a href="#" onclick="showCaseFromModal('${c.id}')">${c.title}</a> · ${c.status}</li>`).join('')||'<li class="small">No cases</li>'}</ul><h4>Attachments (${attachments.length})</h4><ul>${attachments.map(a=>`<li><a href="#" onclick="openAttachment('${a.id}')">${a.name}</a></li>`).join('')||'<li class="small">No attachments</li>'}</ul><div class="actions-row"><button class="btn btn-primary" onclick="editClient('${client.id}')">Edit</button><button class="btn btn-danger" onclick="deleteClient('${client.id}')">Delete</button></div>`);
}

async function showCaseDetail(id){ const c = await get('cases', id); const hearings = (await getAll('hearings')).filter(h=>h.caseId===id); const payments = (await getAll('payments')).filter(p=>p.caseId===id); const attachments=(await getAll('attachments')).filter(a=>a.ownerType==='case' && a.ownerId===id);
  openModal(`<h3>${c.title}</h3><div class="small">Court: ${c.court||'-'}</div><div class="small">Type: ${c.caseType||'-'} · Stage: ${c.stage||'-'}</div><div class="small">Client: <a href="#" onclick="showClientFromModal('${c.clientId}')">${shortId(c.clientId)}</a></div><p>${c.summary||''}</p><div class="detail-grid"><div><strong>Estimated Fees</strong><div class="small">₹${c.estimatedFees||0}</div></div><div><strong>Status</strong><div class="small">${c.status||'-'}</div></div></div><h4>Hearings (${hearings.length})</h4><ul>${hearings.map(h=>`<li><a href="#" onclick="showHearingFromModal('${h.id}')">${new Date(h.date).toLocaleString()}</a> · ${h.type} · ${h.outcome||'Pending'}</li>`).join('')||'<li class="small">No hearings</li>'}</ul><h4>Payments (${payments.length})</h4><ul>${payments.map(p=>`<li>${p.invoice||''} · ₹${p.amount} · ${p.status}</li>`).join('')||'<li class="small">No payments</li>'}</ul><h4>Attachments (${attachments.length})</h4><ul>${attachments.map(a=>`<li><a href="#" onclick="openAttachment('${a.id}')">${a.name}</a></li>`).join('')||'<li class="small">No attachments</li>'}</ul><div class="actions-row"><button class="btn btn-primary" onclick="editCase('${c.id}')">Edit</button><button class="btn btn-primary" onclick="exportCaseCSV('${c.id}')">Export CSV</button><button class="btn" onclick="printCase('${c.id}')">Print</button><button class="btn btn-danger" onclick="deleteCase('${c.id}')">Delete</button></div>`);
}

async function showHearingDetail(id){ const h = await get('hearings', id); openModal(`<h3>Hearing — ${h.type}</h3><div class="small">${new Date(h.date).toLocaleString()}</div><div class="small">Location: ${h.location||'-'} · Case: ${shortId(h.caseId)}</div><p>${h.notes||''}</p><div class="actions-row"><button class="btn btn-primary" onclick="editHearing('${h.id}')">Edit</button><button class="btn" onclick="markHearingDone('${h.id}')">Mark Done</button><button class="btn btn-danger" onclick="deleteHearing('${h.id}')">Delete</button></div>`); }

async function showPaymentDetail(id){ const p = await get('payments', id); openModal(`<h3>Payment</h3><div class="small">Invoice: ${p.invoice||'-'}</div><div class="small">Amount: ₹${p.amount}</div><div class="small">Status: ${p.status}</div><div class="small">Date: ${new Date(p.date).toLocaleDateString()}</div><p>${p.notes||''}</p><div class="actions-row"><button class="btn btn-primary" onclick="editPayment('${p.id}')">Edit</button><button class="btn btn-danger" onclick="deletePayment('${p.id}')">Delete</button></div>`); }

// modal navigation helpers
window.showCaseFromModal = id => { closeModal(); showCaseDetail(id); };
window.showHearingFromModal = id => { closeModal(); showHearingDetail(id); };
window.showClientFromModal = id => { closeModal(); showClientDetail(id); };

// attachments open
async function openAttachment(id){ const a = await get('attachments', id); if(!a) return alert('Attachment missing'); if(a.type.startsWith('image/')){ openModal(`<h3>${a.name}</h3><img style="max-width:100%" src="${a.data}">`); } else { openModal(`<h3>${a.name}</h3><p>Preview not available. Download:</p><a href="${a.data}" download="${a.name}">Download</a>`); } }

// CRUD forms (with attachments)
document.getElementById('btn-quick-add').onclick = ()=>{ const v=document.getElementById('quick-add-select').value; if(v==='client') showClientForm(); else if(v==='case') showCaseForm(); else if(v==='hearing') showHearingForm(); else if(v==='payment') showPaymentForm(); else alert('Choose an item to add'); };

async function showClientForm(existing){
  const data = existing || {id:id(), name:'', phone:'', email:'', address:'', dob:'', notes:''};
  openModal(`<h3>${existing? 'Edit':'New'} Client</h3><div class="input-row"><input id="f-name" placeholder="Full name" value="${escape(data.name)}"><input id="f-phone" placeholder="Phone" value="${escape(data.phone)}"><input id="f-email" placeholder="Email" value="${escape(data.email)}"><input id="f-address" placeholder="Address" value="${escape(data.address)}"><input id="f-dob" type="date" value="${data.dob||''}"><input id="f-file" type="file" /><textarea id="f-notes" placeholder="Notes">${escape(data.notes)}</textarea></div><div class="actions-row"><button class="btn btn-primary" id="save-client">Save</button><button class="btn" onclick="closeModal()">Cancel</button></div>`);
  document.getElementById('save-client').onclick = async ()=>{
    const obj = {id:data.id, name:document.getElementById('f-name').value.trim(), phone:document.getElementById('f-phone').value.trim(), email:document.getElementById('f-email').value.trim(), address:document.getElementById('f-address').value.trim(), dob:document.getElementById('f-dob').value, notes:document.getElementById('f-notes').value.trim()};
    await put('clients', obj);
    const fi = document.getElementById('f-file'); if(fi.files.length){ const f=fi.files[0]; const reader=new FileReader(); reader.onload=async ()=>{ const att={id:id(), ownerType:'client', ownerId:obj.id, name:f.name, type:f.type, data:reader.result}; await put('attachments', att); alert('Attachment saved'); renderCurrent(); closeModal(); }; reader.readAsDataURL(f); } else { renderCurrent(); closeModal(); }
  };
}

async function showCaseForm(existing){
  const data = existing || {id:id(), title:'', clientId:'', court:'', caseType:'', stage:'', estimatedFees:0, summary:'', status:'Active', created:Date.now()};
  const clients = await getAll('clients');
  openModal(`<h3>${existing?'Edit':'New'} Case</h3><div class="input-row"><input id="f-title" placeholder="Case title" value="${escape(data.title)}"><select id="f-client">${['<option value=\"\">Select Client</option>'].concat(clients.map(c=>`<option value="${c.id}" ${c.id===data.clientId?'selected':''}>${escape(c.name)}</option>`)).join('')}</select><input id="f-court" placeholder="Court" value="${escape(data.court)}"><input id="f-type" placeholder="Case type" value="${escape(data.caseType)}"><input id="f-stage" placeholder="Stage" value="${escape(data.stage)}"><input id="f-fees" type="number" placeholder="Estimated fees" value="${data.estimatedFees||0}"><input id="f-file" type="file"><textarea id="f-summary" placeholder="Summary">${escape(data.summary)}</textarea><select id="f-status"><option ${data.status==='Active'?'selected':''}>Active</option><option ${data.status==='Closed'?'selected':''}>Closed</option></select></div><div class="actions-row"><button class="btn btn-primary" id="save-case">Save</button><button class="btn" onclick="closeModal()">Cancel</button></div>`);
  document.getElementById('save-case').onclick = async ()=>{
    const obj = {id:data.id, title:document.getElementById('f-title').value.trim(), clientId:document.getElementById('f-client').value, court:document.getElementById('f-court').value.trim(), caseType:document.getElementById('f-type').value.trim(), stage:document.getElementById('f-stage').value.trim(), estimatedFees:Number(document.getElementById('f-fees').value||0), summary:document.getElementById('f-summary').value.trim(), status:document.getElementById('f-status').value, created:data.created};
    await put('cases', obj);
    const fi = document.getElementById('f-file'); if(fi.files.length){ const f=fi.files[0]; const reader=new FileReader(); reader.onload=async ()=>{ const att={id:id(), ownerType:'case', ownerId:obj.id, name:f.name, type:f.type, data:reader.result}; await put('attachments', att); alert('Attachment saved'); renderCurrent(); closeModal(); }; reader.readAsDataURL(f); } else { renderCurrent(); closeModal(); }
  };
}

async function showHearingForm(existing){
  const data = existing || {id:id(), caseId:'', date:new Date().toISOString(), type:'Hearing', outcome:'Pending', location:'', notes:'', reminderMinutes:60};
  const cases = await getAll('cases');
  openModal(`<h3>${existing?'Edit':'New'} Hearing</h3><div class="input-row"><select id="f-case">${['<option value=\"\">Select Case</option>'].concat(cases.map(c=>`<option value="${c.id}" ${c.id===data.caseId?'selected':''}>${escape(c.title)}</option>`)).join('')}</select><input id="f-date" type="datetime-local" value="${toInputDate(data.date)}"><input id="f-type" placeholder="Type" value="${escape(data.type)}"><input id="f-location" placeholder="Location" value="${escape(data.location)}"><select id="f-outcome"><option ${data.outcome==='Pending'?'selected':''}>Pending</option><option ${data.outcome==='Completed'?'selected':''}>Completed</option></select><input id="f-reminder" type="number" placeholder="Reminder minutes before (0 to disable)" value="${data.reminderMinutes||0}"><textarea id="f-notes" placeholder="Notes">${escape(data.notes)}</textarea></div><div class="actions-row"><button class="btn btn-primary" id="save-hearing">Save</button><button class="btn" onclick="closeModal()">Cancel</button></div>`);
  document.getElementById('save-hearing').onclick = async ()=>{
    const obj = {id:data.id, caseId:document.getElementById('f-case').value, date:new Date(document.getElementById('f-date').value).toISOString(), type:document.getElementById('f-type').value.trim(), outcome:document.getElementById('f-outcome').value, location:document.getElementById('f-location').value.trim(), notes:document.getElementById('f-notes').value.trim(), reminderMinutes:Number(document.getElementById('f-reminder').value||0)};
    await put('hearings', obj); scheduleReminder(obj); closeModal(); renderCurrent();
  };
}

async function showPaymentForm(existing){
  const data = existing || {id:id(), caseId:'', amount:0, date:new Date().toISOString(), status:'Pending', method:'Cash', notes:'', invoice:''};
  const cases = await getAll('cases');
  openModal(`<h3>${existing?'Edit':'New'} Payment</h3><div class="input-row"><select id="f-case">${['<option value=\"\">Select Case</option>'].concat(cases.map(c=>`<option value="${c.id}" ${c.id===data.caseId?'selected':''}>${escape(c.title)}</option>`)).join('')}</select><input id="f-amount" type="number" placeholder="Amount" value="${data.amount}"><input id="f-date" type="date" value="${new Date(data.date).toISOString().slice(0,10)}"><input id="f-invoice" placeholder="Invoice #" value="${escape(data.invoice)}"><select id="f-status"><option ${data.status==='Pending'?'selected':''}>Pending</option><option ${data.status==='Paid'?'selected':''}>Paid</option></select><input id="f-method" placeholder="Method" value="${escape(data.method)}"><textarea id="f-notes" placeholder="Notes">${escape(data.notes)}</textarea></div><div class="actions-row"><button class="btn btn-primary" id="save-payment">Save</button><button class="btn" onclick="closeModal()">Cancel</button></div>`);
  document.getElementById('save-payment').onclick = async ()=>{
    const obj = {id:data.id, caseId:document.getElementById('f-case').value, amount:Number(document.getElementById('f-amount').value||0), date:new Date(document.getElementById('f-date').value).toISOString(), invoice:document.getElementById('f-invoice').value.trim(), status:document.getElementById('f-status').value, method:document.getElementById('f-method').value.trim(), notes:document.getElementById('f-notes').value.trim()};
    await put('payments', obj); closeModal(); renderCurrent();
  };
}

// schedule reminder (works while app open)
function scheduleReminder(h){
  try{
    if(!h.reminderMinutes || h.reminderMinutes<=0) return;
    const when = new Date(h.date).getTime() - (h.reminderMinutes*60*1000);
    const delay = when - Date.now();
    if(delay<=0) return;
    if(scheduled[h.id]) clearTimeout(scheduled[h.id]);
    scheduled[h.id] = setTimeout(()=>{
      showNotification(`Hearing: ${h.type}`, { body: `Case ${shortId(h.caseId)} at ${new Date(h.date).toLocaleString()}`, tag: h.id});
    }, delay);
  }catch(e){console.error(e);}
}

// notification helper
function showNotification(title, options={}){
  if('Notification' in window && Notification.permission==='granted'){
    if(navigator.serviceWorker && navigator.serviceWorker.controller){
      navigator.serviceWorker.controller.postMessage({ type:'show-notification', title, options });
    } else { new Notification(title, options); }
  } else {
    Notification.requestPermission().then(p=>{ if(p==='granted') showNotification(title, options); });
  }
}

// export CSV for a case
async function exportCaseCSV(caseId){
  const c = await get('cases', caseId); const hearings = (await getAll('hearings')).filter(h=>h.caseId===caseId); const payments = (await getAll('payments')).filter(p=>p.caseId===caseId);
  let csv = 'Type,Date,Detail,Amount,Status,Notes\r\n'; hearings.forEach(h=> csv += `Hearing,${h.date},${h.type},,${h.outcome},${(h.notes||'')}\r\n`); payments.forEach(p=> csv += `Payment,${p.date},${p.invoice||''},${p.amount},${p.status},${(p.notes||'')}\r\n`);
  const blob = new Blob([csv], { type:'text/csv' }); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download = `${(c.title||'case')}-export.csv`; a.click();
}

// print friendly case
async function printCase(caseId){
  const c = await get('cases', caseId); const client = await get('clients', c.clientId); const hearings = (await getAll('hearings')).filter(h=>h.caseId===caseId); const payments = (await getAll('payments')).filter(p=>p.caseId===caseId);
  const w = window.open('', '_blank'); const content = `<html><head><title>${escape(c.title)}</title><style>body{font-family:Arial;padding:20px}h1{font-size:20px}</style></head><body><h1>${escape(c.title)}</h1><p><strong>Client:</strong> ${escape(client.name||'')}</p><p><strong>Court:</strong> ${escape(c.court||'')}</p><p><strong>Summary:</strong> ${escape(c.summary||'')}</p><h3>Hearings</h3><ul>${hearings.map(h=>`<li>${new Date(h.date).toLocaleString()} · ${escape(h.type)} · ${escape(h.location||'')}</li>`).join('')}</ul><h3>Payments</h3><ul>${payments.map(p=>`<li>${p.invoice||''} · ₹${p.amount} · ${p.status}</li>`).join('')}</ul></body></html>`;
  w.document.write(content); w.document.close(); w.focus(); w.print();
}

// import/export backup buttons
document.getElementById('btn-backup').onclick = async ()=>{
  const clients = await getAll('clients'); const cases = await getAll('cases'); const hearings = await getAll('hearings'); const payments = await getAll('payments'); const attachments = await getAll('attachments');
  const payload = { clients, cases, hearings, payments, attachments, exportedAt: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(payload,null,2)], { type:'application/json' }); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='case-manager-backup-v4.json'; a.click();
};
document.getElementById('btn-import').onclick = ()=>{
  const inp=document.createElement('input'); inp.type='file'; inp.accept='application/json'; inp.onchange=async e=>{ const f=e.target.files[0]; if(!f) return; const txt = await f.text(); try{ const data = JSON.parse(txt); if(confirm('This will add data from file into local DB. Continue?')){ for(const c of data.clients||[]) await put('clients', c); for(const c of data.cases||[]) await put('cases', c); for(const h of data.hearings||[]) await put('hearings', h); for(const p of data.payments||[]) await put('payments', p); for(const a of data.attachments||[]) await put('attachments', a); alert('Import complete'); renderCurrent(); } }catch(err){ alert('Invalid file'); } }; inp.click();
};

// small helpers
function toInputDate(iso){ const d=new Date(iso); const pad=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function initials(text){ if(!text) return 'X'; return text.split(' ').map(s=>s[0]).slice(0,2).join('').toUpperCase(); }
function shortId(id){ return id? id.slice(0,6): '-'; }
function uc(s){ return s.charAt(0).toUpperCase()+s.slice(1); }
function escape(s){ if(!s) return ''; return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// helpers to open add hearing prefilled for a date
function openAddHearingForDate(date){
  closeModal(); showHearingForm({id:id(), caseId:'', date:date.toISOString(), type:'Hearing', outcome:'Pending', location:'', notes:'', reminderMinutes:60});
}

// show/edit/delete wrappers
window.editClient = async id => { const c = await get('clients', id); showClientForm(c); };
window.deleteClient = async id => { if(!confirm('Delete client?')) return; await deleteKey('clients', id); renderCurrent(); closeModal(); };
window.editCase = async id => { const c = await get('cases', id); showCaseForm(c); };
window.deleteCase = async id => { if(!confirm('Delete case?')) return; await deleteKey('cases', id); renderCurrent(); closeModal(); };
window.editHearing = async id => { const h = await get('hearings', id); showHearingForm(h); };
window.deleteHearing = async id => { if(!confirm('Delete hearing?')) return; await deleteKey('hearings', id); renderCurrent(); closeModal(); };
window.markHearingDone = async id => { const h = await get('hearings', id); h.outcome='Completed'; await put('hearings', h); renderCurrent(); closeModal(); };

window.editPayment = async id => { const p = await get('payments', id); showPaymentForm(p); };
window.deletePayment = async id => { if(!confirm('Delete payment?')) return; await deleteKey('payments', id); renderCurrent(); closeModal(); };

// schedule existing reminders on load
async function scheduleAll(){
  const hs = await getAll('hearings'); hs.forEach(h=> scheduleReminder(h));
}

// init app
async function renderCurrent(){ const active = document.querySelector('.tabs button.active').dataset.route; routeTo(active); }
(async ()=>{
  await openDB(); await seedIfEmpty(); routeTo('dashboard'); await scheduleAll();
  if('Notification' in window && Notification.permission!=='granted') Notification.requestPermission();
  window.addEventListener('beforeunload', ()=>{ Object.values(scheduled).forEach(t=>clearTimeout(t)); });
  // install prompt UI (deferred)
  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e)=>{ e.preventDefault(); deferredPrompt=e; const btn = document.createElement('button'); btn.textContent='Install App'; btn.className='btn btn-primary'; btn.style.marginLeft='8px'; btn.onclick = ()=>{ deferredPrompt.prompt(); deferredPrompt.userChoice.then(()=>btn.remove()); }; document.querySelector('.topbar').appendChild(btn); });
})();