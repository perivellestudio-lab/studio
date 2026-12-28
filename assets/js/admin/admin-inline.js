
const $=s=>document.querySelector(s);let orders=[],settings={},toastTimer;const collapsedOrders=new Set(),knownOrderIds=new Set();let lastToast={msg:"",at:0};function showToast(message,type){const now=Date.now();if(message===lastToast.msg&&now-lastToast.at<800)return;lastToast={msg:message,at:now};const stack=$("#toastStack");if(!stack)return;const el=document.createElement("div");el.className="toast-item"+(type==="error"?" is-error":"");el.setAttribute("role","status");const icon=document.createElement("span");icon.className="toast-icon";icon.textContent=type==="error"?"!":"✓";const text=document.createElement("span");text.textContent=message;el.append(icon,text);stack.appendChild(el);requestAnimationFrame(()=>el.classList.add("show"));setTimeout(()=>{el.classList.remove("show");setTimeout(()=>el.remove(),250)},type==="error"?5200:3400)}
function notifyFromGlobal(){const el=$("#globalMessage");if(!el)return;new MutationObserver(()=>{const msg=el.textContent.trim();if(!msg)return;const ok=/saved|copied|uploaded|discarded|updated|deleted/i.test(msg);const busy=/uploading|signing/i.test(msg);showToast(msg,ok||busy?undefined:"error")}).observe(el,{childList:true,characterData:true,subtree:true})}const statuses=["Awaiting Review","Quotation Sent","Awaiting Payment","In Production","Revision","Completed","On Hold","Cancelled","Waiting for client response","Demo ready — Awaiting feedback","Preparing final delivery"];const paymentStatuses=["Unpaid","Partially paid","Paid","Refunded"];
const ACTIVE_STATUSES=["In Production","Revision","Quotation Sent","Awaiting Payment","Waiting for client response","Demo ready — Awaiting feedback","Preparing final delivery","On Hold"];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path,options={}){const r=await fetch(path,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw new Error(d.message||"Request failed.");return d}
function setupPanelMinimize(){document.querySelectorAll('section.panel[id$="Panel"]').forEach(panel=>{if(panel.dataset.minimizeReady)return;panel.dataset.minimizeReady="true";const first=panel.firstElementChild;if(!first)return;const head=document.createElement("div");head.className="panel-collapse-head";const body=document.createElement("div");body.className="panel-content";head.appendChild(first);const toggle=document.createElement("button");toggle.type="button";toggle.className="panel-collapse-toggle";toggle.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5"/></svg>';toggle.setAttribute("aria-expanded","true");toggle.setAttribute("aria-label","Minimize section");toggle.classList.add("is-open");head.appendChild(toggle);while(panel.firstChild)body.appendChild(panel.firstChild);panel.append(head,body);toggle.addEventListener("click",()=>{const collapsed=body.classList.toggle("is-collapsed");panel.classList.toggle("is-minimized",collapsed);toggle.classList.toggle("is-open",!collapsed);toggle.setAttribute("aria-expanded",String(!collapsed));toggle.setAttribute("aria-label",collapsed?"Expand section":"Minimize section");});});}
function showAuth(on){const co=$("#cmdOpen");if(co)co.hidden=on;$("#loginView").classList.toggle("hidden",!on);$("#dashboard").classList.toggle("hidden",on);$("#logoutTop").hidden=on;document.body.classList.toggle("is-authed",!on);if(on)document.body.classList.remove("nav-open")}
async function init(){setupPanelMinimize();try{const a=await api("/api/admin-auth");if(a.authenticated){showAuth(false);await load()}else showAuth(true)}catch{showAuth(true)}}
$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();$("#loginButton").disabled=true;$("#loginMessage").textContent="Signing in…";try{await api("/api/admin-auth",{method:"POST",body:JSON.stringify({password:$("#password").value})});$("#password").value="";showAuth(false);await load()}catch(err){$("#loginMessage").textContent=err.message}finally{$("#loginButton").disabled=false}});
async function signOut(){try{await api("/api/admin-auth?action=logout",{method:"POST",body:JSON.stringify({action:"logout"})})}finally{showAuth(true)}}$("#logoutTop").addEventListener("click",signOut);
function setLoading(on){const dash=$("#dashboard");if(!dash)return;dash.setAttribute("aria-busy",String(on));let sk=$("#pvSkeleton");if(on&&!sk){sk=document.createElement("div");sk.id="pvSkeleton";sk.className="pv-skeleton";sk.setAttribute("role","status");sk.innerHTML="<p>Loading admin data\u2026</p><div class=\"pv-skel-row\"></div><div class=\"pv-skel-row\"></div><div class=\"pv-skel-row short\"></div>";const c=dash.querySelector(".content");if(c)c.prepend(sk)}if(!on&&sk)sk.remove()}
async function load(){setLoading(true);ovLoadError="";ovLoading=true;renderOverview();try{const d=await api("/api/admin-data");if(!Array.isArray(d.orders))throw new Error("Dashboard data was incomplete. Press Refresh to try again.");orders=d.orders;orders.forEach(o=>{if(!knownOrderIds.has(o.request_id)){collapsedOrders.add(o.request_id);knownOrderIds.add(o.request_id)}});settings=d.settings||{};ovLoadedAt=new Date();orderDrafts.clear();suppressDraftCapture=true;renderStats();renderOrders();renderFreebies();renderLinks();renderCommissionStatus();renderIdentity();renderAudioTracks();renderPoolPanel(false);renderMedia();showPage(pageFromHash());document.dispatchEvent(new Event("admin-dashboard-loaded"))}catch(err){ovLoadError=err.message;renderOverview();const m=$("#globalMessage");if(m)m.textContent="Could not load commissions: "+err.message+(ovLoadedAt?" Showing the last loaded data — press Refresh to retry.":" Press Refresh to retry.");if(!orders.length){const rc=$("#ordersResultCount");if(rc)rc.textContent="Commissions failed to load — press Refresh."}}finally{ovLoading=false;renderOverview();setLoading(false)}}
/* Gate 4 Stage 3 — Overview (Concept D) over the existing loaded data.
   One render layer: this replaces the old Today inbox + stat cards +
   analytics panel, and pvSimplify no longer regroups anything here.
   Statistics use the single D-2 definitions; "today" is the
   Asia/Jakarta calendar day (D-11) in every browser timezone. */
let ovLoadedAt=null,ovLoadError="",ovLoading=false;
const OV_MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function parseDateOnly(v){
 if(typeof v!=="string")return null;
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());if(!m)return null;
 const y=+m[1],mo=+m[2],d=+m[3];
 if(mo<1||mo>12)return null;
 const leap=(y%4===0&&y%100!==0)||y%400===0;
 const dim=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][mo-1];
 if(d<1||d>dim)return null;
 /* days-from-civil (Howard Hinnant): serial day number, no Date, no TZ. */
 const yy=mo<=2?y-1:y,era=Math.floor(yy/400),yoe=yy-era*400;
 const mp=(mo+9)%12,doy=Math.floor((153*mp+2)/5)+d-1;
 const doe=yoe*365+Math.floor(yoe/4)-Math.floor(yoe/100)+doy;
 return{y,m:mo,d,serial:era*146097+doe-719468};
}
function jakartaToday(){
 /* Asia/Jakarta is UTC+7 with no DST; shifting the instant and reading
    UTC parts gives the Jakarta calendar day in any browser timezone. */
 const t=new Date(Date.now()+7*3600000);
 const y=t.getUTCFullYear(),m=t.getUTCMonth()+1,d=t.getUTCDate();
 return{y,m,d,serial:parseDateOnly(y+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0")).serial,
  iso:y+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0")};
}
function deadlineOf(o){return parseDateOnly(o&&o.brief?o.brief.deadline:null)}
function isOverdue(o){
 if(!o||o.is_archived||o.status==="Completed"||o.status==="Cancelled")return false;
 const p=deadlineOf(o);return !!p&&p.serial<jakartaToday().serial;
}
function isActiveOrder(o){return !!o&&!o.is_archived&&o.status!=="Completed"&&o.status!=="Cancelled"}
function needsActionOrder(o){return !!o&&!o.is_archived&&(o.status==="Awaiting Review"||isOverdue(o))}
function inProductionOrder(o){return !!o&&!o.is_archived&&["In Production","Revision","Preparing final delivery"].includes(o.status)}
const OV_PREDICATES={active:isActiveOrder,needs:needsActionOrder,production:inProductionOrder,overdue:isOverdue};
const OV_LABELS={active:"Active commissions",needs:"Needs action",production:"In production",overdue:"Overdue"};
function overviewStats(){
 return{active:orders.filter(isActiveOrder).length,
  needs:orders.filter(needsActionOrder).length,
  production:orders.filter(inProductionOrder).length,
  overdue:orders.filter(isOverdue).length};
}
function fmtDate(value){
 if(value==null||String(value).trim()==="")return "—";
 const p=parseDateOnly(String(value));
 if(p)return p.d+" "+OV_MONTHS[p.m-1]+" "+String(p.y).padStart(4,"0");
 /* A date-only-shaped but invalid value (2026-02-30) is not a date and
    must not roll over into another month; a timestamp keeps local time. */
 if(!/[T ]\d{2}:\d{2}/.test(String(value)))return "—";
 const d=new Date(value);
 return isNaN(d)?"—":d.toLocaleDateString("en",{year:"numeric",month:"short",day:"numeric"});
}
function fmtTimestampJakarta(value){
 const d=value instanceof Date?value:new Date(value);
 if(isNaN(d))return "—";
 try{return new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Jakarta",day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}).format(d)+" WIB"}
 catch(e){return d.toLocaleString()}
}
function relDeadline(o){
 const p=deadlineOf(o);if(!p)return "No deadline";
 const n=p.serial-jakartaToday().serial;
 return n<0?(-n)+"d overdue":n===0?"Due today":n===1?"Due tomorrow":"in "+n+"d";
}
const OV_NEXT={"Awaiting Review":"Review & quote","Quotation Sent":"Follow up","Awaiting Payment":"Check payment","Waiting for client response":"Nudge client","In Production":"Send preview","Demo ready — Awaiting feedback":"Check feedback","Revision":"Send revision","Preparing final delivery":"Deliver finals","On Hold":"Resume check"};
let ovHealthItems={},ovHealthOpen=new Set(),ovHealthInit=false,ovPassedOpen=false;
function ovHealthGroups(){
 const cms=cmsSnapshot(),cmsReady=!!window.__pvCmsData;
 const works=Array.isArray(cms.works)?cms.works:[];
 const item=(title,go)=>({title,go});
 const groups=[
  {key:"works-audio",label:"Works missing audio",cms:true,items:works.map((w,i)=>({w,i})).filter(({w})=>w.visibility==="published"&&!pvSafeHttps(w.audio_url)).map(({w,i})=>item((w.title||w.work_id||"Untitled work")+(String(w.audio_url||"").trim()?" — audio link is not HTTPS":""),()=>gotoCms("works",w.title||w.work_id,i)))},
  {key:"works-cover",label:"Works missing cover",cms:true,items:works.map((w,i)=>({w,i})).filter(({w})=>w.visibility==="published"&&!String(w.cover_image_url||"").trim()).map(({w,i})=>item(w.title||w.work_id||"Untitled work",()=>gotoCms("works",w.title||w.work_id,i)))},
  {key:"draft-works",label:"Draft works",cms:true,items:works.map((w,i)=>({w,i})).filter(({w})=>w.visibility==="draft").map(({w,i})=>item(w.title||w.work_id||"Untitled work",()=>gotoCms("works",w.title||w.work_id,i)))},
  {key:"freebies-cover",label:"Freebies missing cover",cms:false,items:(Array.isArray(settings.freebies)?settings.freebies:[]).filter(f=>f.published===true&&!String(f.cover_url||"").trim()).map(f=>item(f.title||"Freebie",()=>gotoFreebie(f.title||"")))},
  {key:"draft-legal",label:"Draft legal / form versions",cms:true,items:[
    ...(Array.isArray(cms.tos_versions)?cms.tos_versions:[]).map((v,i)=>({v,i})).filter(({v})=>v.status==="draft").map(({v,i})=>item("Terms of Service v"+(v.version_number??"")+" not published",()=>gotoCms("tos_versions","",i))),
    ...(Array.isArray(cms.commission_form_versions)?cms.commission_form_versions:[]).map((v,i)=>({v,i})).filter(({v})=>v.status==="draft").map(({v,i})=>item("Commission form version not published",()=>gotoCms("commission_form_versions","",i)))]},
  {key:"empty-links",label:"Empty contact links",cms:false,items:[["discord","discordLink","Discord link is empty"],["vgen","vgenLink","VGen link is empty"],["email","emailLink","Contact email is empty"]].filter(([k])=>!String((settings.studio_links||{})[k]||"").trim()).map(([,field,label])=>item(label,()=>gotoLinks(field)))}
 ];
 return{groups,cmsReady};
}
function ovStatline(label,value){return '<div class="ov3-statline"><span>'+esc(label)+'</span><span class="ov3-v">'+value+'</span></div>'}
function renderOverview(){
 const panel=$("#homePanel");if(!panel)return;
 const st=overviewStats(),loaded=!!ovLoadedAt;
 const setText=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v};
 setText("statActive",loaded?st.active:"—");
 setText("statNeeds",loaded?st.needs:"—");
 setText("statProduction",loaded?st.production:"—");
 setText("statOverdue",loaded?st.overdue:"—");
 /* Sidebar badges use the same Needs action definition as the inbox. */
 ["todayBadge","ordersBadge"].forEach(id=>{const b=document.getElementById(id);
  if(b){b.textContent=st.needs;b.hidden=!loaded||!st.needs}});
 const upd=$("#ovUpdated");
 if(upd)upd.textContent=ovLoading?(loaded?"Refreshing… · Last updated "+fmtTimestampJakarta(ovLoadedAt):"Loading admin data…")
  :ovLoadError?(loaded?"Last updated "+fmtTimestampJakarta(ovLoadedAt)+" · refresh failed":"Could not load admin data")
  :loaded?"Last updated "+fmtTimestampJakarta(ovLoadedAt):"Loading admin data…";
 panel.setAttribute("aria-busy",String(ovLoading));
 const state=$("#ovState");
 if(state){state.hidden=!ovLoadError;
  if(ovLoadError)$("#ovStateText").textContent=(loaded?"Refresh failed — showing the last loaded data. ":"Could not load commissions. ")+ovLoadError}
 const cap=$("#overviewCapNote");
 if(cap){cap.textContent=!loaded?"":orders.length>=200
   ?"Coverage: showing the 200 newest requests — older requests are not counted in these figures."
   :"Coverage: figures cover the "+orders.length+" loaded request"+(orders.length===1?"":"s")+" (the API returns the 200 newest at most).";
  cap.classList.toggle("is-capped",loaded&&orders.length>=200)}
 setText("ovQuickNeeds",loaded?st.needs+" waiting on you":"Needs action first");
 /* Priority inbox: Needs action, earliest valid deadline first. */
 const inbox=orders.filter(needsActionOrder).sort((a,b)=>{
  const pa=deadlineOf(a),pb=deadlineOf(b);
  return (pa?pa.serial:Infinity)-(pb?pb.serial:Infinity)||String(a.request_id).localeCompare(String(b.request_id))});
 setText("ovInboxCount",loaded?st.needs+" need"+(st.needs===1?"s":"")+" your action":"");
 const inboxList=$("#ovInboxList");
 if(inboxList){
  if(!loaded)inboxList.innerHTML='<div class="ov3-empty">'+(ovLoadError?"Commissions could not be loaded.":"Loading commissions…")+'</div>';
  else if(!inbox.length)inboxList.innerHTML='<div class="ov3-empty"><b>Nothing needs action</b>New requests and overdue work will appear here first.</div>';
  else{
   const shown=inbox.slice(0,5);
   inboxList.innerHTML=shown.map(o=>{
    const name=o.brief?.name||o.request_id||"Client";
    const meta=[o.brief?.type||"Commission",o.status,o.request_id].filter(Boolean).join(" · ");
    const p=deadlineOf(o),over=isOverdue(o);
    return '<button type="button" class="ov3-inbox-row" data-ov-order="'+esc(o.request_id)+'" aria-label="Open '+esc(name)+", "+esc(meta)+", "+esc(p?fmtDate(o.brief.deadline)+" "+relDeadline(o):"no deadline")+'">'
     +'<span class="ov3-dot '+(over?"is-danger":o.status==="Awaiting Review"?"is-pink":"")+'" aria-hidden="true"></span>'
     +'<span class="ov3-inbox-main"><span class="ov3-inbox-name">'+esc(name)+'</span><span class="ov3-inbox-meta">'+esc(meta)+'</span></span>'
     +'<span class="ov3-deadline'+(over?" is-over":"")+'">'+(p?esc(fmtDate(o.brief.deadline))+"<small>"+esc(relDeadline(o))+"</small>":"No deadline")+'</span>'
     +'<span class="ov3-next">'+esc(OV_NEXT[o.status]||"Open")+' →</span></button>'}).join("")
    +(inbox.length>shown.length?'<button type="button" class="ov3-more" data-ov-viewall="needs">+ '+(inbox.length-shown.length)+' more need action — view all</button>':"");
  }
 }
 /* Availability: the one saved source, settings.commission_status.
    The topbar chip is set from the same value here, never from the
    unsaved Availability form preview. */
 const cs=settings.commission_status||{};
 const availStatus=cs.status||"Open";
 const avail=$("#ovAvailability");
 if(avail)avail.innerHTML=!loaded?'<div class="ov3-empty">'+(ovLoadError?"Availability could not be loaded.":"Loading availability…")+'</div>'
  :ovStatline("Status",'<span class="ov3-avail-status"><span class="ov3-dot '+(availStatus==="Open"?"is-ok":availStatus==="Closed"?"is-danger":"is-warn")+'" aria-hidden="true"></span>'+esc(availStatus)+'</span>')
   +ovStatline("Batch",esc(cs.batch||"—"))
   +ovStatline("Slots",esc(cs.slots==null||String(cs.slots).trim()===""?"—":String(cs.slots)))
   +'<p class="ov3-note">As shown on the public site. Edit opens Availability; unsaved form changes do not change this until saved.</p>';
 const chipText=$("#availChipText"),chip=$("#availChip");
 if(loaded&&chipText&&chipText.textContent!==availStatus)chipText.textContent=availStatus;
 if(loaded&&chip&&chip.dataset.avail!==availStatus)chip.dataset.avail=availStatus;
 setText("ovQuickAvail",loaded?availStatus+(cs.slots?" · "+cs.slots+" slots":""):"Public commission status");
 /* Content health, grouped with total counts per group. */
 const{groups,cmsReady}=ovHealthGroups();
 ovHealthItems={};groups.forEach(g=>{ovHealthItems[g.key]=g.items});
 const healthTotal=groups.reduce((n,g)=>n+g.items.length,0);
 if(!ovHealthInit&&cmsReady){const first=groups.find(g=>g.items.length);if(first)ovHealthOpen.add(first.key);ovHealthInit=true}
 setText("ovHealthCount",!loaded?"":!cmsReady?"Loading CMS records…":healthTotal?healthTotal+" item"+(healthTotal===1?"":"s")+" to check":"All clear");
 const healthList=$("#ovHealthList");
 if(healthList){
  if(!loaded)healthList.innerHTML='<div class="ov3-empty">'+(ovLoadError?"Content checks could not run.":"Loading content checks…")+'</div>';
  else{
   const failing=groups.filter(g=>g.items.length);
   const passed=groups.filter(g=>!g.items.length&&(!g.cms||cmsReady));
   let html="";
   if(cmsReady&&!healthTotal)html+='<div class="ov3-allok"><span class="ov3-dot is-ok" aria-hidden="true"></span><span><b>All content checks passed</b><small>Every check ran on the loaded data and found nothing to fix.</small></span></div>';
   if(!cmsReady)html+='<div class="ov3-empty">CMS records are still loading — Works and Legal checks appear once they arrive. Freebies and contact-link checks below already ran.</div>';
   html+=failing.map(g=>{
    const open=ovHealthOpen.has(g.key);
    return '<div class="ov3-health-grp'+(open?" is-open":"")+'"><button type="button" class="ov3-health-head" data-ov-health-toggle="'+g.key+'" aria-expanded="'+open+'"><span class="ov3-health-label">'+esc(g.label)+'</span><span class="ov3-tag is-warn">'+g.items.length+'</span><span class="ov3-chev" aria-hidden="true">▾</span></button>'
     +'<div class="ov3-health-items">'+g.items.slice(0,8).map((it,idx)=>'<button type="button" class="ov3-health-item" data-ov-health="'+g.key+":"+idx+'"><span>'+esc(it.title)+'</span><span class="ov3-health-fix">Fix →</span></button>').join("")
     +(g.items.length>8?'<div class="ov3-health-more">+ '+(g.items.length-8)+' more in this group</div>':"")+'</div></div>'}).join("");
   if(passed.length)html+='<div class="ov3-health-grp'+(ovPassedOpen?" is-open":"")+'"><button type="button" class="ov3-health-head" data-ov-health-toggle="__passed" aria-expanded="'+ovPassedOpen+'"><span class="ov3-health-label">Completed checks</span><span class="ov3-tag is-ok">'+passed.length+' passed</span><span class="ov3-chev" aria-hidden="true">▾</span></button>'
    +'<div class="ov3-health-items">'+passed.map(g=>'<div class="ov3-health-item"><span>'+esc(g.label)+'</span><span class="ov3-tag is-ok">Passed</span></div>').join("")+'</div></div>';
   healthList.innerHTML=html;
  }
 }
 /* At a glance: existing studio figures, each defined where it stands. */
 const glance=$("#ovGlance");
 if(glance){
  if(!loaded)glance.innerHTML='<div class="ov3-empty">'+(ovLoadError?"Studio figures could not be loaded.":"Loading studio figures…")+'</div>';
  else{
   const cms=cmsSnapshot();
   const completed=orders.filter(o=>!o.is_archived&&o.status==="Completed").length;
   const archived=orders.filter(o=>o.is_archived).length;
   const cancelled=orders.filter(o=>o.status==="Cancelled").length;
   const rate=orders.length?Math.round(orders.filter(o=>o.status==="Completed").length/orders.length*100):0;
   const quotes=quoteTotals(orders);
   const unpaidCount=orders.filter(o=>["Unpaid","Partially paid"].includes(payStatus(o))).length;
   const works=Array.isArray(cms.works)?cms.works:[],services=Array.isArray(cms.services)?cms.services:[];
   const pubWorks=works.filter(w=>w.visibility==="published").length;
   const liveWorks=works.filter(w=>w.visibility!=="archived").length;
   const pubServices=services.filter(s=>s.visibility==="published"||s.status==="published"||s.is_published===true).length;
   const pool=cmsReady&&window.pvComputePool?window.pvComputePool(works,cms.categories||[],Array.isArray(settings.freebies)?settings.freebies:[]).pool.length:null;
   /* created_at is a timestamp: bucket by its Asia/Jakarta month. */
   const jt=jakartaToday();
   const months=Array.from({length:6},(_,i)=>{
    const idx=jt.y*12+(jt.m-1)-5+i,y=Math.floor(idx/12),m=idx%12+1;
    return{label:OV_MONTHS[m-1]+" "+y,count:orders.filter(o=>{
     const d=new Date(o.created_at);if(isNaN(d))return false;
     const s=new Date(d.getTime()+7*3600000);
     return s.getUTCFullYear()===y&&s.getUTCMonth()+1===m}).length}});
   const maxM=Math.max(1,...months.map(m=>m.count));
   const serviceMap={};orders.forEach(o=>{const n=o.brief?.type||"Unspecified";serviceMap[n]=(serviceMap[n]||0)+1});
   const topServices=Object.entries(serviceMap).sort((a,b)=>b[1]-a[1]).slice(0,6);
   glance.innerHTML=
    ovStatline("Loaded requests",orders.length)
    +ovStatline("Completed (not archived)",completed)
    +ovStatline("Archived requests",archived)
    +ovStatline("Cancelled (loaded set)",cancelled)
    +ovStatline("Completion rate",rate+"%")
    +ovStatline("Paid quotes (loaded)",esc(fmtMoney(quotes.paidQuotes)))
    +ovStatline("Unpaid quotes — outstanding estimate (loaded, excl. Cancelled & archived)",esc(fmtMoney(quotes.unpaidQuotes)))
    +ovStatline("Unpaid + partially paid",unpaidCount)
    +ovStatline("Published works",cmsReady?pubWorks+" of "+liveWorks:"—")
    +ovStatline("Published services",cmsReady?pubServices+" of "+services.filter(s=>s.status!=="archived").length:"—")
    +ovStatline("Tracks in player pool",pool==null?"—":pool)
    +'<p class="ov3-note">Money figures are quoted amounts (quoted USD) from the loaded requests, not actual revenue received or verified amounts owed: Paid quotes is the quoted amount on orders marked Paid. Unpaid quotes is only an outstanding estimate — the quoted amount on Unpaid orders that are not Cancelled and not archived. Partially paid orders are not in that estimate (their full quoted amount is not treated as unpaid) and no remaining balance is estimated; they appear only in the count above. Completion rate is Completed ÷ all loaded, including cancelled and archived in the total.</p>'
    +'<h3 class="ov3-glance-h">Requests — last 6 months (Asia/Jakarta)</h3>'
    +(orders.length?months.map(m=>'<div class="ov3-bar-row"><span>'+esc(m.label)+'</span><span class="ov3-bar"><i style="width:'+Math.round(m.count/maxM*100)+'%"></i></span><span class="ov3-bar-n">'+m.count+'</span></div>').join("")
      :'<p class="ov3-note">No requests loaded yet — monthly counts appear once requests arrive.</p>')
    +'<h3 class="ov3-glance-h">Popular services (loaded requests)</h3>'
    +(topServices.length?topServices.map(([n,c])=>ovStatline(n,c)).join(""):'<p class="ov3-note">No commission data yet.</p>');
  }
 }
}
function renderStats(){renderOverview()}
function field(label,value){return '<div class="field-value"><b>'+esc(label)+'</b>'+esc(value||"—")+'</div>'}
function briefField(label,value,wide){const text=String(value??"").trim();if(!text||text==="—"||text==="–"||text==="-"||text.toLowerCase()==="n/a")return "";return '<div class="brief-field'+(wide?" brief-wide":"")+'"><span>'+esc(label)+'</span><div>'+esc(text)+'</div></div>'}
function briefGroup(title,fields){const items=fields.join("");if(!items)return "";return '<div class="brief-group-label">'+esc(title)+'</div><div class="brief-group">'+items+'</div>'}
function renderCmsSubmissionDetails(order){
 const answers=order.answers&&typeof order.answers==="object"?order.answers:{};
 const schema=order.submission_snapshot?.form?.schema?.fields||[];
 const SYSTEM_IDS=new Set(["name","contact","license","moodBpm","duration","character","reference","deadline","budget","extra"]);
 const custom=Object.entries(answers).filter(([id])=>!SYSTEM_IDS.has(id)&&!schema.find(field=>field.id===id)?.system);
 const answerHtml=custom.map(([id,value])=>{
  const definition=schema.find(field=>field.id===id);
  const display=typeof value==="boolean"?(value?"Yes":"No"):value;
  return field(definition?.label||id,display);
 }).join("");
 const terms=order.submission_snapshot?.terms;
 const accepted=order.tos_accepted_at?new Date(order.tos_accepted_at).toLocaleString():"";
 const termsHtml=terms?'<div class="order-fields cms-order-terms">'+field("Terms of Service",(terms.title||"Terms of Service")+" · v"+terms.version_number)+field("Accepted at",accepted)+'</div>':"";
 return (custom.length?'<div class="order-section-label">Additional form answers</div><div class="order-fields cms-order-answers">'+answerHtml+'</div>':"")+termsHtml;
}
function renderTimeline(items){if(!Array.isArray(items)||!items.length)return "No status changes recorded yet.";return items.slice().reverse().map(t=>"<div style=\"padding:6px 0;border-bottom:1px solid #40364f\"><strong>"+esc(t.status||"Update")+"</strong> · "+esc(t.note||"No public note")+"<div class=\"hint\">"+(t.at?esc(new Date(t.at).toLocaleString()):"")+"</div></div>").join("")}function fmtUsd(v){const s=String(v??"").trim();if(!s)return"";return /^[\d,]+(\.\d+)?$/.test(s)?"$"+s:s}
function payStatus(o){return o.payment_status||"Unpaid"}
function parseUsd(v){const s=String(v??"").trim().replace(/[$,\s]/g,"").replace(/USD|Rp/gi,"");if(!/^\d+(\.\d{1,2})?$/.test(s))return null;return parseFloat(s)}
/* Quote totals — the single calculation shared by Overview and Commission Stats.
   The quoted amount is quoted_price via parseUsd (legacy unparseable values skipped).
   paidQuotes: quoted amount on loaded orders marked Paid — not actual revenue received.
   unpaidQuotes: an outstanding estimate only — quoted amount on loaded Unpaid orders
   excluding Cancelled and archived (not part of the active outstanding estimate).
   Partially paid orders contribute nothing: their full quoted amount is not treated
   as unpaid and no remaining balance is estimated (no partial sum is known).
   Neither figure is verified revenue or a verified amount owed. */
function quoteTotals(list){return list.reduce((t,o)=>{const v=parseUsd(o.quoted_price);if(v==null)return t;const p=payStatus(o);if(p==="Paid")t.paidQuotes+=v;else if(p==="Unpaid"&&!o.is_archived&&o.status!=="Cancelled")t.unpaidQuotes+=v;return t},{paidQuotes:0,unpaidQuotes:0})}
function fmtMoney(n){return "$"+Number(n||0).toLocaleString("en-US",{minimumFractionDigits:0,maximumFractionDigits:2})}function orderHeadMeta(o){const parts=[];if(deadlineOf(o))parts.push("Due "+fmtDate(o.brief.deadline));const q=o.quoted_price,b=o.brief?.budget;if(q!=null&&String(q).trim()!=="")parts.push("Quoted "+fmtUsd(q));else if(b!=null&&String(b).trim()!=="")parts.push("Budget "+fmtUsd(b));const ps=payStatus(o);if(ps!=="Unpaid")parts.push(ps);return parts.length?'<p class="order-head-meta'+(isOverdue(o)?' is-overdue':'')+'">'+esc(parts.join(" · "))+'</p>':""}let overviewFilter=null;
const COMM_PAGE_SIZE=25;
function commPageFor(list,id){const idx=list.findIndex(o=>o.request_id===id);return idx<0?1:Math.floor(idx/COMM_PAGE_SIZE)+1}
/* Mandatory stale-filter fix: an Overview stat / View all click always
   clears the conflicting Commissions search, status and archive filters,
   resets pagination to page 1, then applies exactly the predicate the
   indicator counted — so the result count equals the indicator. */
function applyOverviewFilter(kind,openId){
 if(!OV_PREDICATES[kind])return;
 commView="table";commBucket="all";
 $("#searchOrders").value="";$("#filterStatus").value="";$("#filterArchive").value="active";
 overviewFilter={kind,label:OV_LABELS[kind]};
 commPage=openId?commPageFor(orders.filter(OV_PREDICATES[kind]),openId):1;
 if(openId)collapsedOrders.delete(openId);
 syncCommChrome();renderOrders();
 if(location.hash==="#orders")showPage("orders");else location.hash="orders";
 if(openId)setTimeout(()=>{const row=document.querySelector('#orders tr.order-row[data-id="'+CSS.escape(openId)+'"]');
  if(row){row.classList.add("is-flash");row.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});
   const btn=row.querySelector("[data-collapse]");if(btn)btn.focus({preventScroll:true});
   setTimeout(()=>row.classList.remove("is-flash"),2200)}},60);
}
function refreshAdminData(){captureOrderDrafts();if(orderDrafts.size&&!confirm("You have unsaved order changes. Refresh anyway and lose them?"))return;orderDrafts.clear();load()}
document.addEventListener("click",e=>{
 const stat=e.target.closest("[data-ov-filter],[data-ov-viewall]");
 if(stat){applyOverviewFilter(stat.dataset.ovFilter||stat.dataset.ovViewall);return}
 const row=e.target.closest("[data-ov-order]");
 if(row){applyOverviewFilter("needs",row.dataset.ovOrder);return}
 const act=e.target.closest("[data-ov-action]");
 if(act){const a=act.dataset.ovAction;
  if(a==="needs")applyOverviewFilter("needs");
  else if(a==="works")gotoCms("works","",null);
  else if(a==="freebies")gotoPage("freebies");
  else if(a==="availability")gotoPage("status");
  return}
 const toggle=e.target.closest("[data-ov-health-toggle]");
 if(toggle){const key=toggle.dataset.ovHealthToggle;
  if(key==="__passed")ovPassedOpen=!ovPassedOpen;
  else if(ovHealthOpen.has(key))ovHealthOpen.delete(key);else ovHealthOpen.add(key);
  renderOverview();
  const again=document.querySelector('[data-ov-health-toggle="'+key+'"]');
  if(again)again.focus({preventScroll:true});
  return}
 const health=e.target.closest("[data-ov-health]");
 if(health){const[key,idx]=health.dataset.ovHealth.split(":");
  const it=(ovHealthItems[key]||[])[Number(idx)];if(it)it.go()}
});
$("#ovRefresh").addEventListener("click",refreshAdminData);
$("#ovRetry").addEventListener("click",refreshAdminData);
$("#overviewStatusCard").addEventListener("click",()=>{if(location.hash==="#status")showPage("status");else location.hash="status"});
$("#overviewFilterClear").addEventListener("click",()=>{overviewFilter=null;$("#searchOrders").value="";$("#filterStatus").value="";$("#filterArchive").value="active";commBucket="all";commPage=1;syncCommChrome();renderOrders()});
["searchOrders","filterStatus","filterArchive"].forEach(id=>document.getElementById(id).addEventListener("input",()=>{if(overviewFilter){overviewFilter=null;const chip=$("#overviewFilterChip");if(chip)chip.hidden=true}commPage=1;renderOrders()}));
const orderDrafts=new Map();let suppressDraftCapture=false;
function orderFieldValues(o){return{status:o.status,payment_status:payStatus(o),quoted_price:o.quoted_price||"",quotation_note:o.quotation_note||"",preview_url:o.preview_url||"",delivery_url:o.delivery_url||"",production_updates:(o.production_updates||[]).map(u=>typeof u==="string"?u:u.text||"").join("\n"),admin_note:o.admin_note||""}}
function captureOrderDrafts(){const byId=new Map(orders.map(o=>[o.request_id,o]));document.querySelectorAll("#orders tr.order-detail").forEach(row=>{const o=byId.get(row.dataset.id);if(!o)return;const base=orderFieldValues(o),draft={};let dirty=false;row.querySelectorAll("[data-field]").forEach(el=>{draft[el.dataset.field]=el.value;if(el.value!==String(base[el.dataset.field]??""))dirty=true});if(dirty)orderDrafts.set(row.dataset.id,draft);else orderDrafts.delete(row.dataset.id)})}
function statusGroup(st){return{"Awaiting Review":"review","Quotation Sent":"quote","Awaiting Payment":"quote","In Production":"production","Revision":"waiting","Waiting for client response":"waiting","Demo ready — Awaiting feedback":"waiting","Preparing final delivery":"delivery","Completed":"done","On Hold":"hold","Cancelled":"cancelled"}[st]||"production"}
function filteredOrders(){const q=$("#searchOrders").value.toLowerCase(),status=$("#filterStatus").value,archive=$("#filterArchive").value;return orders.filter(o=>(commView!=="table"||commBucket==="all"||inCommBucket(o,commBucket))&&(!overviewFilter||OV_PREDICATES[overviewFilter.kind](o))&&(!status||o.status===status)&&(archive==="all"||(archive==="archived"?!!o.is_archived:!o.is_archived))&&(!q||[o.request_id,o.brief?.name,o.brief?.contact,o.brief?.type,o.brief?.license,o.brief?.moodBpm,o.brief?.budget,o.status,o.brief?.deadline||"",deadlineOf(o)?fmtDate(o.brief.deadline):"",Object.values(o.answers||{}).join(" ")].join(" ").toLowerCase().includes(q)))}
function renderOrders(){if(suppressDraftCapture)suppressDraftCapture=false;else captureOrderDrafts();const chip=$("#overviewFilterChip");if(chip){chip.hidden=!overviewFilter;if(overviewFilter)$("#overviewFilterText").textContent="Overview filter: "+overviewFilter.label}const list=filteredOrders();const pages=Math.max(1,Math.ceil(list.length/COMM_PAGE_SIZE));if(commPage>pages)commPage=pages;if(commPage<1)commPage=1;const pageItems=list.slice((commPage-1)*COMM_PAGE_SIZE,commPage*COMM_PAGE_SIZE);const rc=$("#ordersResultCount");if(rc)rc.textContent=commView==="stats"?("Stats cover "+orders.length+" loaded requests"):commView==="table"?("Showing "+pageItems.length+" of "+list.length+" matching · "+orders.length+" loaded requests"+" · Page "+commPage+" of "+pages):("Showing "+list.length+" matching of "+orders.length+" loaded requests");renderCommQueueCounts();if(commView==="board")renderCommBoard(list);else if(commView==="stats")renderCommStats();if(commView!=="table"){const t=$("#orders");if(t)t.innerHTML="";return}$("#orders").innerHTML=list.length?'<div class="orders-table-wrap" role="region" aria-label="Commission requests table, scroll sideways on small screens" tabindex="0"><table class="orders-table"><thead><tr><th scope="col">Request</th><th scope="col">Client</th><th scope="col">Service</th><th scope="col">Status</th><th scope="col">Payment</th><th scope="col">Quoted</th><th scope="col">Due</th><th scope="col"><span class="eyebrow">Detail</span></th></tr></thead><tbody>'+pageItems.map(o=>{const collapsed=collapsedOrders.has(o.request_id),dirty=orderDrafts.has(o.request_id),quoted=(o.quoted_price!=null&&String(o.quoted_price).trim()!=="")?fmtUsd(o.quoted_price):((o.brief?.budget!=null&&String(o.brief.budget).trim()!=="")?"Budget "+fmtUsd(o.brief.budget):"—");return '<tr class="order-row" data-id="'+esc(o.request_id)+'"><td><span class="order-req">'+esc(o.request_id)+'</span>'+(o.status==="Awaiting Review"?'<span class="new-order-badge">NEW</span>':"")+(dirty?'<span class="dirty-badge" data-dirty-badge>Unsaved</span>':"")+'</td><td><span class="order-client">'+esc(o.brief?.name||"Client details not available")+'</span><span class="order-contact">'+esc(o.brief?.contact||"")+'</span></td><td>'+esc(o.brief?.type||"—")+'</td><td><span class="pill" data-status="'+esc(o.status)+'" data-status-group="'+statusGroup(o.status)+'">'+esc(o.status)+'</span>'+(isOverdue(o)?' <span class="pill overdue-badge">Overdue</span>':"")+'</td><td><span class="pill" data-payment="'+esc(payStatus(o))+'">'+esc(payStatus(o))+'</span></td><td class="num">'+esc(quoted)+'</td><td class="num order-due'+(isOverdue(o)?' is-overdue':'')+'">'+esc(o.brief?.deadline?fmtDate(o.brief.deadline):"—")+'</td><td><button type="button" class="btn alt collapse-btn'+(collapsed?'':' is-open')+'" data-collapse aria-label="'+(collapsed?'Expand order':'Minimize order')+'" title="'+(collapsed?'Expand':'Minimize')+'" aria-expanded="'+(!collapsed)+'">'+'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5"/></svg>'+'</button></td></tr><tr class="order-detail order'+(collapsed?' hidden':'')+'" data-id="'+esc(o.request_id)+'"><td colspan="8"><div class="order-body"><div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button class="btn alt" data-copy-id>Copy Request ID</button><a class="btn alt" href="/?id='+encodeURIComponent(o.request_id)+'#track" target="_blank" rel="noopener noreferrer">Open tracking ↗</a><button class="btn alt" data-archive>'+(o.is_archived?'Unarchive':'Archive')+'</button><button class="btn danger" data-delete-order>Delete</button></div><div class="order-section-label">Client brief</div><div class="brief">'+briefGroup("Project",[briefField("Genre / mood / BPM",o.brief?.moodBpm),briefField("Duration / deliverables",o.brief?.duration),briefField("License",o.brief?.license)])+briefGroup("Schedule & budget",[briefField("Deadline",o.brief?.deadline?fmtDate(o.brief?.deadline):""),briefField("Budget (USD)",o.brief?.budget),briefField("Submitted",new Date(o.created_at).toLocaleString())])+briefGroup("Creative brief",[briefField("Project concept",o.brief?.character,true),briefField("References",o.brief?.reference,true),briefField("Additional notes",o.brief?.extra,true)])+'</div>'+renderCmsSubmissionDetails(o)+'<div class="panel order-timeline-panel is-collapsed" style="box-shadow:none"><div class="order-timeline-head"><strong>Order timeline</strong><button type="button" class="btn alt timeline-toggle" data-timeline-toggle aria-label="Expand timeline" title="Expand timeline" aria-expanded="false"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5"/></svg></button></div><div class="hint order-timeline-content" style="margin-top:8px">'+renderTimeline(o.timeline)+'</div></div><div class="order-section-label">Update order</div><div class="brief-group-label">Quotation</div><div class="edit-grid"><div><label>Status</label><select data-field="status" aria-label="Status">'+statuses.map(s=>'<option '+(o.status===s?"selected":"")+'>'+s+'</option>').join("")+'</select></div><div><label>Payment status</label><select data-field="payment_status" aria-label="Payment status">'+paymentStatuses.map(s=>'<option '+(payStatus(o)===s?"selected":"")+'>'+s+'</option>').join("")+'</select></div><div><label>Quoted price (USD)</label><input data-field="quoted_price" aria-label="Quoted price (USD)" value="'+esc(o.quoted_price||"")+'" placeholder="e.g. $60"></div><div class="wide"><label>Quotation details (shown to client)</label><textarea data-field="quotation_note" aria-label="Quotation details (shown to client)" placeholder="Scope, deliverables, revision count, payment terms…">'+esc(o.quotation_note||"")+'</textarea></div></div><div class="brief-group-label">Delivery</div><div class="edit-grid"><div><label>Preview link</label><input data-field="preview_url" aria-label="Preview link" value="'+esc(o.preview_url||"")+'" placeholder="https://..."></div><div><label>Final delivery link</label><input data-field="delivery_url" aria-label="Final delivery link" value="'+esc(o.delivery_url||"")+'" placeholder="https://..."></div><div class="wide"><label>Production progress updates (one public update per line)</label><textarea data-field="production_updates" aria-label="Production progress updates (one public update per line)" placeholder="Composition started&#10;Arrangement in progress&#10;Mixing and mastering">'+esc((o.production_updates||[]).map(update=>typeof update==="string"?update:update.text||"").join("\n"))+'</textarea><p class="hint">These updates appear on the client’s Track page. Keep each line short and informative.</p></div></div><div class="brief-group-label">Internal notes</div><div class="edit-grid"><div class="wide"><label>Private admin note (not shown to client)</label><textarea data-field="admin_note" aria-label="Private admin note (not shown to client)">'+esc(o.admin_note||"")+'</textarea></div></div><div class="save-row"><span class="dirty-note" data-dirty-note hidden>Unsaved changes — save before leaving this order.</span><button class="btn" data-save-order>Save order changes</button></div></td></tr>'}).join("")+'</tbody></table></div>'+(pages>1?'<div class="ov3-pager"><span>Page '+commPage+' of '+pages+' · '+list.length+' matching</span><span class="ov3-pager-sp"></span><button type="button" class="btn alt" data-comm-page="prev" '+(commPage<=1?'disabled':'')+'>← Previous</button><button type="button" class="btn alt" data-comm-page="next" '+(commPage>=pages?'disabled':'')+'>Next →</button></div>':''):'<div class="empty">No commission requests match this filter.</div>';
 // restore drafts + dirty notes
 orderDrafts.forEach((draft,id)=>{const row=document.querySelector('#orders tr.order-detail[data-id="'+CSS.escape(id)+'"]');if(!row)return;Object.entries(draft).forEach(([f,v])=>{const el=row.querySelector('[data-field="'+f+'"]');if(el)el.value=v});const note=row.querySelector("[data-dirty-note]");if(note)note.hidden=false})}
/* VGen board graft 2026-12-17 — Commissions Board/Table/Stats + Services cards.
   Read-only triage over existing statuses; editing stays in Table/CMS editor.
   No drag (bucket -> exact status would be ambiguous), no waitlist, no public
   queue, no wallet/milestones: those need backend decisions, not a reskin. */
const COMM_BUCKETS=[["attention","Attention"],["waiting","Waiting client"],["progress","In progress"],["paused","Paused"],["done","Completed"]];
let commView="board",commBucket="all",commPage=1;
function commBucketOf(o){
 if(o.status==="Awaiting Review")return "attention";
 if(["Quotation Sent","Awaiting Payment","Waiting for client response","Demo ready — Awaiting feedback"].includes(o.status))return "waiting";
 if(["In Production","Revision","Preparing final delivery"].includes(o.status))return "progress";
 if(o.status==="On Hold")return "paused";
 if(o.status==="Completed")return "done";
 return null; /* Cancelled: Table/All + status filter only, never merged into Paused */
}
function inCommBucket(o,bucket){
 return bucket==="attention"?(!o.is_archived&&(o.status==="Awaiting Review"||isOverdue(o))):commBucketOf(o)===bucket;
}
function commQueueBase(){
 const q=($("#searchOrders")?$("#searchOrders").value:"").toLowerCase();
 const archive=$("#filterArchive")?$("#filterArchive").value:"active";
 return orders.filter(o=>(archive==="all"||(archive==="archived"?!!o.is_archived:!o.is_archived))
  &&(!q||[o.request_id,o.brief?.name,o.brief?.contact,o.brief?.type].join(" ").toLowerCase().includes(q)));
}
function renderCommQueueCounts(){
 const base=commQueueBase();
 document.querySelectorAll("[data-comm-count]").forEach(el=>{
  const b=el.dataset.commCount;
  el.textContent=b==="all"?base.length:base.filter(o=>inCommBucket(o,b)).length;
 });
}
function commCardHtml(o){
 const name=o.brief?.name||"Client details not available";
 const quoted=(o.quoted_price!=null&&String(o.quoted_price).trim()!=="")?("Quoted "+fmtUsd(o.quoted_price))
  :((o.brief?.budget!=null&&String(o.brief.budget).trim()!=="")?("Budget "+fmtUsd(o.brief.budget)):"Quoted —");
 const due=deadlineOf(o)?("Deadline "+fmtDate(o.brief.deadline)):"No deadline set";
 return '<button type="button" class="comm-card" data-comm-open="'+esc(o.request_id)+'" aria-label="Open commission '+esc(name)+" "+esc(o.request_id)+' in Table">'
  +'<span class="comm-client"><span class="comm-avatar" aria-hidden="true">'+esc(String(name).trim().charAt(0).toUpperCase()||"✦")+'</span>'
  +'<span><b>'+esc(name)+'</b><small>'+esc(o.request_id)+(o.brief?.contact?" · "+esc(o.brief.contact):"")+'</small></span></span>'
  +'<span class="comm-service">'+esc(o.brief?.type||"Commission")+'</span>'
  +'<span class="comm-meta"><span class="'+(isOverdue(o)?"is-overdue":"")+'">'+esc(due)+(isOverdue(o)?" · Overdue":"")+'</span><span>'+esc(quoted)+'</span></span>'
  +'<span class="comm-pills"><span class="pill" data-status="'+esc(o.status)+'" data-status-group="'+statusGroup(o.status)+'">'+esc(o.status)+'</span>'
  +'<span class="pill" data-payment="'+esc(payStatus(o))+'">'+esc(payStatus(o))+'</span>'
  +(o.is_archived?'<span class="pill">Archived</span>':"")
  +(orderDrafts.has(o.request_id)?'<span class="dirty-badge">Unsaved</span>':"")
  +'</span></button>';
}
function renderCommBoard(list){
 const wrap=$("#commBoard");if(!wrap)return;
 const cancelled=list.filter(o=>o.status==="Cancelled").length;
 wrap.innerHTML='<div class="comm-board" role="region" aria-label="Commissions board, scroll sideways on small screens">'
  +COMM_BUCKETS.map(([key,label])=>{
    const cards=list.filter(o=>inCommBucket(o,key));
    return '<section class="comm-col'+(commBucket===key?" is-target":"")+'" data-col="'+key+'" aria-label="'+label+'">'
     +'<div class="comm-colhead"><span><span class="comm-dot" aria-hidden="true"></span>'+label+'</span><span class="comm-count">'+cards.length+'</span></div>'
     +(cards.length?cards.map(commCardHtml).join(""):'<div class="comm-empty">Nothing here.</div>')
     +'</section>';
   }).join("")
  +'</div><p class="comm-board-note">Attention overlaps the other columns: it is Awaiting Review plus anything overdue, derived from the deadline — not a stored status. Cards open in Table for editing; there is no drag-to-move, because a bucket is several existing statuses.'
  +(cancelled?' '+cancelled+' cancelled commission'+(cancelled===1?" is":"s are")+' not shown on the Board — find '+(cancelled===1?"it":"them")+' in Table under All.':"")
  +'</p>';
}
function renderCommStats(){
 const wrap=$("#commStats");if(!wrap)return;
 const active=orders.filter(o=>!o.is_archived&&!["Completed","Cancelled"].includes(o.status));
 const attention=orders.filter(needsActionOrder);const production=orders.filter(inProductionOrder).length;const overdue=orders.filter(isOverdue).length;
 const quotes=quoteTotals(orders);
 const completed=orders.filter(o=>o.status==="Completed").length;
 const cancelled=orders.filter(o=>o.status==="Cancelled").length;
 const cap=orders.length>=200
  ?"Showing the 200 newest requests — older requests are not counted here."
  :"Figures cover the "+orders.length+" loaded requests (the API returns the 200 newest at most).";
 wrap.innerHTML='<div class="comm-stats">'
   +'<div class="comm-stat"><b>'+active.length+'</b><span>Active commissions — not archived, not Completed, not Cancelled.</span></div>'
  +'<div class="comm-stat"><b>'+attention.length+'</b><span>Needs action — Awaiting Review or overdue, excl. archived. Overlaps Active.</span></div>'
  +'<div class="comm-stat"><b>'+production+'</b><span>In production — In Production, Revision, or Preparing final delivery, excl. archived.</span></div>'
  +'<div class="comm-stat"><b>'+overdue+'</b><span>Overdue — valid deadline before today (Asia/Jakarta), excl. archived, Completed and Cancelled.</span></div>'
  +'<div class="comm-stat"><b>'+fmtMoney(quotes.unpaidQuotes)+'</b><span>Unpaid quotes — outstanding estimate: quoted USD from loaded Unpaid requests, Cancelled and archived excluded; partially paid not in the amount. Not actual revenue or a verified amount owed. Same calculation as Overview.</span></div>'
  +'<div class="comm-stat"><b>'+completed+'</b><span>Completed in the loaded set, incl. archived.</span></div>'
  +'</div><div class="comm-breakdown" aria-label="Queue breakdown">'
  +COMM_BUCKETS.map(([key,label])=>'<div><span>'+label+(key==="attention"?" (derived, overlaps)":"")+'</span><b>'+orders.filter(o=>!o.is_archived&&o.status!=="Cancelled"&&inCommBucket(o,key)).length+'</b></div>').join("")
  +'<div><span>Cancelled (loaded set, Table only)</span><b>'+cancelled+'</b></div>'
  +'</div><p class="comm-board-note" style="margin-top:10px">'+cap+' No response-time, on-time or rating figures: the loaded data cannot support them honestly.</p>';
}
function syncCommChrome(){
 document.querySelectorAll("[data-comm-view]").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.commView===commView)));
 document.querySelectorAll("[data-comm-bucket]").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.commBucket===commBucket)));
 const board=$("#commBoard"),table=$("#orders"),stats=$("#commStats");
 if(board)board.hidden=commView!=="board";
 if(table)table.hidden=commView!=="table";
 if(stats)stats.hidden=commView!=="stats";
 const queue=$("#commQueue");if(queue)queue.hidden=commView==="stats";
 const filters=$("#ordersFilters");if(filters)filters.hidden=commView==="stats";
 const chip=$("#overviewFilterChip");if(chip&&commView==="stats")chip.hidden=true;
 ["expandAllOrders","collapseAllOrders"].forEach(id=>{const el=document.getElementById(id);if(el)el.hidden=commView!=="table"});
 const csv=$("#exportCsv");if(csv)csv.hidden=commView==="stats";
 const note=$("#commViewNote");
 if(note)note.textContent=commView==="board"
  ?"Read-only triage over existing statuses. Open a card to edit in Table."
  :commView==="table"
  ?"The existing editor, filtered by the queue tab above. Cancelled lives under All."
  :"Loaded-set figures with definitions. Filters do not change Stats.";
}
function setCommView(view){commView=view;commPage=1;syncCommChrome();renderOrders()}
function openCommCard(id){
 const list=filteredOrders();
 commView="table";commBucket="all";collapsedOrders.delete(id);
 commPage=commPageFor(list,id);syncCommChrome();renderOrders();
 setTimeout(()=>{
  const row=document.querySelector('#orders tr.order-row[data-id="'+CSS.escape(id)+'"]');
  if(!row){gotoOrder(id);return}
  row.classList.add("is-flash");
  row.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});
  const btn=row.querySelector("[data-collapse]");if(btn)btn.focus({preventScroll:true});
  setTimeout(()=>row.classList.remove("is-flash"),2200);
 },60);
}
$("#orders").addEventListener("click",e=>{
 const pager=e.target.closest("[data-comm-page]");if(!pager||pager.disabled)return;
 commPage+=pager.dataset.commPage==="next"?1:-1;renderOrders();
 const again=document.querySelector('[data-comm-page="'+pager.dataset.commPage+'"]');
 if(again&&!again.disabled)again.focus({preventScroll:true});
});
$("#commViews").addEventListener("click",e=>{
 const b=e.target.closest("[data-comm-view]");if(b&&b.dataset.commView!==commView)setCommView(b.dataset.commView);
});
$("#commQueue").addEventListener("click",e=>{
 const b=e.target.closest("[data-comm-bucket]");if(!b)return;
 commBucket=b.dataset.commBucket;commPage=1;syncCommChrome();renderOrders();
 if(commView==="board"&&commBucket!=="all"){
  const col=document.querySelector('.comm-col[data-col="'+commBucket+'"]');
  if(col)col.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",inline:"start",block:"nearest"});
 }
});
$("#commBoard").addEventListener("click",e=>{
 const card=e.target.closest("[data-comm-open]");if(card)openCommCard(card.dataset.commOpen);
});
document.addEventListener("keydown",e=>{
 const inBoard=e.target.closest&&e.target.closest("#commBoard");
 const inQueue=e.target.closest&&e.target.closest("#commQueue");
 const inViews=e.target.closest&&e.target.closest("#commViews");
 if(!inBoard&&!inQueue&&!inViews)return;
 if(!["ArrowDown","ArrowUp","ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
 const selector=inBoard?"#commBoard .comm-card":inQueue?"#commQueue [data-comm-bucket]":"#commViews [data-comm-view]";
 const items=[...document.querySelectorAll(selector)].filter(x=>x.offsetParent!==null&&!x.disabled);
 const i=items.indexOf(document.activeElement);if(i<0||!items.length)return;
 e.preventDefault();
 const step=(e.key==="ArrowDown"||e.key==="ArrowRight")?1:-1;
 const n=e.key==="Home"?0:e.key==="End"?items.length-1:Math.min(items.length-1,Math.max(0,i+step));
 items[n].focus();
});
/* Services visual cards: a catalogue view over the same CMS service records.
   Picking a card opens the existing editor (packages/add-ons inline there);
   no field, payload or endpoint changes. No waitlist state is invented —
   publication status is Draft / Live / Archived exactly as stored. */
function serviceCardHtml(r,index,packages,addons){
 const status=r.status==="published"?"Live":r.status==="archived"?"Archived":"Draft";
 const price=r.legacy_price_label||(r.starting_price!=null?((r.currency||"USD")+" "+r.starting_price):"Quote");
 const meta=[r.estimated_delivery_days!=null?r.estimated_delivery_days+" days":null,
  r.included_revisions!=null?r.included_revisions+" revisions":null,
  packages?packages+" package"+(packages===1?"":"s"):null,
  addons?addons+" add-on"+(addons===1?"":"s"):null].filter(Boolean).join(" · ");
 const cover=/^https?:\/\//i.test(String(r.thumbnail_url||""))
  ?'<span class="svc-cover">♪<img src="'+esc(r.thumbnail_url)+'" alt="" loading="lazy" onerror="this.remove()"></span>'
  :'<span class="svc-cover" aria-hidden="true">♪</span>';
 return '<button type="button" class="svc-card" data-service-card="'+index+'" aria-label="Edit service '+esc(r.name||r.service_id)+'">'
  +cover+'<span class="svc-body"><span class="pill">'+status+'</span>'
  +'<h4>'+esc(r.name||r.service_id)+'</h4>'
  +(r.short_description?'<p>'+esc(r.short_description)+'</p>':"")
  +'<span class="svc-price">'+esc(price)+'</span>'
  +(meta?'<span class="svc-meta">'+esc(meta)+'</span>':"")
  +'</span></button>';
}
function renderServiceCards(){
 const wrap=$("#serviceCardsWrap");if(!wrap)return;
 const active=document.querySelector("[data-cms-resource].is-active");
 const show=(typeof cmsMode==="undefined"||cmsMode==="content")&&active&&active.dataset.cmsResource==="services";
 wrap.hidden=!show;if(!show)return;
 const cms=cmsSnapshot();
 const services=Array.isArray(cms.services)?cms.services:[];
 const countBy=(rows,key)=>{const m={};(rows||[]).forEach(r=>{m[r[key]]=(m[r[key]]||0)+1});return m};
 const pkg=countBy(cms.service_packages,"service_id"),add=countBy(cms.service_addons,"service_id");
 $("#serviceCards").innerHTML=services.length
  ?services.map((r,i)=>serviceCardHtml(r,i,pkg[r.service_id]||0,add[r.service_id]||0)).join("")
  :'<div class="comm-empty">No services yet. Add the first one below.</div>';
}
document.addEventListener("click",e=>{
 if(e.target.closest("[data-cms-resource]"))setTimeout(renderServiceCards,0);
 const card=e.target.closest("[data-service-card]");if(!card)return;
 const box=$("#cmsSearch");
 if(box&&box.value){box.value="";box.dispatchEvent(new Event("input",{bubbles:true}))}
 setTimeout(()=>{
  const btn=document.querySelector('[data-cms-edit="'+card.dataset.serviceCard+'"]');
  if(btn&&!btn.disabled){btn.click();btn.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"})}
 },60);
});
document.addEventListener("admin-cms-loaded",renderServiceCards);
syncCommChrome();renderCommQueueCounts();renderCommBoard([]);renderCommStats();

$("#orders").addEventListener("click",async e=>{const card=e.target.closest("[data-id]");if(!card)return;const timelineToggle=e.target.closest("[data-timeline-toggle]");if(timelineToggle){const timelinePanel=timelineToggle.closest(".order-timeline-panel");const isCollapsed=timelinePanel.classList.toggle("is-collapsed");timelineToggle.classList.toggle("is-open",!isCollapsed);timelineToggle.setAttribute("aria-label",isCollapsed?"Expand timeline":"Minimize timeline");timelineToggle.title=isCollapsed?"Expand timeline":"Minimize timeline";timelineToggle.setAttribute("aria-expanded",String(!isCollapsed));return}const collapse=e.target.closest("[data-collapse]");if(collapse){const detail=document.querySelector('#orders tr.order-detail[data-id="'+CSS.escape(card.dataset.id)+'"]');const isCollapsed=detail?detail.classList.toggle("hidden"):true;if(isCollapsed)collapsedOrders.add(card.dataset.id);else collapsedOrders.delete(card.dataset.id);collapse.classList.toggle("is-open",!isCollapsed);collapse.setAttribute("aria-label",isCollapsed?"Expand order":"Minimize order");collapse.title=isCollapsed?"Expand":"Minimize";collapse.setAttribute("aria-expanded",String(!isCollapsed));return}const copy=e.target.closest("[data-copy-id]");if(copy){try{await navigator.clipboard.writeText(card.dataset.id);$("#globalMessage").textContent="Request ID copied."}catch{$("#globalMessage").textContent="Could not copy Request ID."}return}const archive=e.target.closest("[data-archive]");if(archive){captureOrderDrafts();if(orderDrafts.has(card.dataset.id)&&!confirm("This order has unsaved changes. Archive anyway and lose them?"))return;orderDrafts.delete(card.dataset.id);archive.disabled=true;try{await api("/api/admin-data",{method:"PATCH",body:JSON.stringify({kind:"archive",requestId:card.dataset.id,archived:!orders.find(o=>o.request_id===card.dataset.id)?.is_archived})});$("#globalMessage").textContent="Archive setting updated.";await load();showToast("Archive changes saved.")}catch(err){$("#globalMessage").textContent=err.message}finally{archive.disabled=false}return}const del=e.target.closest("[data-delete-order]");if(del){if(!confirm("Delete this commission permanently?\n\n"+card.dataset.id+"\n\nThis cannot be undone. Archive keeps the record; Delete removes it."))return;orderDrafts.delete(card.dataset.id);collapsedOrders.delete(card.dataset.id);del.disabled=true;del.textContent="Deleting…";try{await api("/api/admin-data",{method:"PATCH",body:JSON.stringify({kind:"delete-order",requestId:card.dataset.id,confirm:true})});$("#globalMessage").textContent="Commission deleted.";await load();showToast("Commission deleted permanently.")}catch(err){$("#globalMessage").textContent=err.message;del.disabled=false;del.textContent="Delete"}return}const b=e.target.closest("[data-save-order]");if(!b)return;const payload={kind:"order",requestId:card.dataset.id};card.querySelectorAll("[data-field]").forEach(el=>payload[el.dataset.field]=el.value);b.disabled=true;b.textContent="Saving…";try{await api("/api/admin-data",{method:"PATCH",body:JSON.stringify(payload)});orderDrafts.delete(card.dataset.id);$("#globalMessage").textContent="Order changes saved.";await load();showToast("Order changes saved.")}catch(err){$("#globalMessage").textContent=err.message}finally{b.disabled=false;b.textContent="Save order changes"}});
$("#orders").addEventListener("input",e=>{const row=e.target.closest("tr.order-detail");if(!row||!e.target.matches("[data-field]"))return;captureOrderDrafts();const dirty=orderDrafts.has(row.dataset.id);const note=row.querySelector("[data-dirty-note]");if(note)note.hidden=!dirty;const head=document.querySelector('#orders tr.order-row[data-id="'+CSS.escape(row.dataset.id)+'"]');if(head){let badge=head.querySelector("[data-dirty-badge]");if(dirty&&!badge){badge=document.createElement("span");badge.className="dirty-badge";badge.dataset.dirtyBadge="";badge.textContent="Unsaved";head.cells[0].appendChild(badge)}if(!dirty&&badge)badge.remove()}});
window.addEventListener("beforeunload",e=>{captureOrderDrafts();if(orderDrafts.size){e.preventDefault();e.returnValue=""}});
$("#exportCsv").addEventListener("click",()=>{const q=$("#searchOrders").value.toLowerCase(),status=$("#filterStatus").value,archive=$("#filterArchive").value;const rows=filteredOrders();const cols=["request_id","name","contact","service","license","status","quoted_price","created_at","deadline","budget","preview_url","delivery_url","status_note","quotation_note","admin_note","cms_answers","terms_version"];const cell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=[cols.join(","),...rows.map(o=>[o.request_id,o.brief?.name,o.brief?.contact,o.brief?.type,o.brief?.license,o.status,o.quoted_price,o.created_at,o.brief?.deadline,o.brief?.budget,o.preview_url,o.delivery_url,o.status_note,o.quotation_note,o.admin_note,JSON.stringify(o.answers||{}),o.submission_snapshot?.terms?("v"+o.submission_snapshot.terms.version_number+" "+o.submission_snapshot.terms.title):""].map(cell).join(","))].join("\r\n");const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="perivelle-commissions.csv";a.click();URL.revokeObjectURL(url)});$("#refresh").addEventListener("click",refreshAdminData);$("#expandAllOrders").addEventListener("click",()=>{document.querySelectorAll("#orders tr.order-row").forEach(card=>collapsedOrders.delete(card.dataset.id));renderOrders()});$("#collapseAllOrders").addEventListener("click",()=>{document.querySelectorAll("#orders tr.order-row").forEach(card=>collapsedOrders.add(card.dataset.id));renderOrders()});
async function uploadAdminImage(file,category,slot){if(!file)return "";if(!/^image\/(jpeg|png|webp|avif)$/i.test(file.type))throw new Error("Use JPG, PNG, WebP, or AVIF images.");if(file.size>10*1024*1024)throw new Error("Images must not exceed 10 MB.");const signed=await api("/api/admin-upload",{method:"POST",body:JSON.stringify({assetType:"image",category,slot:slot||undefined,fileName:file.name,fileSize:file.size,mimeType:file.type})}),upload=await fetch(signed.uploadUrl,{method:"PUT",headers:{"Content-Type":file.type},body:file});if(!upload.ok)throw new Error("Image upload failed.");return signed.publicUrl}
async function uploadAdminAudio(file,purpose){if(!file)return "";const worksPreview=purpose==="works-preview",maxSize=worksPreview?15*1024*1024:50*1024*1024,mime=(file.type||"").toLowerCase();if(!/\.mp3$/i.test(file.name)||(mime&&mime!=="audio/mpeg"&&mime!=="audio/mp3"))throw new Error(worksPreview?"Works previews must be MP3 files (.mp3).":"Use an MP3 audio file.");if(!file.size||file.size>maxSize)throw new Error(worksPreview?"Works preview MP3s must be between 1 byte and 15 MB. Export a smaller preview MP3 instead of uploading a master file.":"MP3 files must be between 1 byte and 50 MB.");const signed=await api("/api/admin-upload",{method:"POST",body:JSON.stringify({assetType:"audio-player",purpose:worksPreview?"works-preview":undefined,fileName:file.name,fileSize:file.size,mimeType:mime||"audio/mpeg"})}),upload=await fetch(signed.uploadUrl,{method:"PUT",headers:{"Content-Type":mime||"audio/mpeg"},body:file});if(!upload.ok)throw new Error("MP3 upload to Supabase Storage failed (HTTP "+upload.status+").");return signed.publicUrl}
/* Bottom Player shuffle pool — mirrors the public frontend exactly
   (alt4-sections.js bgmPlaylistTracks + alt4-shell.js dedupe):
   Works published, BGM category (name /bgm|background/i or id /bgm/i),
   HTTPS audio_url, display_order order; then every Freebie published
   with audio (preview_url, else download_url, HTTPS only), any
   category — scheduled Freebies included before release, because the
   frontend already plays their preview. Dedupe by audio URL and by
   title (trimmed, lowercase, whitespace-collapsed); first one wins,
   so Works beats Freebies. Non-BGM Works are not pool candidates and
   are not listed. Nothing here writes data. */
function pvSafeHttps(v){try{const u=new URL(String(v||""));return u.protocol==="https:"?u.href:""}catch(e){return""}}
window.pvComputePool=function(works,categories,freebies){
 const catName={};(categories||[]).forEach(c=>{if(c)catName[c.category_id]=String(c.name||"").trim()});
 const pool=[],notInPool=[],seenSrc=new Map(),seenTitle=new Map();
 const consider=entry=>{
  if(seenSrc.has(entry.src)){notInPool.push({...entry,reason:'Duplicate of "'+seenSrc.get(entry.src)+'" — same audio file, so it plays once.'});return}
  const k=entry.title.toLowerCase().replace(/\s+/g," ");
  if(seenTitle.has(k)){notInPool.push({...entry,reason:'Duplicate of "'+seenTitle.get(k)+'" — same title, so it plays once.'});return}
  seenSrc.set(entry.src,entry.title);seenTitle.set(k,entry.title);pool.push(entry);
 };
 (works||[]).map((w,i)=>({w,i})).sort((a,b)=>Number(a.w?.display_order||0)-Number(b.w?.display_order||0)).forEach(({w,i})=>{
  if(!w)return;
  const catId=w.category_id||"",name=catName[catId]||"Works";
  if(!(/bgm|background/i.test(name)||/bgm/i.test(String(catId))))return;
  const title=String(w.title||"").trim()||"Untitled work";
  const base={source:"Works BGM",title,workId:w.work_id,workIndex:i,scheduled:false};
  if(w.visibility!=="published"){notInPool.push({...base,src:"",reason:(w.visibility==="archived"?"Archived":"Draft")+" — only published BGM works enter the pool."});return}
  const raw=String(w.audio_url||"").trim(),src=pvSafeHttps(raw);
  if(!src){notInPool.push({...base,src:"",reason:raw?"Audio link is not HTTPS — the player only plays HTTPS audio.":"No audio yet — upload an MP3 preview to enter the pool."});return}
  consider({...base,src});
 });
 const today=localAdminDate();
 (freebies||[]).forEach((f,i)=>{
  if(!f)return;
  const title=String(f.title||"").trim()||"Untitled";
  const rel=parseDateOnly(f.release_date);const scheduled=f.published===true&&!!rel&&rel.serial>jakartaToday().serial;
  const base={source:"Freebies",title,freebieId:f.id,freebieIndex:i,scheduled};
  if(f.published!==true){notInPool.push({...base,src:"",reason:"Draft — only published Freebies enter the pool."});return}
  const src=pvSafeHttps(f.preview_url)||pvSafeHttps(f.download_url);
  if(!src){const raw=String(f.preview_url||f.download_url||"").trim();notInPool.push({...base,src:"",reason:raw?"Audio link is not HTTPS — the player only plays HTTPS audio.":"No audio yet — upload an MP3 to enter the pool."});return}
  consider({...base,src});
 });
 return {pool,notInPool,
  poolWorkIds:pool.filter(e=>e.workId!=null).map(e=>e.workId),
  poolFreebieIds:pool.filter(e=>e.freebieId!=null).map(e=>e.freebieId)};
};
/* Audio metadata probe: once per URL per session, one at a time, only
   when the Bottom Player panel is opened. Failure is a warning
   ("may be broken"), never a verdict, and deletes nothing. */
const pvProbeCache=new Map();window.pvProbeCache=pvProbeCache;
let pvProbing=false;
function pvProbeStatusText(url){
 const r=pvProbeCache.get(url);
 if(!r)return["Audio not checked yet — it is checked when this panel opens.",""];
 if(r.state==="checking")return["Checking audio…",""];
 if(r.state==="ok")return["Audio OK"+(r.duration?" · "+Math.floor(r.duration/60)+":"+String(Math.floor(r.duration%60)).padStart(2,"0"):""),"is-ok"];
 return["Audio may be broken — check the file.","is-warn"];
}
function pvUpdatePoolStatus(url){
 const[text,cls]=pvProbeStatusText(url);
 document.querySelectorAll('.pool-row[data-pool-src="'+CSS.escape(url)+'"] [data-pool-status]').forEach(el=>{
  if(el.textContent!==text)el.textContent=text;
  el.className="pool-audio-status"+(cls?" "+cls:"");
 });
}
function pvProbeOne(url){
 return new Promise(resolve=>{
  const audio=new Audio();let done=false;
  const finish=result=>{if(done)return;done=true;clearTimeout(timer);
   try{audio.removeAttribute("src");audio.load()}catch(e){}resolve(result)};
  const timer=setTimeout(()=>finish({state:"warn"}),6000);
  audio.preload="metadata";
  audio.addEventListener("loadedmetadata",()=>{
   const d=audio.duration;
   finish(Number.isFinite(d)&&d>0?{state:"ok",duration:d}:{state:"warn"});
  });
  audio.addEventListener("error",()=>finish({state:"warn"}));
  audio.src=url;
 });
}
async function pvProbePool(pool){
 if(pvProbing)return;pvProbing=true;
 try{
  for(const entry of pool){
   if(pvProbeCache.has(entry.src))continue;
   pvProbeCache.set(entry.src,{state:"checking"});pvUpdatePoolStatus(entry.src);
   pvProbeCache.set(entry.src,await pvProbeOne(entry.src));pvUpdatePoolStatus(entry.src);
  }
 }finally{pvProbing=false}
}
function pvPoolRowHtml(entry,inPool){
 const chips='<span class="pool-chip">'+esc(entry.source)+'</span>'
  +(entry.scheduled?'<span class="pool-chip is-scheduled">Scheduled — already in pool</span>':"");
 let status="";
 if(inPool){const[text,cls]=pvProbeStatusText(entry.src);
  status='<span class="pool-audio-status'+(cls?" "+cls:"")+'" data-pool-status>'+esc(text)+'</span>';}
 else status='<span class="pool-reason">'+esc(entry.reason||"")+'</span>';
 const edit=entry.workIndex!=null
  ?'<button type="button" class="btn alt" data-pool-edit-work="'+entry.workIndex+'">Edit</button>'
  :'<button type="button" class="btn alt" data-pool-edit-freebie="'+esc(entry.freebieId??"")+'">Edit</button>';
 return '<article class="pool-row"'+(entry.src?' data-pool-src="'+esc(entry.src)+'"':"")
  +'><div class="pool-row-main"><strong>'+esc(entry.title)+'</strong>'
  +'<span class="pool-chips">'+chips+'</span>'+status+'</div>'+edit+'</article>';
}
function renderPoolPanel(probe){
 const rows=$("#poolRows"),notRows=$("#poolNotRows"),summary=$("#poolSummary");
 if(!rows||!notRows||!summary)return;
 const cms=cmsSnapshot();
 const info=window.pvComputePool(cms.works||[],cms.categories||[],
  Array.isArray(settings.freebies)?settings.freebies:[]);
 window.__pvPoolInfo=info;
 const enabled=$("#audioPlayerEnabled")?.checked!==false;
 summary.textContent=info.pool.length+" track"+(info.pool.length===1?"":"s")
  +" in the shuffle pool, based on saved Works and Freebies. Unsaved edits appear after saving."
  +(enabled?"":" Bottom player is switched off here — after saving, none of these play.");
 rows.innerHTML=info.pool.length?info.pool.map(e=>pvPoolRowHtml(e,true)).join("")
  :'<div class="empty">No tracks in the pool yet. Publish a BGM work with an MP3 preview, or a Freebie with audio.</div>';
 notRows.innerHTML=info.notInPool.length?info.notInPool.map(e=>pvPoolRowHtml(e,false)).join("")
  :'<div class="empty">Nothing is being left out.</div>';
 if(probe)pvProbePool(info.pool);
}
function gotoFreebieById(id){
 gotoPage("freebies");
 setTimeout(()=>{
  const box=$("#freebieSearch");
  if(box&&box.value){box.value="";box.dispatchEvent(new Event("input",{bubbles:true}))}
  const row=[...document.querySelectorAll(".freebie-entry")].find(r=>r.dataset.freebieId===String(id));
  if(row){row.classList.remove("is-collapsed");
   const t=row.querySelector("[data-toggle-freebie]");
   if(t){t.classList.add("is-open");t.setAttribute("aria-expanded","true")}
   row.scrollIntoView({block:"center"})}
 },60);
}

const defaultFreebies=[];
const freebieCategories=[{id:"bgm",name:"BGM"},{id:"sound-alerts",name:"Sound Alerts"},{id:"stinger",name:"Stinger"}];
const freebieArtists=[{id:"Perivelle Studio",name:"Perivelle Studio"},{id:"bybi",name:"bybi"},{id:"rei",name:"rei"},{id:"yoz",name:"yoz"}];

/* Phase 4 list chrome: search/collapse/cap/dirty — presentation only */
let freebieSnapshot="",audioSnapshot="";
function freebieState(data){if(!data||data.published!==true)return["draft","Draft"];const rel=parseDateOnly(data.release_date);return (rel&&rel.serial>jakartaToday().serial)?["scheduled","Scheduled"]:["published","Live"]}
function readFreebieRows(){return [...document.querySelectorAll(".freebie-entry")].map(row=>({id:row.dataset.freebieId,title:row.querySelector("[data-freebie-title]").value,category:row.querySelector("[data-freebie-category]").value,artist:row.querySelector("[data-freebie-artist]").value,release_date:row.querySelector("[data-freebie-date]").value,description:row.querySelector("[data-freebie-description]").value,download_url:row.querySelector("[data-freebie-download]").value,preview_url:row.querySelector("[data-freebie-preview]").value,cover_url:row.querySelector("[data-freebie-cover]").value,usage_note:row.querySelector("[data-freebie-usage]").value,published:row.querySelector("[data-freebie-published]").checked}))}
function syncFreebieChrome(reset){
 const rows=[...document.querySelectorAll(".freebie-entry")];
 const poolById=new Map();
 if(rows.length&&window.pvComputePool){
  const cms=cmsSnapshot();
  window.pvComputePool(cms.works||[],cms.categories||[],readFreebieRows()).pool
   .forEach(e=>{if(e.freebieId!=null)poolById.set(String(e.freebieId),e)});
 }
 rows.forEach((row,i)=>{
  const poolBadge=row.querySelector("[data-freebie-pool]");
  if(poolBadge){const entry=poolById.get(String(row.dataset.freebieId));
   poolBadge.hidden=!entry;
   poolBadge.textContent=entry?(entry.scheduled?"In bottom player pool · scheduled":"In bottom player pool"):""}const st=freebieState({published:row.querySelector("[data-freebie-published]").checked,release_date:row.querySelector("[data-freebie-date]").value});const badge=row.querySelector("[data-freebie-state]");if(badge){badge.dataset.state=st[0];badge.textContent=st[1]}const meta=row.querySelector("[data-freebie-meta]");if(meta)meta.textContent=row.querySelector("[data-freebie-category]").selectedOptions[0]?.textContent+" · "+row.querySelector("[data-freebie-artist]").value+" · "+(row.querySelector("[data-freebie-date]").value||"no date");const idx=row.querySelector("[data-playlist-index]");if(idx)idx.textContent=i+1;setPlaylistThumb(row,row.querySelector("[data-freebie-cover]").value,row.querySelector("[data-freebie-title]").value);setPlaylistPlay(row,row.querySelector("[data-freebie-preview]").value.trim()||row.querySelector("[data-freebie-download]").value)});
 const q=($("#freebieSearch")?.value||"").trim().toLowerCase();let shown=0;
 rows.forEach(row=>{const hay=[row.querySelector("[data-freebie-title]").value,row.querySelector("[data-freebie-category]").selectedOptions[0]?.textContent,row.querySelector("[data-freebie-artist]").value,row.querySelector("[data-freebie-state]")?.textContent,row.querySelector("[data-freebie-date]").value].join(" ").toLowerCase();const hit=!q||hay.includes(q);row.style.display=hit?"":"none";if(hit)shown++});
 let empty=$("#freebieSearchEmpty");if(q&&rows.length&&!shown){if(!empty){empty=document.createElement("div");empty.id="freebieSearchEmpty";empty.className="search-empty";empty.textContent="No releases match that search.";$("#freebieRows").appendChild(empty)}}else if(empty)empty.remove();
 const rc=$("#freebieResultCount");if(rc)rc.textContent=rows.length?("Showing "+shown+" of "+rows.length+" releases"):"";
 const cap=$("#freebieCap");if(cap){cap.textContent=rows.length+" / 100 releases";cap.classList.toggle("is-full",rows.length>=100)}
 const add=$("#addFreebie");if(add)add.disabled=rows.length>=100;
 const now=JSON.stringify(readFreebieRows());if(reset)freebieSnapshot=now;
 const dirty=now!==freebieSnapshot,el=$("#freebieDirty");
 if(el){el.textContent=dirty?"Unsaved changes — not live yet":"No unsaved changes";el.classList.toggle("is-dirty",dirty)}
}
function readAudioRaw(){return{enabled:$("#audioPlayerEnabled").checked,rows:[...document.querySelectorAll(".audio-track-row")].map(row=>({title:row.querySelector("[data-audio-title]").value,artist:row.querySelector("[data-audio-artist]").value,src:row.querySelector("[data-audio-src]").value,cover:row.querySelector("[data-audio-cover]").value,gain:row.querySelector("[data-audio-gain]").value,loop:row.querySelector("[data-audio-loop]").checked}))}}
function syncAudioChrome(reset){
 const rows=[...document.querySelectorAll(".audio-track-row")];
 rows.forEach((row,i)=>{const title=row.querySelector("[data-audio-title]").value.trim();const head=row.querySelector("[data-audio-head-title]");if(head)head.textContent=title||("Track "+(i+1));const badge=row.querySelector("[data-audio-state]");const has=!!row.querySelector("[data-audio-src]").value.trim();if(badge){if(!$("#audioPlayerEnabled").checked){badge.dataset.state="draft";badge.textContent="Hidden"}else{badge.dataset.state=has?"attached":"";badge.textContent=has?"File attached":"No file yet"}}const gain=row.querySelector("[data-audio-gain]")?.value;const gn=row.querySelector("[data-audio-gain-note]");if(gn)gn.textContent=[row.querySelector("[data-audio-artist]").value.trim()||"Perivelle Studio",row.querySelector("[data-audio-loop]").checked?"Loop":"No loop",gain?("gain ×"+Number(gain).toFixed(2)):"gain: analysed on upload"].join(" · ");const idx=row.querySelector("[data-playlist-index]");if(idx)idx.textContent=i+1;setPlaylistThumb(row,row.querySelector("[data-audio-cover]").value,title);setPlaylistPlay(row,row.querySelector("[data-audio-src]").value)});
 const q=($("#audioSearch")?.value||"").trim().toLowerCase();let shown=0;
 rows.forEach(row=>{const hay=(row.querySelector("[data-audio-title]").value+" "+row.querySelector("[data-audio-artist]").value).toLowerCase();const hit=!q||hay.includes(q);row.style.display=hit?"":"none";if(hit)shown++});
 let empty=$("#audioSearchEmpty");if(q&&rows.length&&!shown){if(!empty){empty=document.createElement("div");empty.id="audioSearchEmpty";empty.className="search-empty";empty.textContent="No tracks match that search.";$("#audioTrackRows").appendChild(empty)}}else if(empty)empty.remove();
 const rc=$("#audioResultCount");if(rc)rc.textContent=rows.length?("Showing "+shown+" of "+rows.length+" tracks"):"";
 const cap=$("#audioCap");if(cap){cap.textContent=rows.length+" / 12 tracks";cap.classList.toggle("is-full",rows.length>=12)}
 const add=$("#addAudioTrack");if(add)add.disabled=rows.length>=12;
 const now=JSON.stringify(readAudioRaw());if(reset)audioSnapshot=now;
 const dirty=now!==audioSnapshot,el=$("#audioDirty");
 if(el){el.textContent=dirty?"Unsaved changes — not live yet":"No unsaved changes";el.classList.toggle("is-dirty",dirty)}
}

/* Overhaul2 Phase 4: playlist row chrome helpers */
let playlistAudio=null,playlistBtn=null;
function setPlaylistThumb(row,cover,title){const t=row.querySelector("[data-playlist-thumb]");if(!t)return;const url=(cover||"").trim();if(/^https?:\/\//i.test(url)){let img=t.querySelector("img");if(!img){t.textContent="";img=document.createElement("img");img.alt="";img.loading="lazy";t.appendChild(img)}if(img.getAttribute("src")!==url)img.src=url}else{t.textContent=((title||"♪").trim().charAt(0)||"♪").toUpperCase()}}
function setPlaylistPlay(row,url){const b=row.querySelector("[data-playlist-play]");if(!b)return;b.dataset.playUrl=(url||"").trim();b.disabled=!b.dataset.playUrl;if(playlistBtn===b&&b.dataset.playUrl!==playlistAudio?.dataset?.url)stopPlaylist()}
function stopPlaylist(){if(playlistAudio){playlistAudio.pause();playlistAudio=null}if(playlistBtn){playlistBtn.classList.remove("is-playing");playlistBtn.textContent="▶";playlistBtn.setAttribute("aria-label","Play preview");playlistBtn=null}}
function togglePlaylist(btn){const url=btn.dataset.playUrl;if(!url)return;if(playlistBtn===btn){stopPlaylist();return}stopPlaylist();playlistAudio=new Audio(url);playlistAudio.dataset.url=url;playlistBtn=btn;btn.classList.add("is-playing");btn.textContent="❚❚";btn.setAttribute("aria-label","Stop preview");playlistAudio.addEventListener("ended",stopPlaylist);playlistAudio.play().catch(()=>{stopPlaylist();$("#globalMessage").textContent="Preview could not play. Check the preview/download URL."})}
function localAdminDate(){return jakartaToday().iso}
function freebieRow(item){
 const data=item||{},categoryOptions=freebieCategories.map(x=>'<option value="'+x.id+'" '+(data.category===x.id?'selected':'')+'>'+x.name+'</option>').join("");
 const artistOptions=freebieArtists.map(x=>'<option value="'+esc(x.id)+'" '+((data.artist||"Perivelle Studio")===x.id?'selected':'')+'>'+esc(x.name)+'</option>').join("");
 const id=esc(data.id||("freebie_"+Date.now()+"_"+Math.random().toString(36).slice(2,7)));
 const st=freebieState(data);
 return '<article class="freebie-entry is-collapsed" data-freebie-id="'+id+'">'+
  '<div class="freebie-entry-head"><span class="playlist-index" data-playlist-index></span><span class="playlist-thumb" data-playlist-thumb aria-hidden="true"></span><span class="entry-meta"><strong>'+esc(data.title||"New free audio")+'</strong><span class="state-badge" data-freebie-state data-state="'+st[0]+'">'+st[1]+'</span><span class="pool-badge" data-freebie-pool hidden></span><small data-freebie-meta></small></span><div class="freebie-entry-controls"><button type="button" class="btn alt playlist-play" data-playlist-play aria-label="Play preview" title="Play preview">▶</button><button type="button" class="btn alt" data-remove-freebie aria-label="Remove freebie" title="Remove">×</button><button type="button" class="btn alt freebie-collapse" data-toggle-freebie aria-expanded="false" aria-label="Expand" title="Expand"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5"/></svg></button></div></div>'+
  '<div class="freebie-admin-grid">'+
   '<label>Release title<input data-freebie-title maxlength="100" required value="'+esc(data.title||"")+'" placeholder="e.g. Starlit Café — Cozy BGM"></label>'+
   '<label>Audio type<select data-freebie-category required>'+categoryOptions+'</select></label>'+
   '<label>Artist / producer<select data-freebie-artist required>'+artistOptions+'</select></label>'+
   '<label>Release date<input data-freebie-date type="date" required value="'+esc(data.release_date||localAdminDate())+'"></label>'+
   '<label class="freebie-admin-wide">Short description<textarea data-freebie-description rows="2" maxlength="420" placeholder="Describe the mood, use case, and sound...">'+esc(data.description||"")+'</textarea></label>'+
   '<label class="freebie-upload-box freebie-admin-wide" data-freebie-dropzone><input class="freebie-upload-input" data-freebie-file type="file" accept=".mp3,audio/mpeg"><span class="freebie-upload-icon" aria-hidden="true">♫</span><span class="freebie-upload-copy"><strong>Drop your MP3 here</strong><span>Or click to browse · MP3 only · Up to 50 MB</span></span><span class="freebie-upload-action">Choose file</span></label>'+
  '<div class="freebie-upload-feedback freebie-admin-wide" aria-live="polite"><div class="freebie-upload-status" data-freebie-upload-status data-state="idle">Upload your audio to auto-fill the preview and download links.</div><div class="freebie-upload-progress" data-freebie-upload-progress><span data-freebie-upload-bar></span></div></div>'+
   '<label class="freebie-admin-wide">Direct download file URL *<input data-freebie-download type="url" required value="'+esc(data.download_url||"")+'" placeholder="https://your-storage.com/freebies/track.wav"></label>'+
   '<label>Preview MP3 URL (optional — falls back to download file)<input data-freebie-preview type="url" value="'+esc(data.preview_url||"")+'" placeholder="https://.../preview.mp3"></label>'+
   '<div class="freebie-cover-field" data-advanced-wrap><label>Cover image URL (optional)<input data-freebie-cover type="url" value="'+esc(data.cover_url||"")+'" placeholder="https://.../cover.webp"></label><span class="freebie-cover-actions"><label class="btn alt freebie-cover-upload">Upload cover<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" data-freebie-cover-file></label><small class="freebie-cover-status" data-freebie-cover-status>JPG, PNG, WebP or AVIF · max 10 MB</small></span></div>'+
   '<label class="freebie-admin-wide">Usage notes (optional)<textarea data-freebie-usage rows="2" maxlength="700" placeholder="Set the usage terms you want clients to see before using this audio.">'+esc(data.usage_note||"")+'</textarea></label>'+
  '</div>'+
  '<label class="freebie-publish"><input type="checkbox" data-freebie-published '+(data.published===true?"checked":"")+'> Publish this release on the public Freebies page<small>Future release date = scheduled: visitors see it as coming soon and the download stays locked until that date, but the preview can already play and it already enters the bottom player pool before the release date. Published Freebies with audio play in the bottom player pool. Unchecked = draft, hidden from visitors and not in the pool.</small></label>'+
 '</article>';
}
function renderFreebies(){
 const saved=Array.isArray(settings.freebies)?settings.freebies:defaultFreebies;
 window.__pvFreebiesSaved=saved;
 $("#freebieRows").innerHTML=saved.length?saved.map(freebieRow).join(""):'<div class="empty">No free audio releases yet. Add your first weekly drop.</div>';
 syncFreebieChrome(true);
}
$("#addFreebie").addEventListener("click",()=>{
 const empty=$("#freebieRows .empty");if(empty)empty.remove();
 if(document.querySelectorAll(".freebie-entry").length>=100){$("#globalMessage").textContent="Freebies supports up to 100 releases.";return}
 $("#freebieRows").insertAdjacentHTML("beforeend",freebieRow({release_date:localAdminDate(),published:false}));
 const added=$("#freebieRows .freebie-entry:last-child");if(added){added.classList.remove("is-collapsed");const t=added.querySelector("[data-toggle-freebie]");if(t){t.classList.add("is-open");t.setAttribute("aria-expanded","true");t.setAttribute("aria-label","Minimize");t.title="Minimize"}added.querySelector("[data-freebie-title]")?.focus()}
 syncFreebieChrome(false);
});
$("#freebieRows").addEventListener("click",async event=>{
 const play=event.target.closest("[data-playlist-play]");if(play){togglePlaylist(play);return}
 const toggle=event.target.closest("[data-toggle-freebie]");
 if(toggle){
  const entry=toggle.closest(".freebie-entry"),collapsed=entry.classList.toggle("is-collapsed");
  toggle.classList.toggle("is-open",!collapsed);
  toggle.setAttribute("aria-label",collapsed?"Expand":"Minimize");
  toggle.setAttribute("title",collapsed?"Expand":"Minimize");
  toggle.setAttribute("aria-expanded",String(!collapsed));
  return;
 }
 const remove=event.target.closest("[data-remove-freebie]");
 if(remove){
  const entry=remove.closest(".freebie-entry");
  const title=entry.querySelector("[data-freebie-title]")?.value.trim()||"this release";
  if(!window.confirm('Remove "'+title+'" from the Freebies list? Saved files will be deleted after Save freebies. An uploaded but unsaved file will be deleted now.'))return;
  const uploadPath=entry.dataset.uploadPath;
  if(uploadPath){
   try{
    const cleanup=await fetch("/api/admin-upload",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({path:uploadPath})});
    const result=await cleanup.json().catch(()=>({}));
    if(!cleanup.ok||result.ok===false)showToast(result.message||"The unused upload could not be deleted from Storage.");
   }catch{showToast("Could not reach Storage cleanup. The uploaded file may remain in Storage.");}
  }
  entry.remove();
  syncFreebieChrome(false);
 }
});
function setFreebieUploadState(row,message,state="idle",progress=null){
 const status=row.querySelector("[data-freebie-upload-status]");
 const track=row.querySelector("[data-freebie-upload-progress]");
 const bar=row.querySelector("[data-freebie-upload-bar]");
 const drop=row.querySelector("[data-freebie-dropzone]");
 if(status){status.textContent=message;status.dataset.state=state}
 if(track)track.classList.toggle("is-visible",progress!==null);
 if(bar&&progress!==null)bar.style.width=Math.max(0,Math.min(100,progress))+"%";
 if(drop){drop.classList.toggle("is-uploading",state==="uploading");drop.classList.toggle("is-dragover",false)}
}
function putFreebieFile(uploadUrl,file,onProgress){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.open("PUT",uploadUrl,true);
  xhr.setRequestHeader("Content-Type","audio/mpeg");
  xhr.upload.addEventListener("progress",event=>{
   if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100));
  });
  xhr.addEventListener("load",()=>{
   if(xhr.status>=200&&xhr.status<300)resolve();
   else reject(new Error("Storage upload failed ("+xhr.status+"). "+(xhr.responseText||"Please check the Storage bucket settings.")));
  });
  xhr.addEventListener("error",()=>reject(new Error("Network error while uploading. Please check your connection and try again.")));
  xhr.addEventListener("abort",()=>reject(new Error("Upload cancelled.")));
  xhr.send(file);
 });
}
async function uploadFreebieFile(row,file){
 if(!row||!file)return;
 const maxBytes=50*1024*1024;
 if(!/\.mp3$/i.test(file.name)){
  setFreebieUploadState(row,"Please choose an MP3 file (.mp3).","error");return;
 }
 if(file.size<=0||file.size>maxBytes){
  setFreebieUploadState(row,"This file is empty or larger than 50 MB.","error");return;
 }
 if(row.dataset.uploading==="true")return;
 const category=row.querySelector("[data-freebie-category]")?.value||"bgm";
 const remove=row.querySelector("[data-remove-freebie]");
 row.dataset.uploading="true";
 if(remove)remove.disabled=true;
 setFreebieUploadState(row,"Preparing a secure upload…","uploading",0);
 try{
  const response=await fetch("/api/admin-upload",{
   method:"POST",credentials:"same-origin",
   headers:{"Content-Type":"application/json"},
   body:JSON.stringify({fileName:file.name,fileSize:file.size,category})
  });
  const signed=await response.json().catch(()=>({}));
  if(!response.ok||signed.ok===false)throw new Error(signed.message||"Could not prepare the upload.");
  if(!signed.uploadUrl||!signed.publicUrl)throw new Error("The upload server returned an incomplete response.");
  setFreebieUploadState(row,"Uploading "+file.name+" · 0%","uploading",0);
  await putFreebieFile(signed.uploadUrl,file,percent=>{
   setFreebieUploadState(row,"Uploading "+file.name+" · "+percent+"%","uploading",percent);
  });
  const downloadUrl=new URL(signed.publicUrl);
  downloadUrl.searchParams.set("download","");
  const download=row.querySelector("[data-freebie-download]");
  const preview=row.querySelector("[data-freebie-preview]");
  const title=row.querySelector("[data-freebie-title]");
  if(download)download.value=downloadUrl.href;
  if(preview)preview.value=signed.publicUrl;
  if(title&&!title.value.trim()){
   title.value=file.name.replace(/\.mp3$/i,"").replace(/[_-]+/g," ").trim();
   title.dispatchEvent(new Event("input",{bubbles:true}));
  }
  row.dataset.uploadPath=signed.path||"";
  setFreebieUploadState(row,"Upload complete. Preview and download URLs are filled in—click “Save freebies” to keep this release.","success",100);
  showToast("MP3 uploaded. Save Freebies to publish the release.");syncFreebieChrome(false);
 }catch(error){
  setFreebieUploadState(row,error.message||"Upload failed. Please try again.","error");
 }finally{
  delete row.dataset.uploading;
  if(remove)remove.disabled=false;
 }
}
$("#freebieRows").addEventListener("input",event=>{
 if(event.target.closest("[data-freebie-file]"))return;
 const title=event.target.closest("[data-freebie-title]");
 if(title){
  const entry=title.closest(".freebie-entry");
  const heading=entry&&entry.querySelector(".freebie-entry-head strong");
  if(heading)heading.textContent=title.value.trim()||"New free audio";
 }
 syncFreebieChrome(false);
});
$("#freebieRows").addEventListener("change",event=>{if(!event.target.closest("[data-freebie-file]"))syncFreebieChrome(false)});
$("#freebieSearch").addEventListener("input",()=>syncFreebieChrome(false));
$("#freebieCollapseAll").addEventListener("click",()=>{document.querySelectorAll(".freebie-entry").forEach(e=>{e.classList.add("is-collapsed");const t=e.querySelector("[data-toggle-freebie]");if(t){t.classList.remove("is-open");t.setAttribute("aria-expanded","false")}})});
$("#freebieExpandAll").addEventListener("click",()=>{document.querySelectorAll(".freebie-entry").forEach(e=>{e.classList.remove("is-collapsed");const t=e.querySelector("[data-toggle-freebie]");if(t){t.classList.add("is-open");t.setAttribute("aria-expanded","true")}})});

$("#freebieRows").addEventListener("change",async event=>{
 const coverInput=event.target.closest("[data-freebie-cover-file]");
 if(coverInput){
  const row=coverInput.closest(".freebie-entry"),file=coverInput.files&&coverInput.files[0];
  coverInput.value="";
  if(!row||!file)return;
  const status=row.querySelector("[data-freebie-cover-status]");
  if(status)status.textContent="Uploading cover…";
  try{
   const url=await uploadAdminImage(file,"portfolio");
   const cover=row.querySelector("[data-freebie-cover]");
   if(cover){cover.value=url;cover.dispatchEvent(new Event("input",{bubbles:true}))}
   if(status)status.textContent="Cover uploaded, not live yet — save all freebies.";
   showToast("Cover uploaded. Save all freebies to publish it.");
  }catch(error){if(status)status.textContent=error.message}
  syncFreebieChrome(false);
  return;
 }
 const input=event.target.closest("[data-freebie-file]");
 if(!input)return;
 const row=input.closest(".freebie-entry"),file=input.files&&input.files[0];
 if(file)uploadFreebieFile(row,file);
 input.value="";
});
$("#freebieRows").addEventListener("dragover",event=>{
 const drop=event.target.closest("[data-freebie-dropzone]");
 if(!drop)return;
 event.preventDefault();drop.classList.add("is-dragover");
});
$("#freebieRows").addEventListener("dragleave",event=>{
 const drop=event.target.closest("[data-freebie-dropzone]");
 if(drop&&!drop.contains(event.relatedTarget))drop.classList.remove("is-dragover");
});
$("#freebieRows").addEventListener("drop",event=>{
 const drop=event.target.closest("[data-freebie-dropzone]");
 if(!drop)return;
 event.preventDefault();drop.classList.remove("is-dragover");
 const file=event.dataTransfer&&event.dataTransfer.files&&event.dataTransfer.files[0];
 if(file)uploadFreebieFile(drop.closest(".freebie-entry"),file);
});
$("#saveFreebies").addEventListener("click",async()=>{
 const rows=[...document.querySelectorAll(".freebie-entry")];
 if(rows.some(row=>row.dataset.uploading==="true")){$("#globalMessage").textContent="Please wait for every MP3 upload to finish before saving.";return;}
 const items=[];
 for(const row of rows){
  const title=row.querySelector("[data-freebie-title]");
  const date=row.querySelector("[data-freebie-date]");
  const download=row.querySelector("[data-freebie-download]");
  if(!title.checkValidity()||!date.checkValidity()||!download.checkValidity()){row.classList.remove("is-collapsed");const t=row.querySelector("[data-toggle-freebie]");if(t){t.classList.add("is-open");t.setAttribute("aria-expanded","true")}row.scrollIntoView({block:"center"});title.reportValidity()||date.reportValidity()||download.reportValidity();return}
  const data={
   id:row.dataset.freebieId,
   title:title.value.trim(),
   category:row.querySelector("[data-freebie-category]").value,
   artist:row.querySelector("[data-freebie-artist]").value,
   release_date:date.value,
   description:row.querySelector("[data-freebie-description]").value.trim(),
   download_url:download.value.trim(),
   preview_url:row.querySelector("[data-freebie-preview]").value.trim(),
   cover_url:row.querySelector("[data-freebie-cover]").value.trim(),
   usage_note:row.querySelector("[data-freebie-usage]").value.trim(),
   published:row.querySelector("[data-freebie-published]").checked
  };
  if(!data.title||!data.download_url||!data.release_date){
   $("#globalMessage").textContent="Each freebie needs a title, release date, and direct download URL.";
   return;
  }
  items.push(data);
 }
 try{await saveSetting("freebies",items);renderFreebies();renderPoolPanel(false);renderOverview()}
 catch(error){$("#globalMessage").textContent=error.message}
});
function readAudioTracks(){
 return [...document.querySelectorAll(".audio-track-row")].map(row=>({
  title:row.querySelector("[data-audio-title]").value.trim(),
  artist:row.querySelector("[data-audio-artist]").value.trim(),
  src:row.querySelector("[data-audio-src]").value.trim(),
  cover:row.querySelector("[data-audio-cover]").value.trim(),
  normalizationGain:Number(row.querySelector("[data-audio-gain]")?.value)||1,
  loop:row.querySelector("[data-audio-loop]").checked
 })).filter(track=>track.title||track.artist||track.src||track.cover);
}
function renderAudioTracks(keepDirty){
 const saved=settings.audio_player||{};$("#audioPlayerEnabled").checked=saved.enabled!==false;
 const tracks=Array.isArray(saved.tracks)?saved.tracks:[];
 $("#audioTrackRows").innerHTML=tracks.length?tracks.map((track,index)=>'<article class="audio-track-row is-collapsed" data-audio-row><div class="audio-track-head"><span class="playlist-index" data-playlist-index>'+(index+1)+'</span><span class="playlist-thumb" data-playlist-thumb aria-hidden="true"></span><span class="entry-meta"><strong data-audio-head-title>'+esc(track.title||("Track "+(index+1)))+'</strong><span class="state-badge" data-audio-state></span><small class="gain-note" data-audio-gain-note></small></span><span class="audio-head-controls"><button type="button" class="btn alt playlist-play" data-playlist-play aria-label="Play preview" title="Play preview">▶</button><button class="btn alt audio-remove" type="button" data-remove-audio-track="'+index+'">Remove</button><button type="button" class="btn alt audio-collapse" data-toggle-audio aria-expanded="false" aria-label="Expand track" title="Expand"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5"/></svg></button></span></div><div class="settings-grid"><div><label for="audio-title-'+index+'">Track title</label><input id="audio-title-'+index+'" data-audio-title value="'+esc(track.title||"")+'" maxlength="80" placeholder="e.g. Twilight Frequency"></div><div><label for="audio-artist-'+index+'">Artist / credit</label><input id="audio-artist-'+index+'" data-audio-artist value="'+esc(track.artist||"")+'" maxlength="80" placeholder="Perivelle Studio"></div><div class="wide"><label>Audio file *</label><label class="audio-player-dropzone" data-audio-dropzone><input data-audio-file type="file" accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a"><span class="audio-player-drop-icon">♫</span><span class="audio-player-drop-copy"><strong data-audio-file-name>'+(track.src?'Audio file already attached':'Drop an audio file here')+'</strong><small data-audio-upload-status>'+(track.src?'You can replace it by dropping another file or browsing.':'MP3, WAV, OGG, or M4A · Up to 50 MB')+'</small></span><span class="audio-player-browse">Browse files</span></label><input data-audio-src type="hidden" value="'+esc(track.src||"")+'"><input data-audio-gain type="hidden" value="'+esc(Number.isFinite(Number(track.normalizationGain))?track.normalizationGain:"")+'"><div class="audio-player-progress" data-audio-progress><span data-audio-progress-bar></span></div></div><div class="wide"><label for="audio-cover-'+index+'">Cover image URL (optional)</label><input id="audio-cover-'+index+'" data-audio-cover value="'+esc(track.cover||"")+'" type="url" placeholder="https://cdn.example.com/images/cover.webp"></div><div class="wide" data-audio-preview-wrap>'+(track.src?'<audio class="audio-player-preview" controls preload="none" src="'+esc(track.src)+'"></audio>':'')+'</div></div><label class="audio-loop"><input data-audio-loop type="checkbox" '+(track.loop!==false?"checked":"")+'> Loop this track<small>Only repeats when the player has exactly 1 track. With multiple tracks the player advances to the next track instead, whatever this box says.</small></label></article>').join(""):'<div class="empty audio-empty">No old tracks. The bottom player pool above comes from Works (BGM) and Freebies.</div>';
 syncAudioChrome(!keepDirty);
 if(tracks.length)analyseExistingAudioRows();
}
async function analyseExistingAudioRows(){
 const rows=[...document.querySelectorAll(".audio-track-row")];
 for(const row of rows){
  const gainField=row.querySelector("[data-audio-gain]"),src=row.querySelector("[data-audio-src]")?.value.trim();
  if(!gainField||gainField.value!==""||!src)continue;
  const status=row.querySelector("[data-audio-upload-status]");
  try{
   if(status)status.textContent="Analysing existing track loudness…";
   const response=await fetch(src,{mode:"cors",credentials:"omit"});
   if(!response.ok)throw new Error("Audio file could not be fetched");
   gainField.value=String(await estimateTrackGain(await response.blob()));
   if(status)status.textContent="Loudness analysis ready · Save bottom player to apply";
   syncAudioChrome(false);
  }catch(error){if(status)status.textContent="Could not analyse this external file · Original playback level retained"}
 }
}
async function estimateTrackGain(file){
 const AudioCtor=window.AudioContext||window.webkitAudioContext;if(!AudioCtor)return 1;
 const context=new AudioCtor();
 try{
  const decoded=await context.decodeAudioData(await file.arrayBuffer());
  let sumSquares=0,sampleCount=0,peak=0;
  for(let channel=0;channel<decoded.numberOfChannels;channel++){
   const data=decoded.getChannelData(channel);let mean=0;
   for(let n=0;n<data.length;n++)mean+=data[n];mean/=Math.max(1,data.length);
   for(let n=0;n<data.length;n++){const sample=data[n]-mean;sumSquares+=sample*sample;sampleCount++;peak=Math.max(peak,Math.abs(sample))}
  }
  const rms=Math.sqrt(sumSquares/Math.max(1,sampleCount));
  if(!Number.isFinite(rms)||rms<.00001||peak<.00001)return 1;
  return Math.max(.25,Math.min(2.5,Math.pow(10,-18/20)/rms,Math.pow(10,-1/20)/peak));
 }finally{await context.close().catch(()=>{})}
}
function putAudioPlayerFile(uploadUrl,file,onProgress){return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open("PUT",uploadUrl,true);xhr.setRequestHeader("Content-Type",file.type);xhr.upload.addEventListener("progress",event=>{if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100))});xhr.addEventListener("load",()=>xhr.status>=200&&xhr.status<300?resolve():reject(new Error("Storage upload failed ("+xhr.status+"). Please try again.")));xhr.addEventListener("error",()=>reject(new Error("Network error while uploading. Check your connection and try again.")));xhr.addEventListener("abort",()=>reject(new Error("Upload cancelled.")));xhr.send(file)})}
async function uploadAudioPlayerFile(row,file){
 const allowed={".mp3":["audio/mpeg","audio/mp3"],".wav":["audio/wav","audio/x-wav"],".ogg":["audio/ogg","application/ogg"],".m4a":["audio/mp4","audio/x-m4a","audio/m4a"]};
 const extension="."+String(file.name||"").split(".").pop().toLowerCase(),types=allowed[extension];
 if(!types||!types.includes(String(file.type||"").toLowerCase())){row.querySelector("[data-audio-upload-status]").textContent="Use a valid MP3, WAV, OGG, or M4A audio file.";return}
 if(!file.size||file.size>50*1024*1024){row.querySelector("[data-audio-upload-status]").textContent="File must be between 1 byte and 50 MB.";return}
 if(row.dataset.uploading==="true")return;
 row.dataset.uploading="true";const drop=row.querySelector("[data-audio-dropzone]"),status=row.querySelector("[data-audio-upload-status]"),bar=row.querySelector("[data-audio-progress-bar]"),progress=row.querySelector("[data-audio-progress]");
 drop.classList.add("is-uploading");progress.classList.add("is-visible");bar.style.width="0%";status.textContent="Analysing loudness…";
 try{
  const normalizationGain=await estimateTrackGain(file);
  const gainField=row.querySelector("[data-audio-gain]");if(gainField)gainField.value=String(normalizationGain);
  const signed=await api("/api/admin-upload",{method:"POST",body:JSON.stringify({assetType:"audio-player",fileName:file.name,fileSize:file.size,mimeType:file.type})});
  if(!signed.uploadUrl||!signed.publicUrl)throw new Error("The upload server returned an incomplete response.");
  status.textContent="Uploading "+file.name+" · 0%";
  await putAudioPlayerFile(signed.uploadUrl,file,percent=>{bar.style.width=percent+"%";status.textContent="Uploading "+file.name+" · "+percent+"%"});
  row.querySelector("[data-audio-src]").value=signed.publicUrl;row.querySelector("[data-audio-file-name]").textContent=file.name;
  status.textContent="Upload complete · Click Save bottom player to keep this old track.";
  const preview=row.querySelector("[data-audio-preview-wrap]");preview.innerHTML="";const audio=document.createElement("audio");audio.className="audio-player-preview";audio.controls=true;audio.preload="none";audio.src=signed.publicUrl;preview.appendChild(audio);
  const title=row.querySelector("[data-audio-title]");if(title&&!title.value.trim())title.value=file.name.replace(/\.[^.]+$/,"").replace(/[_-]+/g," ").trim();
  showToast("Audio uploaded. Save the bottom player to keep this old track.");syncAudioChrome(false);
 }catch(error){status.textContent=error.message||"Upload failed. Please try again.";syncAudioChrome(false)}
 finally{delete row.dataset.uploading;drop.classList.remove("is-uploading")}
}
$("#audioTrackRows").addEventListener("change",event=>{const input=event.target.closest("[data-audio-file]");if(!input)return;const row=input.closest("[data-audio-row]"),file=input.files&&input.files[0];if(file)uploadAudioPlayerFile(row,file);input.value=""});
$("#audioTrackRows").addEventListener("dragover",event=>{const drop=event.target.closest("[data-audio-dropzone]");if(!drop)return;event.preventDefault();drop.classList.add("is-dragover")});
$("#audioTrackRows").addEventListener("dragleave",event=>{const drop=event.target.closest("[data-audio-dropzone]");if(drop&&!drop.contains(event.relatedTarget))drop.classList.remove("is-dragover")});
$("#audioTrackRows").addEventListener("drop",event=>{const drop=event.target.closest("[data-audio-dropzone]");if(!drop)return;event.preventDefault();drop.classList.remove("is-dragover");const file=event.dataTransfer&&event.dataTransfer.files&&event.dataTransfer.files[0];if(file)uploadAudioPlayerFile(drop.closest("[data-audio-row]"),file)});
$("#audioTrackRows").addEventListener("click",event=>{const play=event.target.closest("[data-playlist-play]");if(play){togglePlaylist(play);return}const toggle=event.target.closest("[data-toggle-audio]");if(toggle){const row=toggle.closest(".audio-track-row"),collapsed=row.classList.toggle("is-collapsed");toggle.classList.toggle("is-open",!collapsed);toggle.setAttribute("aria-expanded",String(!collapsed));toggle.setAttribute("aria-label",collapsed?"Expand track":"Minimize track");return}const button=event.target.closest("[data-remove-audio-track]");if(!button)return;const tracks=readAudioTracks();tracks.splice(Number(button.dataset.removeAudioTrack),1);settings.audio_player={enabled:$("#audioPlayerEnabled").checked,tracks};renderAudioTracks(true)});
$("#audioTrackRows").addEventListener("input",()=>syncAudioChrome(false));
$("#audioTrackRows").addEventListener("change",event=>{if(!event.target.closest("[data-audio-file]"))syncAudioChrome(false)});
$("#audioPlayerEnabled").addEventListener("change",()=>{syncAudioChrome(false);renderPoolPanel(false)});
$("#audioPanel").addEventListener("click",event=>{
 const workBtn=event.target.closest("[data-pool-edit-work]");
 if(workBtn){const i=Number(workBtn.dataset.poolEditWork);const w=(cmsSnapshot().works||[])[i];gotoCms("works",w?(w.title||w.work_id):"",i);return}
 const freeBtn=event.target.closest("[data-pool-edit-freebie]");
 if(freeBtn)gotoFreebieById(freeBtn.dataset.poolEditFreebie);
});
$("#audioSearch").addEventListener("input",()=>syncAudioChrome(false));
$("#audioCollapseAll").addEventListener("click",()=>{document.querySelectorAll(".audio-track-row").forEach(e=>{e.classList.add("is-collapsed");const t=e.querySelector("[data-toggle-audio]");if(t){t.classList.remove("is-open");t.setAttribute("aria-expanded","false")}})});
$("#audioExpandAll").addEventListener("click",()=>{document.querySelectorAll(".audio-track-row").forEach(e=>{e.classList.remove("is-collapsed");const t=e.querySelector("[data-toggle-audio]");if(t){t.classList.add("is-open");t.setAttribute("aria-expanded","true")}})});
$("#addAudioTrack").addEventListener("click",()=>{const tracks=readAudioTracks();if(tracks.length>=12){$("#globalMessage").textContent="The player supports up to 12 tracks.";return}tracks.push({title:"",artist:"",src:"",cover:"",loop:true});settings.audio_player={enabled:$("#audioPlayerEnabled").checked,tracks};renderAudioTracks(true);const lastRow=$("#audioTrackRows .audio-track-row:last-child");if(lastRow){lastRow.classList.remove("is-collapsed");const t=lastRow.querySelector("[data-toggle-audio]");if(t){t.classList.add("is-open");t.setAttribute("aria-expanded","true");t.setAttribute("aria-label","Minimize track")}}const last=$("#audioTrackRows .audio-track-row:last-child [data-audio-title]");if(last)last.focus()});
$("#saveAudioPlayer").addEventListener("click",async()=>{const rows=[...document.querySelectorAll(".audio-track-row")];if(rows.some(row=>row.dataset.uploading==="true")){$("#globalMessage").textContent="Please wait for the audio upload to finish.";return}const tracks=readAudioTracks();if(tracks.some(track=>!track.title||!track.src)){const bad=rows.find(r=>!r.querySelector("[data-audio-title]").value.trim()||!r.querySelector("[data-audio-src]").value.trim());if(bad){bad.classList.remove("is-collapsed");bad.scrollIntoView({block:"center"})}$("#globalMessage").textContent="Each track needs a title and an uploaded audio file. Remove any empty track.";return}try{await saveSetting("audio_player",{enabled:$("#audioPlayerEnabled").checked,tracks});syncAudioChrome(true);renderPoolPanel(false)}catch(error){$("#globalMessage").textContent=error.message}});
let statusSnapshot="";
function statusFormValue(){return{status:$("#commissionAvailability").value,batch:$("#commissionBatch").value.trim(),slots:$("#commissionSlots").value.trim()}}
function syncStatusPreview(){const v=statusFormValue();$("#pvAvailability").textContent=v.status||"Status update soon";$("#pvBatch").textContent=v.batch||"Batch details will appear here";$("#pvSlots").textContent=v.slots||"Check back for available slots";$("#statusPreview").dataset.status=(v.status||"").toLowerCase();const dirty=JSON.stringify(v)!==statusSnapshot,d=$("#statusDirty");d.textContent=dirty?"Unsaved changes — preview only, not live yet":"No unsaved changes";d.classList.toggle("is-dirty",dirty)}
function renderCommissionStatus(){const x=settings.commission_status||{};$("#commissionAvailability").value=x.status||"Open";$("#commissionBatch").value=x.batch||"";$("#commissionSlots").value=x.slots||"";statusSnapshot=JSON.stringify(statusFormValue());syncStatusPreview()}
["commissionAvailability","commissionBatch","commissionSlots"].forEach(id=>{$("#"+id).addEventListener("input",syncStatusPreview);$("#"+id).addEventListener("change",syncStatusPreview)});
$("#saveCommissionStatus").addEventListener("click",async()=>{try{await saveSetting("commission_status",statusFormValue());statusSnapshot=JSON.stringify(statusFormValue());syncStatusPreview();renderOverview()}catch(e){$("#globalMessage").textContent=e.message}});
/* ---- Site identity (Phase 1+2): text + icon/logo, hero fixed ---- */
const IDENTITY_TEXT=[
 ["Brand",[["brand_name","Brand name",40,"PERIVELLE"],["slogan","Slogan",60,"ETHEREAL SOUND EXPERIENCE"],["footer_tagline","Footer tagline",140,"PERIVELLE STUDIO: Original audio for creators and the worlds they bring to life."],["copyright_name","Copyright name",60,"Perivelle Studio"],["gate_kick","Welcome gate kicker",60,"PERIVELLE STUDIO"],["gate_sub","Welcome gate subtext",200,"One page, one session, a record you can read and listen to at the same time. Press play to enter with sound."]]],
 ["Headings (text + italic accent)",[["heading_gate","Gate heading",80,"Step inside"],["heading_gate_em","Gate accent",60,"the session."],["heading_selected","Selected heading",80,"The frames we"],["heading_selected_em","Selected accent",60,"chose to show."],["heading_services_glance","Services glance heading",80,"The offer,"],["heading_services_glance_em","Services glance accent",60,"at a glance."],["heading_faq_preview","FAQ preview heading",80,"A few things you"],["heading_faq_preview_em","FAQ preview accent",60,"might wonder."],["heading_works","Works heading",80,"Every world has a"],["heading_works_em","Works accent",60,"soundtrack."],["heading_services","Services heading",80,"Pick a sound."],["heading_services_em","Services accent",60,"We'll make it yours."],["heading_studio","Studio heading",80,"Small team."],["heading_studio_em","Studio accent",60,"Big sound."],["heading_commission","Commission heading",80,"Let's create something"],["heading_commission_em","Commission accent",60,"made for your world."],["heading_track","Track heading",80,"Every step,"],["heading_track_em","Track accent",60,"beautifully in view."],["heading_freebies","Freebies heading",80,"Little sounds."],["heading_freebies_em","Freebies accent",60,"Free to use."],["heading_faq","FAQ heading",80,"Before you"],["heading_faq_em","FAQ accent",60,"choose."],["heading_license","License heading",80,"Usage rights,"],["heading_license_em","License accent",60,"clearly defined."]]],
 ["Ledes",[["lede_services_glance","Services glance lede",200,"A compact index of what we make."],["lede_works","Works lede",200,"Explore original music and custom audio crafted to bring each creator's identity, atmosphere, and story to life."],["lede_services","Services lede",200,"Scroll through the stack, every card carries its deliverables, its starting price, and the way in."],["lede_studio","Studio lede",200,"Three producers, one row, equal weight."],["lede_commission","Commission lede",200,"Tell us what you have in mind."],["lede_track","Track lede",200,"Enter the Request ID from your confirmation message to check the latest progress of your commission."],["lede_freebies","Freebies lede",200,"Free sounds are singles, round, small, and playable."],["lede_faq","FAQ lede",200,"No silly questions, only unasked ones."],["lede_license","License lede",200,"What you may do with the music, and what we deliver, spelled out before you order."]]],
 ["CTA band",[["cta_kicker","CTA kicker",40,"LAST TRACK · YOUR WORLD"],["cta_heading","CTA heading",80,"Your world is waiting for its"],["cta_heading_em","CTA accent",60,"sound."],["cta_sub","CTA subtext",140,"Music, sound design, and more, made for your world."],["cta_button","CTA button",30,"Make a Request"]]]
];
const IDENTITY_IMAGES=[
 ["brand_icon_url","Brand icon (navbar + player)","pfp.webp",512*1024,["image/png","image/webp","image/jpeg","image/avif"],"Square, at least 512×512, max 512 KB."],
 ["logo_mark_url","Logo mark (footer / drawer / success)","logo-mark.webp",1024*1024,["image/png","image/webp","image/avif"],"Transparent PNG/WebP, max 1 MB."],
 ["gate_icon_url","Gate / empty-state icon","logo-icon.webp",1024*1024,["image/png","image/webp","image/avif"],"Transparent PNG/WebP, max 1 MB."],
 ["cta_mascot_url","CTA mascot","mascot.webp",1024*1024,["image/png","image/webp","image/avif"],"Transparent PNG/WebP, max 1 MB."],
 ["favicon_url","Favicon","pfp.webp",512*1024,["image/png","image/webp"],"Square, at least 512×512, max 512 KB. Browsers cache favicons hard; a change may take days to show."],
 ["apple_touch_url","Apple touch icon","apple-touch-icon.webp",256*1024,["image/png"],"180×180 PNG, not transparent, max 256 KB."]
];
function identityImageDims(file){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{URL.revokeObjectURL(url);resolve({w:img.naturalWidth,h:img.naturalHeight})};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Could not read that image."))};img.src=url})}
async function validateIdentityImage(file,slot){
 const spec=IDENTITY_IMAGES.find(x=>x[0]===slot);if(!spec)throw new Error("Unknown image slot.");
 if(!spec[4].includes(file.type))throw new Error("That format is not allowed here. "+spec[5]);
 if(file.size>spec[3])throw new Error("Image too large. "+spec[5]);
 const d=await identityImageDims(file);
 if(["brand_icon_url","favicon_url"].includes(slot)&&(d.w!==d.h||d.w<512))throw new Error("Use a square image at least 512×512.");
 if(slot==="apple_touch_url"&&(d.w!==180||d.h!==180))throw new Error("Use exactly 180×180.");
 return d;
}
const IDENTITY_WHERE={brand_name:"Navbar, footer and welcome gate",slogan:"Small line under the name in the navbar",footer_tagline:"Description in the footer",copyright_name:"Footer copyright line (year is automatic)",gate_kick:"Small line above the welcome heading",gate_sub:"Paragraph on the welcome gate",cta_kicker:"Small line above the bottom call-to-action",cta_sub:"Sentence under the call-to-action heading",cta_button:"Call-to-action button label"};
const IDENTITY_GROUPS=[["Brand & welcome","Name, slogan, footer and welcome gate"],["Section headings","Big title of each section, with its pink italic ending"],["Section descriptions","Sentence under each section heading"],["Bottom call-to-action","The panel above the footer"],["Icon & logo images","Upload a replacement, or reset to the current one"]];
let identitySnapshot={};
function identitySectionName(key){return key.replace(/^heading_/,"").replace(/_em$/,"").replace(/^lede_/,"").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}
function identityFieldHtml(key,label,max,def,saved,where,textarea){
 const v=saved[key]||"";
 return '<div class="idn-card" data-identity-card="'+key+'" data-search="'+esc((label+" "+where+" "+key.replace(/_/g," ")).toLowerCase())+'"><div class="idn-label-row"><label for="idn-'+key+'">'+esc(label)+'</label><button type="button" class="idn-clear" data-identity-clear="'+key+'"'+(v?"":" hidden")+'>Use default</button></div><p class="idn-where">'+esc(where)+'</p>'+(textarea?'<textarea id="idn-'+key+'" data-identity-field="'+key+'" maxlength="'+max+'" rows="2" placeholder="'+esc(def)+'">'+esc(v)+'</textarea>':'<input id="idn-'+key+'" data-identity-field="'+key+'" maxlength="'+max+'" placeholder="'+esc(def)+'" value="'+esc(v)+'">')+'<p class="idn-default"><b>Default:</b> '+esc(def)+'</p></div>';
}
function identityHeadingHtml(main,em,saved,where){
 const name=identitySectionName(main[0]);
 return '<div class="idn-card" data-identity-card="'+main[0]+'" data-search="'+esc((name+" heading title "+where).toLowerCase())+'"><div class="idn-label-row"><label>'+esc(name)+' heading</label></div><p class="idn-where">'+esc(where)+'</p><p class="idn-preview" data-identity-heading-preview="'+main[0]+'"></p><div class="idn-pair"><div><label for="idn-'+main[0]+'">Main text</label><input id="idn-'+main[0]+'" data-identity-field="'+main[0]+'" maxlength="'+main[2]+'" placeholder="'+esc(main[3])+'" value="'+esc(saved[main[0]]||"")+'"></div><div><label for="idn-'+em[0]+'">Pink italic ending</label><input id="idn-'+em[0]+'" data-identity-field="'+em[0]+'" maxlength="'+em[2]+'" placeholder="'+esc(em[3])+'" value="'+esc(saved[em[0]]||"")+'"></div></div><p class="idn-default"><b>Default:</b> '+esc(main[3])+' <em>'+esc(em[3])+'</em> · empty keeps the default part</p></div>';
}
function renderIdentity(){
 const saved=settings.site_identity||{},wrap=$("#identityFields");if(!wrap)return;
 identitySnapshot={...saved};
 let html='<div class="idn-toolbar"><input type="search" id="identitySearch" placeholder="Search a field… e.g. slogan, works, favicon" aria-label="Search site identity fields"><div class="idn-chips">'+IDENTITY_GROUPS.map((g,i)=>'<button type="button" class="idn-chip" data-identity-jump="'+i+'">'+esc(g[0])+'</button>').join("")+'</div></div><p class="idn-note"><b>Empty field = current default stays.</b> Nothing changes on the website until you press Save.</p><div class="idn-empty" id="identityNoResults">No field matches that search.</div>';
 const groupHtml=(i,inner,extraClass)=>{
  const keys=[...inner.matchAll(/data-identity-field="([^"]+)"/g)].map(m=>m[1]);
  const custom=keys.filter(k=>saved[k]).length;
  return '<details class="idn-group" data-identity-group="'+i+'"'+(i===0?" open":"")+'><summary><span><span class="idn-group-title">'+esc(IDENTITY_GROUPS[i][0])+'</span><span class="idn-group-desc">'+esc(IDENTITY_GROUPS[i][1])+'</span></span><span class="idn-count'+(custom?"":" is-default")+'" data-identity-count="'+i+'">'+(custom?custom+" custom":"all default")+'</span><span class="idn-chev" aria-hidden="true">⌄</span></summary><div class="idn-grid '+(extraClass||"")+'">'+inner+'</div></details>';
 };
 // Brand
 html+=groupHtml(0,IDENTITY_TEXT[0][1].map(([key,label,max,def])=>identityFieldHtml(key,label,max,def,saved,IDENTITY_WHERE[key]||"",max>=140)).join(""));
 // Headings paired
 let heads="";const hf=IDENTITY_TEXT[1][1];
 for(let i=0;i<hf.length;i+=2)heads+=identityHeadingHtml(hf[i],hf[i+1],saved,"Big title at the top of the "+identitySectionName(hf[i][0])+" section");
 html+=groupHtml(1,heads);
 // Ledes
 html+=groupHtml(2,IDENTITY_TEXT[2][1].map(([key,label,max,def])=>identityFieldHtml(key,identitySectionName(key)+" description",max,def,saved,"Sentence under the "+identitySectionName(key)+" heading",true)).join(""));
 // CTA: kicker, heading pair, sub, button
 const cf=IDENTITY_TEXT[3][1];
 html+=groupHtml(3,identityFieldHtml(...cf[0],saved,IDENTITY_WHERE.cta_kicker,false)+identityHeadingHtml(cf[1],cf[2],saved,"Heading of the panel above the footer")+identityFieldHtml(...cf[3],saved,IDENTITY_WHERE.cta_sub,true)+identityFieldHtml(...cf[4],saved,IDENTITY_WHERE.cta_button,false));
 // Images
 let imgs="";
 for(const [key,label,def,, ,hint] of IDENTITY_IMAGES){
  const cur=saved[key]||"",where=label.includes("(")?label.slice(label.indexOf("(")+1,-1):({gate_icon_url:"welcome gate & empty states",cta_mascot_url:"bottom call-to-action panel",favicon_url:"browser tab icon",apple_touch_url:"home-screen icon on iPhone/iPad"}[key]||"");
  const name=label.replace(/\s*\(.*\)$/,"");
  imgs+='<div class="idn-card idn-slot" data-identity-card="'+key+'" data-search="'+esc((label+" image icon logo upload").toLowerCase())+'"><div class="idn-slot-preview"><img data-identity-preview="'+key+'" src="'+esc(cur||def)+'" alt=""><span class="idn-badge'+(cur?"":" is-default")+'" data-identity-badge="'+key+'">'+(cur?"Custom":"Default")+'</span></div><label for="idn-'+key+'">'+esc(name)+'</label><p class="idn-where">'+esc(where?("Shows in: "+where+". "):"")+esc(hint)+'</p><div class="idn-slot-actions"><label class="idn-upload" for="idn-file-'+key+'">Upload image</label><input class="hidden" type="file" id="idn-file-'+key+'" data-identity-file="'+key+'" accept="image/png,image/webp,image/jpeg,image/avif"><button type="button" class="btn alt" data-identity-reset="'+key+'">Reset to default</button></div><details class="idn-url"><summary>Paste an image URL instead</summary><input id="idn-'+key+'" data-identity-field="'+key+'" type="url" placeholder="https://… (empty = default '+esc(def)+')" value="'+esc(cur)+'"></details></div>';
 }
 html+=groupHtml(4,imgs,"idn-images");
 html+='<div id="identitySaveBar"><span id="identityDirty" role="status">No unsaved changes</span><button type="button" class="btn alt" id="identityDiscard" disabled>Discard changes</button><button type="button" class="btn" id="saveIdentity">Save site identity</button></div>';
 wrap.innerHTML=html;
 const updatePreview=()=>{
  wrap.querySelectorAll("[data-identity-heading-preview]").forEach(prev=>{
   const key=prev.dataset.identityHeadingPreview;
   const mainF=wrap.querySelector('[data-identity-field="'+key+'"]'),emF=wrap.querySelector('[data-identity-field="'+key+'_em"]');
   prev.textContent=(mainF.value.trim()||mainF.placeholder)+" ";
   const em=document.createElement("em");em.textContent=emF.value.trim()||emF.placeholder;prev.appendChild(em);
  });
 };
 const updateState=()=>{
  updatePreview();
  let dirty=0;
  wrap.querySelectorAll("[data-identity-field]").forEach(f=>{
   const changed=f.value.trim()!==(identitySnapshot[f.dataset.identityField]||"");
   if(changed)dirty++;
   const clear=wrap.querySelector('[data-identity-clear="'+f.dataset.identityField+'"]');
   if(clear)clear.hidden=!f.value.trim();
   const badge=wrap.querySelector('[data-identity-badge="'+f.dataset.identityField+'"]');
   if(badge){const custom=!!f.value.trim();badge.textContent=custom?"Custom":"Default";badge.classList.toggle("is-default",!custom)}
  });
  wrap.querySelectorAll("[data-identity-group]").forEach(g=>{
   const keys=[...g.querySelectorAll("[data-identity-field]")].map(f=>f.dataset.identityField);
   const custom=keys.filter(k=>wrap.querySelector('[data-identity-field="'+k+'"]').value.trim()).length;
   const badge=g.querySelector("[data-identity-count]");
   badge.textContent=custom?custom+" custom":"all default";badge.classList.toggle("is-default",!custom);
  });
  const d=$("#identityDirty");
  d.textContent=dirty?("Unsaved changes ("+dirty+") — not live yet"):"No unsaved changes";
  d.classList.toggle("is-dirty",!!dirty);
  $("#identityDiscard").disabled=!dirty;
 };
 wrap.addEventListener("input",updateState);
 wrap.querySelectorAll("[data-identity-clear]").forEach(btn=>btn.addEventListener("click",()=>{
  const f=wrap.querySelector('[data-identity-field="'+btn.dataset.identityClear+'"]');f.value="";updateState();f.focus();
 }));
 wrap.querySelectorAll("[data-identity-jump]").forEach(btn=>btn.addEventListener("click",()=>{
  const g=wrap.querySelector('[data-identity-group="'+btn.dataset.identityJump+'"]');g.open=true;g.scrollIntoView({behavior:"smooth",block:"start"});
 }));
 $("#identitySearch").addEventListener("input",e=>{
  const q=e.target.value.trim().toLowerCase();let any=false;
  wrap.querySelectorAll("[data-identity-group]").forEach((g,i)=>{
   let groupAny=false;
   g.querySelectorAll("[data-identity-card]").forEach(card=>{
    const hit=!q||card.dataset.search.includes(q);
    card.style.display=hit?"":"none";if(hit)groupAny=true;
   });
   g.style.display=groupAny?"":"none";
   if(q&&groupAny)g.open=true;
   if(!q)g.open=i===0;
   if(groupAny)any=true;
  });
  $("#identityNoResults").style.display=any?"none":"block";
 });
 $("#identityDiscard").addEventListener("click",()=>{renderIdentity();$("#globalMessage").textContent="Site identity changes discarded."});
 wrap.querySelectorAll("[data-identity-file]").forEach(input=>input.addEventListener("change",async()=>{
  const key=input.dataset.identityFile,file=input.files&&input.files[0];if(!file)return;
  try{await validateIdentityImage(file,key);$("#globalMessage").textContent="Uploading image…";
   const url=await uploadAdminImage(file,"identity",key);
   const field=wrap.querySelector('[data-identity-field="'+key+'"]');field.value=url;
   wrap.querySelector('[data-identity-preview="'+key+'"]').src=url;updateState();
   $("#globalMessage").textContent="Image uploaded. Press Save site identity to publish it.";
  }catch(e){$("#globalMessage").textContent=e.message}finally{input.value=""}
 }));
 wrap.querySelectorAll("[data-identity-reset]").forEach(btn=>btn.addEventListener("click",()=>{
  const key=btn.dataset.identityReset,spec=IDENTITY_IMAGES.find(x=>x[0]===key);
  wrap.querySelector('[data-identity-field="'+key+'"]').value="";
  wrap.querySelector('[data-identity-preview="'+key+'"]').src=spec[2];updateState();
 }));
 wrap.querySelectorAll('[data-identity-field$="_url"]').forEach(field=>field.addEventListener("change",()=>{
  const key=field.dataset.identityField,spec=IDENTITY_IMAGES.find(x=>x[0]===key),v=field.value.trim();
  if(v&&!/^https:\/\//i.test(v)){$("#globalMessage").textContent="Identity image URLs must use HTTPS.";return}
  wrap.querySelector('[data-identity-preview="'+key+'"]').src=v||spec[2];updateState();
 }));
 $("#saveIdentity").addEventListener("click",async()=>{
  const value={};
  document.querySelectorAll("[data-identity-field]").forEach(f=>{const v=f.value.trim();if(v)value[f.dataset.identityField]=v});
  for(const [key] of IDENTITY_IMAGES)if(value[key]&&!/^https:\/\//i.test(value[key])){$("#globalMessage").textContent="Identity image URLs must use HTTPS.";return}
  try{await saveSetting("site_identity",value);renderIdentity()}catch(e){$("#globalMessage").textContent=e.message}
 });
 updateState();
}
function customLinkRow(item={}){
 const row=document.createElement("div");row.className="custom-link-row";
 row.innerHTML='<label>Label<input data-custom-label maxlength="40" placeholder="e.g. Instagram" value="'+esc(item.label||"")+'"></label><label>HTTPS URL<input data-custom-url maxlength="1000" placeholder="https://..." value="'+esc(item.url||"")+'"></label><div class="custom-link-controls"><button type="button" class="btn alt" data-custom-up aria-label="Move link up" title="Move up">↑</button><button type="button" class="btn alt" data-custom-down aria-label="Move link down" title="Move down">↓</button><button type="button" class="btn alt" data-custom-remove aria-label="Remove link" title="Remove">×</button></div>';
 return row;
}
let linksSnapshot="";
function linksFormValue(){return{discord:$("#discordLink").value.trim(),portfolio:$("#portfolioLink").value.trim(),youtube:$("#youtubeLink").value.trim(),vgen:$("#vgenLink").value.trim(),email:$("#emailLink").value.trim(),twitter:$("#twitterLink").value.trim(),custom_links:[...document.querySelectorAll(".custom-link-row")].map(row=>({label:row.querySelector("[data-custom-label]").value.trim(),url:row.querySelector("[data-custom-url]").value.trim()}))}}
function syncLinksDirty(){const dirty=JSON.stringify(linksFormValue())!==linksSnapshot,d=$("#linksDirty");if(!d)return;d.textContent=dirty?"Unsaved changes — not live yet":"No unsaved changes";d.classList.toggle("is-dirty",dirty)}
function refreshCustomLinks(){
 const rows=[...document.querySelectorAll(".custom-link-row")];
 $("#customLinksEmpty").hidden=rows.length>0;
 const count=$("#customLinksCount");if(count)count.textContent=rows.length+" / 12";
 $("#addCustomLink").disabled=rows.length>=12;
 rows.forEach((row,i)=>{row.querySelector("[data-custom-up]").disabled=i===0;row.querySelector("[data-custom-down]").disabled=i===rows.length-1});
}
function renderLinks(){
 const x=settings.studio_links||{};$("#discordLink").value=x.discord||"";$("#portfolioLink").value=x.portfolio||"";$("#youtubeLink").value=x.youtube||"";$("#vgenLink").value=x.vgen||"";$("#emailLink").value=x.email||"";$("#twitterLink").value=x.twitter||"";
 const wrap=$("#customLinkRows");wrap.replaceChildren();
 (Array.isArray(x.custom_links)?x.custom_links:[]).slice(0,12).forEach(item=>wrap.appendChild(customLinkRow(item)));
 refreshCustomLinks();linksSnapshot=JSON.stringify(linksFormValue());syncLinksDirty();
}
$("#linksPanel").addEventListener("input",syncLinksDirty);
$("#addCustomLink").addEventListener("click",()=>{
 if(document.querySelectorAll(".custom-link-row").length>=12){$("#globalMessage").textContent="You can add up to 12 custom links.";return}
 const row=customLinkRow();$("#customLinkRows").appendChild(row);refreshCustomLinks();syncLinksDirty();row.querySelector("[data-custom-label]").focus();
});
$("#customLinkRows").addEventListener("click",e=>{
 const row=e.target.closest(".custom-link-row");if(!row)return;
 if(e.target.closest("[data-custom-remove]"))row.remove();
 else if(e.target.closest("[data-custom-up]")&&row.previousElementSibling)row.parentNode.insertBefore(row,row.previousElementSibling);
 else if(e.target.closest("[data-custom-down]")&&row.nextElementSibling)row.parentNode.insertBefore(row.nextElementSibling,row);
 else return;
 refreshCustomLinks();syncLinksDirty();
});
$("#saveLinks").addEventListener("click",async()=>{
 const value=linksFormValue();
 if(value.custom_links.some(item=>!item.label||!/^https:\/\//i.test(item.url))){$("#globalMessage").textContent="Each custom link needs a label and an HTTPS URL. Remove any empty row.";return}
 try{await saveSetting("studio_links",value);renderLinks();renderOverview()}catch(e){$("#globalMessage").textContent=e.message}
});
async function saveSetting(key,value){
 const result=await api("/api/admin-data",{method:"PATCH",body:JSON.stringify({kind:"setting",key,value})});
 settings[key]=value;
 const message=result.warning
  ?"Changes saved. "+result.warning
  :result.removedStorageFiles
   ?"Changes saved. "+result.removedStorageFiles+" unused Storage file(s) deleted."
   :"Changes saved successfully.";
 $("#globalMessage").textContent=message;showToast(message);
 return result;
}
const PAGES={home:["homePanel","today"],orders:["ordersPanel","orders"],cms:["cmsPanel","cms"],freebies:["freebiesPanel","freebies"],audio:["audioPanel","audio"],media:["mediaPanel","media"],status:["commissionStatusPanel","status"],identity:["identityPanel","identity"],links:["linksPanel","links"]};
const HASH_PAGES={overview:"home",home:"home",today:"home",orders:"orders",cms:"cms",freebies:"freebies",audio:"audio",media:"media",status:"status",identity:"identity",links:"links",settings:"status",legal:"cms"};
function pageFromHash(){return HASH_PAGES[(location.hash||"").replace("#","").toLowerCase()]||"home"}
let pvCurrentPage=null;function showPage(key){if(!PAGES[key])key="home";const pvChanged=pvCurrentPage!==null&&pvCurrentPage!==key;pvCurrentPage=key;if(pvChanged)window.scrollTo(0,0);document.querySelectorAll("[data-tab]").forEach(x=>x.setAttribute("aria-selected",String(x.dataset.tab===key)));Object.entries(PAGES).forEach(([k,[panelId]])=>{const panel=document.getElementById(panelId);if(panel)panel.classList.toggle("hidden",k!==key)});if(key==="audio")setTimeout(()=>renderPoolPanel(true),0);if(key==="cms"&&typeof setCmsMode==="function")setCmsMode((location.hash||"").toLowerCase()==="#legal"?"legal":"content");else{const l=document.querySelector("[data-goto-cms]");if(l)l.setAttribute("aria-selected","false")}if(typeof setNav==="function")setNav(false);else document.body.classList.remove("nav-open")}
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>{const hash=PAGES[b.dataset.tab][1];if(location.hash==="#"+hash)showPage(b.dataset.tab);else location.hash=hash}));
window.addEventListener("hashchange",()=>showPage(pageFromHash()));
function setNav(open,focus){document.body.classList.toggle("nav-open",open);const burger=$("#navBurger");burger.setAttribute("aria-expanded",String(open));burger.setAttribute("aria-label",open?"Close navigation":"Open navigation");if(focus==="in"){const first=$("#navClose")||document.querySelector("#sidebar .side-item");if(first)first.focus()}else if(focus==="out")burger.focus()}
$("#navBurger").addEventListener("click",()=>{const open=!document.body.classList.contains("nav-open");setNav(open,open?"in":"out")});
$("#navClose").addEventListener("click",()=>setNav(false,"out"));
$("#navScrim").addEventListener("click",()=>setNav(false,"out"));
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&document.body.classList.contains("nav-open"))setNav(false,"out")});
$("#navScrim").addEventListener("click",()=>document.body.classList.remove("nav-open"));

/* Ctrl K over loaded data only (Overview render lives with the stats core) */
function cmsSnapshot(){return window.__pvCmsData||{}}
/* Overhaul2 Phase 5 — Site/System regroup: Legal & Forms is the System home of the
   same CMS workspace (same endpoints/payloads); Works & Services stays Content.
   Views are filtered per mode; all 11 collections remain reachable across the two. */
const LEGAL_RESOURCES=["tos_versions","tos_sections","commission_forms","commission_form_versions"];
let cmsMode="content";
function setCmsMode(mode){
 const pvPrevMode=cmsMode;cmsMode=mode==="legal"?"legal":"content";if(pvPrevMode!==cmsMode&&!document.getElementById("cmsPanel")?.classList.contains("hidden"))window.scrollTo(0,0);
 const panel=$("#cmsPanel");if(!panel)return;panel.dataset.cmsMode=cmsMode;
 const legal=cmsMode==="legal";
 $("#cmsEyebrow").textContent=legal?"System":"Content";
 $("#cmsTitle").textContent=legal?"Legal & Forms":"Works & Services";
 $("#cmsIntro").textContent=legal?"Rarely touched, kept out of daily content: Terms of Service versions and sections, commission forms and their versions. Published versions are immutable — create a new version to change wording or fields. Counts of 0 mean no CMS records exist yet: the public site then uses its built-in static commission form, and no CMS Terms are shown or required until you create and publish a version here.":"One content workspace: pick a view, pick a record, edit it beside the list. Credits, packages and add-ons are edited inline with their work or service — no ping-pong between collections.";
 $("#cmsPhaseLabel").textContent=legal?"SYSTEM · LEGAL & FORMS":"CONTENT WORKSPACE · 3-PANE";
 document.querySelectorAll("[data-cms-resource]").forEach(b=>{b.hidden=legal!==LEGAL_RESOURCES.includes(b.dataset.cmsResource)});
 document.querySelectorAll(".cms-nav-group-label").forEach(l=>{const t=l.textContent.trim();l.hidden=legal?!(t==="Legal"||t==="Forms"):(t==="Legal"||t==="Forms")});
 const emptyNote=document.querySelector("#cmsEditorEmpty p");if(emptyNote)emptyNote.textContent=legal?"Choose a Terms version, section, form or form version from the list, or add a new one. Empty collections are expected until the first version is created — the public site uses its built-in static form meanwhile.":"Choose a work or service from the list, or add a new one. The editor stays here while you browse — credits, packages and add-ons edit inline below the record.";const sideLegal=document.querySelector("[data-goto-cms]");if(sideLegal)sideLegal.setAttribute("aria-selected",String(legal&&!panel.classList.contains("hidden")));
 const sideCms=document.querySelector('[data-tab="cms"]');if(sideCms&&legal&&!panel.classList.contains("hidden"))sideCms.setAttribute("aria-selected","false");
 const active=document.querySelector("[data-cms-resource].is-active");
 if(active&&active.hidden){const first=document.querySelector("[data-cms-resource]:not([hidden])");if(first)first.click()}
}
document.addEventListener("click",e=>{const go=e.target.closest("[data-site-go]");if(go&&!go.hasAttribute("aria-current"))gotoPage(go.dataset.siteGo)});
if((location.hash||"").toLowerCase()==="#legal")setCmsMode("legal");
function gotoPage(key){if(key==="cms")setCmsMode("content");const hash=PAGES[key][1];if(location.hash==="#"+hash)showPage(key);else location.hash=hash}
function gotoOrder(id){
 const order=orders.find(o=>o.request_id===id);
 commView="table";commBucket="all";collapsedOrders.delete(id);
 if(overviewFilter&&order&&OV_PREDICATES[overviewFilter.kind](order)){
  /* Keep the Overview filter the owner came from: clear only the
     conflicting search/status/archive, land on the order's page.
     Closing the editor afterwards leaves this filter untouched. */
  $("#searchOrders").value="";$("#filterStatus").value="";$("#filterArchive").value="active";
  commPage=commPageFor(orders.filter(OV_PREDICATES[overviewFilter.kind]),id);
 }else{
  overviewFilter=null;$("#searchOrders").value=id;$("#filterStatus").value="";$("#filterArchive").value="all";commPage=1;
 }
 syncCommChrome();renderOrders();gotoPage("orders");
 setTimeout(()=>{const row=document.querySelector('#orders tr.order-row[data-id="'+CSS.escape(id)+'"]');
  if(row){row.classList.add("is-flash");row.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});
   setTimeout(()=>row.classList.remove("is-flash"),2200)}},60);
}
function gotoCms(resource,search,editIndex){const legal=LEGAL_RESOURCES.includes(resource);const hash=legal?"legal":PAGES.cms[1];if(location.hash==="#"+hash)showPage("cms");else location.hash=hash;setCmsMode(legal?"legal":"content");setTimeout(()=>{const nav=document.querySelector('[data-cms-resource="'+resource+'"]');if(nav&&!nav.classList.contains("is-active"))nav.click();const box=$("#cmsSearch");if(box){box.value=editIndex!=null?"":(search||"");box.dispatchEvent(new Event("input",{bubbles:true}))}if(editIndex!=null)setTimeout(()=>{const btn=document.querySelector('[data-cms-edit="'+editIndex+'"]');if(btn&&!btn.disabled){btn.click();btn.scrollIntoView({behavior:"smooth",block:"center"})}},80)},60)}
function gotoFreebie(title){gotoPage("freebies");setTimeout(()=>{const box=$("#freebieSearch");if(box){box.value=title||"";box.dispatchEvent(new Event("input",{bubbles:true}))}const row=[...document.querySelectorAll(".freebie-entry")].find(r=>r.style.display!=="none");if(row){row.classList.remove("is-collapsed");const t=row.querySelector("[data-toggle-freebie]");if(t){t.classList.add("is-open");t.setAttribute("aria-expanded","true")}row.scrollIntoView({block:"center"})}},60)}
function gotoAudio(title){gotoPage("audio");const legacy=$("#legacyTracks");if(legacy)legacy.open=true;setTimeout(()=>{const box=$("#audioSearch");if(box){box.value=title||"";box.dispatchEvent(new Event("input",{bubbles:true}))}const row=[...document.querySelectorAll(".audio-track-row")].find(r=>r.style.display!=="none");if(row){row.classList.remove("is-collapsed");const t=row.querySelector("[data-toggle-audio]");if(t){t.classList.add("is-open");t.setAttribute("aria-expanded","true")}row.scrollIntoView({block:"center"})}},60)}
function gotoIdentity(key){gotoPage("identity");setTimeout(()=>{const f=document.querySelector('[data-identity-field="'+key+'"]');if(!f)return;const g=f.closest("details");if(g)g.open=true;f.scrollIntoView({behavior:"smooth",block:"center"});f.focus()},80)}
function gotoLinks(fieldId){gotoPage("links");setTimeout(()=>{const f=document.getElementById(fieldId);if(f){f.scrollIntoView({behavior:"smooth",block:"center"});f.focus()}},80)}
document.addEventListener("admin-cms-loaded",()=>{renderOverview();renderMedia();renderPoolPanel(false);if(document.querySelector(".freebie-entry"))syncFreebieChrome(false)});
document.addEventListener("click",e=>{
 const legal=e.target.closest("[data-goto-cms]");if(legal){gotoCms(legal.dataset.gotoCms,"",null)}
});
/* Command palette */
let cmdItems=[],cmdActive=0,cmdReturnFocus=null;
function cmdIndex(){
 const cms=cmsSnapshot();const out=[];
 [["Overview","home","Priority inbox and studio figures"],["Commissions","orders","Commission queue, board and requests"],["Works & Services","cms","Works, categories, services, packages, add-ons"],["Freebies","freebies","Free releases playlist"],["Bottom Player","audio","Shuffle pool: BGM works + Freebies"],["Media Library","media","Covers, portraits, icons, audio files"],["Site Identity","identity","Brand, headings, icons"],["Commission Status","status","Availability on Home"],["Studio Links","links","Contact menu destinations"]].forEach(([t,k,sub])=>out.push({group:"Pages",title:t,sub,kind:"Page",go:()=>gotoPage(k)}));
 out.push({group:"Pages",title:"Legal & Forms",sub:"Terms of Service and commission form versions",kind:"Page",go:()=>gotoCms("tos_versions","",null)});
 orders.forEach(o=>out.push({group:"Commissions",title:(o.brief?.name||"Client")+" — "+o.request_id,sub:[o.brief?.type,o.status].filter(Boolean).join(" · "),kind:"Commission",go:()=>gotoOrder(o.request_id)}));
 (cms.works||[]).forEach((w,i)=>out.push({group:"Works",title:w.title||w.work_id,sub:[w.work_id,w.visibility].filter(Boolean).join(" · "),kind:"Work",go:()=>gotoCms("works",w.title||w.work_id,i)}));
 (cms.producers||[]).forEach((r,i)=>out.push({group:"Content",title:r.display_name||r.producer_id,sub:"Producer · "+(r.role_title||""),kind:"Producer",go:()=>gotoCms("producers",r.display_name||r.producer_id,i)}));
 (cms.services||[]).forEach((r,i)=>out.push({group:"Content",title:r.name||r.service_id,sub:"Service",kind:"Service",go:()=>gotoCms("services",r.name||r.service_id,i)}));
 (Array.isArray(settings.freebies)?settings.freebies:[]).forEach(f=>out.push({group:"Content",title:f.title||"Freebie",sub:"Freebie · "+(f.category||""),kind:"Freebie",go:()=>gotoFreebie(f.title||"")}));
 ((settings.audio_player||{}).tracks||[]).forEach(t=>out.push({group:"Content",title:t.title||"Track",sub:"Old track (legacy list)",kind:"Track",go:()=>gotoAudio(t.title||"")}));
 IDENTITY_TEXT.forEach(([group,fields])=>fields.forEach(([key,label])=>out.push({group:"Site Identity",title:label,sub:group,kind:"Setting",go:()=>gotoIdentity(key)})));
 IDENTITY_IMAGES.forEach(([key,label])=>out.push({group:"Site Identity",title:label,sub:"Image slot",kind:"Setting",go:()=>gotoIdentity(key)}));
 return out;
}
function renderCmd(){
 const q=($("#cmdInput").value||"").trim().toLowerCase();
 const tokens=q.split(/\s+/).filter(Boolean);
 cmdItems=cmdIndex().map(it=>{const hay=(it.title+" "+it.sub+" "+it.kind+" "+it.group).toLowerCase();if(!tokens.every(t=>hay.includes(t)))return null;let score=0;if(q&&it.title.toLowerCase().includes(q))score+=4;tokens.forEach(t=>{if(it.title.toLowerCase().includes(t))score+=2});return{it,score}}).filter(Boolean).sort((a,b)=>b.score-a.score).slice(0,30).map(x=>x.it);
 if(cmdActive>=cmdItems.length)cmdActive=Math.max(0,cmdItems.length-1);
 let lastGroup="";let html="";
 cmdItems.forEach((it,i)=>{if(it.group!==lastGroup){html+='<div class="cmd-group">'+esc(it.group)+'</div>';lastGroup=it.group}
  html+='<button type="button" class="cmd-item" role="option" data-cmd-item="'+i+'" aria-selected="'+(i===cmdActive)+'"><span><b>'+esc(it.title)+'</b><small>'+esc(it.sub)+'</small></span><span class="cmd-kind">'+esc(it.kind)+'</span></button>'});
 $("#cmdResults").innerHTML=html||'<div class="cmd-empty">No match in loaded data. Orders cover the 200 newest at most; CMS records load with the dashboard.</div>';
 const active=$("#cmdResults").querySelector('[data-cmd-item="'+cmdActive+'"]');if(active)active.scrollIntoView({block:"nearest"});
}
function openCmd(){if($("#dashboard").classList.contains("hidden"))return;cmdReturnFocus=document.activeElement;$("#cmdOverlay").hidden=false;$("#cmdInput").value="";cmdActive=0;renderCmd();$("#cmdInput").focus()}
function closeCmd(){$("#cmdOverlay").hidden=true;if(cmdReturnFocus&&cmdReturnFocus.focus)cmdReturnFocus.focus()}
function runCmd(i){const it=cmdItems[i];if(!it)return;closeCmd();it.go()}
$("#cmdOpen").addEventListener("click",openCmd);
$("#cmdInput").addEventListener("input",()=>{cmdActive=0;renderCmd()});
$("#cmdResults").addEventListener("click",e=>{const b=e.target.closest("[data-cmd-item]");if(b)runCmd(Number(b.dataset.cmdItem))});
$("#cmdOverlay").addEventListener("click",e=>{if(e.target.id==="cmdOverlay")closeCmd()});
document.addEventListener("keydown",e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("#cmdOverlay").hidden?openCmd():closeCmd();return}
 if($("#cmdOverlay").hidden)return;
 if(e.key==="Escape"){e.preventDefault();closeCmd()}
 else if(e.key==="ArrowDown"){e.preventDefault();cmdActive=Math.min(cmdItems.length-1,cmdActive+1);renderCmd()}
 else if(e.key==="ArrowUp"){e.preventDefault();cmdActive=Math.max(0,cmdActive-1);renderCmd()}
 else if(e.key==="Enter"){e.preventDefault();runCmd(cmdActive)}
});

/* Overhaul2 Phase 3 — Media Library over referenced files + session uploads.
   No bucket-list endpoint exists in the frozen contracts, so the library is
   derived client-side from loaded CMS/settings URLs. Browsing never moves or
   deletes a file; picking returns the exact same URL value fields store today;
   upload reuses the existing signed flows (image -> studio-assets portfolio,
   MP3 -> audio-player). Delete is not offered here (report H: browse/pick/
   upload only in v1). */
let mediaFilter="all",mediaSessionUploads=[],mediaPickTarget=null,mediaPickType="all",mediaPickReturnFocus=null;
function mediaBucketOf(url){const m=String(url||"").match(/\/storage\/v1\/object\/public\/([^/]+)\//);return m?decodeURIComponent(m[1]):"External"}
function mediaNameOf(url){try{const p=new URL(url).pathname.split("/").filter(Boolean);return decodeURIComponent(p[p.length-1]||url)}catch(e){return String(url||"")}}
function mediaTypeOf(url,fieldType){if(fieldType)return fieldType;return /\.(mp3|wav|ogg|m4a)(\?|$)/i.test(String(url))?"audio":"image"}
function collectMedia(){
 const map=new Map();
 const add=(url,type,usedBy)=>{url=String(url||"").trim();if(!/^https?:\/\//i.test(url))return;
  if(!map.has(url))map.set(url,{url,type:mediaTypeOf(url,type),bucket:mediaBucketOf(url),name:mediaNameOf(url),usedBy:[]});
  const it=map.get(url);if(usedBy&&!it.usedBy.includes(usedBy))it.usedBy.push(usedBy)};
 const cms=cmsSnapshot();
 (cms.works||[]).forEach(w=>{add(w.cover_image_url,"image","Work cover · "+(w.title||w.work_id));add(w.audio_url,"audio","Work audio · "+(w.title||w.work_id))});
 (cms.producers||[]).forEach(r=>{add(r.avatar_url,"image","Producer portrait · "+(r.display_name||r.producer_id));add(r.banner_url,"image","Producer banner · "+(r.display_name||r.producer_id))});
 (cms.services||[]).forEach(r=>add(r.thumbnail_url,"image","Service thumbnail · "+(r.name||r.service_id)));
 (Array.isArray(settings.freebies)?settings.freebies:[]).forEach(f=>{add(f.cover_url,"image","Freebie cover · "+(f.title||"Freebie"));add(f.download_url,"audio","Freebie download · "+(f.title||"Freebie"));add(f.preview_url,"audio","Freebie preview · "+(f.title||"Freebie"))});
 ((settings.audio_player||{}).tracks||[]).forEach(t=>{add(t.cover,"image","Player cover · "+(t.title||"Track"));add(t.src,"audio","Player track · "+(t.title||"Track"))});
 const identity=settings.site_identity||{};
 Object.keys(identity).filter(k=>/_url$/.test(k)).forEach(k=>add(identity[k],"image","Site Identity · "+k.replace(/_url$/,"").replace(/_/g," ")));
 mediaSessionUploads.forEach(u=>{add(u.url,u.type,"");const it=map.get(u.url);if(it&&!it.usedBy.length)it.session=true});
 return [...map.values()].sort((a,b)=>(a.type===b.type?a.name.localeCompare(b.name):a.type==="image"?-1:1));
}
function mediaCardHtml(it,pick){
 const thumb=it.type==="image"?'<img src="'+esc(it.url)+'" alt="" loading="lazy" onerror="this.remove()">':"♫";
 const used=it.usedBy.length?'<span class="media-used"><b>Used by</b> '+esc(it.usedBy.join(" · "))+'</span>':'<span class="media-used">Not used yet — pick it into a field, then save that page.</span>';
 const actions=pick?'<button type="button" class="btn" data-media-pick="'+esc(it.url)+'">Use this file</button>'
  :'<button type="button" class="btn alt" data-media-copy="'+esc(it.url)+'">Copy URL</button><a class="btn alt" href="'+esc(it.url)+'" target="_blank" rel="noopener noreferrer">Open</a>';
 return '<article class="media-card"><div class="media-thumb">'+thumb+'</div><div class="media-body"><span class="media-name">'+esc(it.name)+'</span><span class="media-meta">'+esc(it.bucket)+' · '+it.type+(it.session?" · uploaded this session":"")+'</span>'+used+'</div><div class="media-actions">'+actions+'</div></article>';
}
function filteredMedia(q,type){q=String(q||"").trim().toLowerCase();
 return collectMedia().filter(it=>(type==="all"||it.type===type)&&(!q||(it.name+" "+it.bucket+" "+it.usedBy.join(" ")).toLowerCase().includes(q)))}
function renderMedia(){
 const grid=$("#mediaGrid");if(!grid)return;
 const items=filteredMedia($("#mediaSearch")?$("#mediaSearch").value:"",mediaFilter);
 grid.innerHTML=items.length?items.map(it=>mediaCardHtml(it,false)).join(""):'<div class="empty">No media matches. Upload a cover or MP3, or clear the search.</div>';
 const count=$("#mediaCount");if(count)count.textContent=items.length+" file"+(items.length===1?"":"s")+" referenced by loaded content"+(mediaSessionUploads.length?" · "+mediaSessionUploads.length+" uploaded this session":"")+".";
}
function renderMediaPicker(){
 const grid=$("#mediaPickerGrid");if(!grid)return;
 const items=filteredMedia($("#mediaPickerSearch").value,mediaPickType);
 grid.innerHTML=items.length?items.map(it=>mediaCardHtml(it,true)).join(""):'<div class="empty">No '+(mediaPickType==="all"?"media":mediaPickType+" files")+' yet. Upload one in the Media Library first.</div>';
 $("#mediaPickerScope").textContent="Picking fills the field with the file URL — exactly what pasting or uploading there stores. Nothing is saved until you save the page.";
}
function openMediaPicker(input,type){
 mediaPickTarget=input;mediaPickType=type||"all";mediaPickReturnFocus=document.activeElement;
 $("#mediaPickerSearch").value="";renderMediaPicker();$("#mediaOverlay").hidden=false;$("#mediaPickerSearch").focus();
}
function closeMediaPicker(){$("#mediaOverlay").hidden=true;mediaPickTarget=null;if(mediaPickReturnFocus&&mediaPickReturnFocus.focus)mediaPickReturnFocus.focus()}
$("#mediaSearch")&&$("#mediaSearch").addEventListener("input",renderMedia);
document.querySelectorAll("[data-media-filter]").forEach(b=>b.addEventListener("click",()=>{
 mediaFilter=b.dataset.mediaFilter;
 document.querySelectorAll("[data-media-filter]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));renderMedia()}));
$("#mediaPickerSearch").addEventListener("input",renderMediaPicker);
$("#mediaPickerClose").addEventListener("click",closeMediaPicker);
$("#mediaOverlay").addEventListener("click",e=>{if(e.target.id==="mediaOverlay")closeMediaPicker()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#mediaOverlay").hidden){e.preventDefault();closeMediaPicker()}});
document.addEventListener("click",async e=>{
 const copy=e.target.closest("[data-media-copy]");
 if(copy){try{await navigator.clipboard.writeText(copy.dataset.mediaCopy);showToast("Media URL copied.")}catch(err){showToast("Copy failed — open the file and copy its address.","error")}return}
 const pick=e.target.closest("[data-media-pick]");
 if(pick&&mediaPickTarget){
  mediaPickTarget.value=pick.dataset.mediaPick;
  mediaPickTarget.dispatchEvent(new Event("input",{bubbles:true}));
  mediaPickTarget.dispatchEvent(new Event("change",{bubbles:true}));
  const target=mediaPickTarget;closeMediaPicker();target.focus();
  showToast("File picked. Save the page to keep it.");return}
 const btn=e.target.closest("[data-media-pick-for]");
 if(btn){const input=btn._mediaTarget||document.getElementById(btn.dataset.mediaPickFor)||btn.closest(".cms-field,.idn-slot,label,article,div")?.querySelector(btn.dataset.mediaPickSelector||"input[type=url]");
  if(input)openMediaPicker(input,btn.dataset.mediaPickType||"all")}
});
$("#mediaUploadInput").addEventListener("change",async e=>{
 const file=e.target.files&&e.target.files[0];e.target.value="";if(!file)return;
 try{
  const isAudio=/\.mp3$/i.test(file.name)||/^audio\//.test(file.type);
  const url=isAudio?await uploadAdminAudio(file):await uploadAdminImage(file,"portfolio");
  mediaSessionUploads.unshift({url,type:isAudio?"audio":"image"});
  mediaFilter=isAudio?"audio":"image";
  document.querySelectorAll("[data-media-filter]").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.mediaFilter===mediaFilter)));
  renderMedia();showToast("Uploaded to Media Library. Pick it into a field, then save that page.");
 }catch(err){showToast(err.message||"Upload failed.","error")}
});
/* Inject "Pick from Media" beside existing upload/cover fields. The fields
   themselves, their ids and stored values are untouched. */
function injectMediaPickButtons(root){
 const add=(input,type,anchor)=>{
  if(!input||input.dataset.mediaPickAdded)return;input.dataset.mediaPickAdded="1";
  const b=document.createElement("button");b.type="button";b.className="btn alt media-pick-btn";b.textContent="Pick from Media";
  b.dataset.mediaPickType=type;b._mediaTarget=input;
  b.dataset.mediaPickFor=input.id||"";b.dataset.mediaPickSelector="input[type=url]";
  (anchor||input).insertAdjacentElement("afterend",b)};
 (root||document).querySelectorAll(".cms-upload-field").forEach(f=>{
  const input=f.querySelector("input[type=url][data-cms-field]");if(!input)return;
  const isAudio=!!f.querySelector('[data-upload-kind="audio"]');
  add(input,isAudio?"audio":"image",f.querySelector(".cms-upload-trigger")||input)});
 (root||document).querySelectorAll(".idn-slot").forEach(slot=>{
  const input=slot.querySelector("[data-identity-field]");if(!input)return;
  add(input,"image",slot.querySelector(".idn-slot-actions")||input)});
 (root||document).querySelectorAll("[data-freebie-cover],[data-audio-cover]").forEach(input=>add(input,"image",input));
 (root||document).querySelectorAll('#cmsEditorFields [data-cms-field="audio_url"]').forEach(input=>add(input,"audio",input));
 (root||document).querySelectorAll('#cmsEditorFields [data-cms-field="cover_image_url"]').forEach(input=>add(input,"image",input));
}
let mediaPickScheduled=false;new MutationObserver(()=>{if(mediaPickScheduled)return;mediaPickScheduled=true;requestAnimationFrame(()=>{mediaPickScheduled=false;injectMediaPickButtons(document)})}).observe(document.body,{childList:true,subtree:true});
injectMediaPickButtons(document);
function syncThemeToggle(){$("#themeToggle").textContent=document.documentElement.dataset.theme==="light"?"☾ Dark":"☀ Light"}
$("#themeToggle").addEventListener("click",()=>{const next=document.documentElement.dataset.theme==="light"?"dark":"light";document.documentElement.dataset.theme=next;try{localStorage.setItem("pv_admin_theme",next)}catch(e){}syncThemeToggle()});
/* Overhaul2 Phase 6 hardening: focus traps, arrow-key flows, heading focus */
function trapTab(e,box){if(e.key!=="Tab"||!box)return;const f=[...box.querySelectorAll('button:not([disabled]),input:not([disabled]),select,textarea,a[href],[tabindex]:not([tabindex="-1"])')].filter(x=>x.offsetParent!==null||x===document.activeElement);if(!f.length)return;const first=f[0],last=f[f.length-1];
 if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
 else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
 else if(!box.contains(document.activeElement)){e.preventDefault();first.focus()}}
document.addEventListener("keydown",e=>{
 if(!$("#cmdOverlay").hidden)trapTab(e,document.querySelector(".cmd-box"));
 else if(!$("#mediaOverlay").hidden)trapTab(e,document.querySelector(".media-box"));
});
function arrowFlow(e,selector){if(e.key!=="ArrowDown"&&e.key!=="ArrowUp"&&e.key!=="Home"&&e.key!=="End")return false;
 const items=[...document.querySelectorAll(selector)].filter(x=>x.offsetParent!==null&&!x.disabled);
 const i=items.indexOf(document.activeElement);if(i<0||!items.length)return false;e.preventDefault();
 const n=e.key==="Home"?0:e.key==="End"?items.length-1:Math.min(items.length-1,Math.max(0,i+(e.key==="ArrowDown"?1:-1)));
 items[n].focus();return true}
document.addEventListener("keydown",e=>{
 if(e.target.closest&&e.target.closest("#orders"))arrowFlow(e,"#orders .collapse-btn");
 else if(e.target.closest&&e.target.closest(".cms-resource-nav"))arrowFlow(e,"#cmsPanel [data-cms-resource]");
 else if(e.target.closest&&e.target.closest("#cmsRecords"))arrowFlow(e,"#cmsRecords button");
});
let pvNavFocus=false;
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>{pvNavFocus=true},true));
const pvShowPage=showPage;
showPage=function(key){pvShowPage(key);if(pvNavFocus){pvNavFocus=false;const panel=document.getElementById(PAGES[key]?PAGES[key][0]:"homePanel");
 const h=panel&&panel.querySelector("h2");if(h){h.setAttribute("tabindex","-1");h.focus({preventScroll:true})}}};
/* Simplify S1+S2 2026-12-17: one main path, technical/duplicate routes demoted.
   UI arrangement + language only. No payload/API/DB/auth change, no CRUD removed. */
(function pvSimplify(){
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
 const mk=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
 let uploadPending=false,processing=false;
 const NEXT={
  "Awaiting Review":[["Send quotation → Quotation Sent","status","Quotation Sent"]],
  "Quotation Sent":[["Ask payment → Awaiting Payment","status","Awaiting Payment"]],
  "Awaiting Payment":[["Start production → In Production","status","In Production"]],
  "In Production":[["Demo ready → Awaiting feedback","status","Demo ready — Awaiting feedback"]],
  "Demo ready — Awaiting feedback":[["Revision requested → Revision","status","Revision"],["Approved → Preparing final delivery","status","Preparing final delivery"]],
  "Revision":[["Demo ready → Awaiting feedback","status","Demo ready — Awaiting feedback"]],
  "Waiting for client response":[["Client replied → In Production","status","In Production"]],
  "Preparing final delivery":[["Delivered → Completed","status","Completed"]],
  "On Hold":[["Resume → In Production","status","In Production"]]
 };
 function nextActions(o){
  const list=[...(NEXT[o.status]||[])];
  if(!["Completed","Cancelled"].includes(o.status)&&payStatus(o)!=="Paid"&&payStatus(o)!=="Refunded")
   list.push(["Mark paid","payment_status","Paid"]);
  return list;
 }
 function dirtySources(){
  const out=[];
  try{captureOrderDrafts()}catch(e){}
  if(typeof orderDrafts!=="undefined"&&orderDrafts.size)out.push({label:orderDrafts.size+" commission(s)",save:()=>q("[data-save-order]")});
  [["freebieDirty","Freebies","#saveFreebies"],["audioDirty","Bottom player","#saveAudioPlayer"],
   ["identityDirty","Site identity","#saveIdentity"],["linksDirty","Studio links","#saveLinks"],
   ["statusDirty","Commission status","#saveCommissionStatus"]].forEach(([id,label,sel])=>{
    const e=document.getElementById(id);
    if(e&&/unsaved/i.test(e.textContent)&&!/no unsaved/i.test(e.textContent))out.push({label,save:()=>q(sel)});
   });
  if(window.__pvCmsDirty)out.push({label:"CMS record",save:()=>q("#cmsSaveRecord")});
  return out;
 }
 const bar=mk("div","pv-dirty-bar");bar.hidden=true;bar.setAttribute("role","status");
 bar.innerHTML='<span><b>Unsaved changes</b> <span data-pv-dirty-text></span></span>';
 const goSave=mk("button","btn","Go to save");goSave.type="button";
 goSave.addEventListener("click",()=>{const s=dirtySources()[0];const b=s&&s.save();
  if(b){b.scrollIntoView({behavior:"smooth",block:"center"});b.focus()}});
 bar.appendChild(goSave);document.body.appendChild(bar);
 function syncDirtyBar(){
  const src=dirtySources();
  if(!src.length)uploadPending=false;
  bar.hidden=!src.length;
  if(src.length){const t="— "+src.map(s=>s.label).join(", ")+
   (uploadPending?". Uploaded, not live yet — save this page.":". Nothing is live until you save.");
   const node=q("[data-pv-dirty-text]",bar);if(node.textContent!==t)node.textContent=t;}
 }
 window.addEventListener("beforeunload",e=>{if(dirtySources().length){e.preventDefault();e.returnValue=""}});
 document.addEventListener("click",e=>{
  const nav=e.target.closest("[data-tab],[data-goto-cms],[data-ov-filter],[data-ov-viewall],[data-ov-order],[data-ov-action],[data-ov-health]");
  if(nav&&dirtySources().length&&!confirm("You have unsaved changes. Leave this page anyway?")){e.preventDefault();e.stopPropagation()}
 },true);
 document.addEventListener("admin-cms-dirty",syncDirtyBar);
 let dirtySyncScheduled=false;const scheduleDirtySync=()=>{if(dirtySyncScheduled)return;dirtySyncScheduled=true;setTimeout(()=>{dirtySyncScheduled=false;syncDirtyBar()},0)};
 document.addEventListener("input",scheduleDirtySync,true);
 document.addEventListener("change",e=>{
  if(e.target.matches&&e.target.matches('input[type="file"]')&&e.target.files&&e.target.files.length)uploadPending=true;
  scheduleDirtySync();
 },true);

 function detailsWrap(summaryText,cls){
  const d=mk("details","pv-more "+(cls||""));const s=mk("summary","",summaryText);
  const body=mk("div","pv-more-body");d.append(s,body);return[d,body];
 }
 function staticTransforms(){
  // Human labels
  const att=q('[data-comm-bucket="attention"]');
  if(att&&!att.dataset.pvDone){att.dataset.pvDone="1";
   att.childNodes[0].textContent="Needs action ";
   att.title="Review baru + overdue. Bisa juga muncul di kolom lain.";}
  qa("#ordersPanel > div p, #ordersPanel p").forEach(p=>{
   if(/Attention is derived/.test(p.textContent))p.textContent="Queue first: use Next action on a card, or open it in Table for full editing. Needs action = new reviews + overdue; it can overlap other columns.";});
  const mediaNav=qa("#sidebar .side-item").find(b=>/Media Library/.test(b.textContent));
  if(mediaNav)qa("*",mediaNav).forEach(n=>{if(n.childNodes.length===1&&/Media Library/.test(n.textContent))n.textContent=n.textContent.replace("Media Library","Used media")});
  if(mediaNav&&/Media Library/.test(mediaNav.textContent))
   [...mediaNav.childNodes].forEach(n=>{if(n.nodeType===3)n.textContent=n.textContent.replace("Media Library","Used media")});
  const mh=q("#mediaPanel h2");if(mh)mh.textContent="Used media";
  const mp=q("#mediaPanel > p, #mediaPanel .panel-content > p");
  if(mp)mp.textContent="Files already used on the site. Upload here, then use it in a field and save that page — until then it is not live.";
  qa("#mediaPanel .media-scope").forEach(p=>{
   if(/Honest scope/.test(p.textContent)&&!p.dataset.pvDone){p.dataset.pvDone="1";
    const[d,body]=detailsWrap("What is listed here?");p.before(d);body.appendChild(p);
    p.textContent="Files referenced by loaded content, plus uploads from this session. Unreferenced Storage files are not listed; nothing is moved or deleted here.";}});
  const pickTitle=q("#mediaOverlay h3");if(pickTitle)pickTitle.textContent="Pick from Used media";
  // Save labels
  const labels={"#saveFreebies":"Save all freebies","#saveAudioPlayer":"Save bottom player","#saveLinks":"Save links","#cmsSaveRecord":"Save record"};
  Object.entries(labels).forEach(([sel,t])=>{const b=q(sel);if(b&&!/saving/i.test(b.textContent))b.textContent=t});
  // One Cancel in CMS editor: keep bottom Cancel + Save, hide top duplicates
  ["#cmsCancelEdit"].forEach(sel=>{const b=q(sel);if(b)b.hidden=true});
  qa("#cmsEditor .cms-editor-head button").forEach(b=>{if(/^(close|cancel)$/i.test(b.textContent.trim()))b.hidden=true});
  // Panel minimize chrome off (main panels)
  qa(".panel-collapse-toggle").forEach(b=>{b.hidden=true;
   const panel=b.closest("section.panel");if(panel){panel.classList.remove("is-collapsed");
    const body=q(".panel-content",panel);if(body)body.hidden=false;}});
  // More filters (Commissions)
  const filters=q("#ordersFilters");
  if(filters&&!q(".pv-more-filters",filters)){
   const[d,body]=detailsWrap("More filters","pv-more-filters");
   ["#filterStatus","#filterArchive"].forEach(sel=>{const i=q(sel);if(i&&i.parentElement)body.appendChild(i.parentElement)});
   ["#expandAllOrders","#collapseAllOrders","#exportCsv"].forEach(sel=>{const b=q(sel);if(b)body.appendChild(b)});
   filters.appendChild(d);
  }
  // View menus for expand/collapse lists
  [["#freebiesPanel","#freebieExpandAll","#freebieCollapseAll"],["#audioPanel","#audioExpandAll","#audioCollapseAll"]].forEach(([panel,a,b])=>{
   const p=q(panel);if(!p||q(".pv-view-menu",p))return;
   const[d,body]=detailsWrap("View","pv-view-menu");
   [a,b].forEach(sel=>{const btn=q(sel);if(btn)body.appendChild(btn)});
   const tb=q(".list-toolbar",p);if(tb)tb.appendChild(d);
  });
  // CMS duplicate standalone views -> More views
  const nav=q("#cmsResourceNav");
  if(nav&&!q(".pv-more-views",nav)){
   const[d,body]=detailsWrap("More views","pv-more-views");
   ["service_packages","service_addons","work_producers","tos_sections","commission_form_versions"].forEach(r=>{
    const b=q('[data-cms-resource="'+r+'"]',nav);if(b)body.appendChild(b);});
   nav.appendChild(d);
  }
  if(nav){const d=q(".pv-more-views",nav);
   if(d)d.hidden=qa("[data-cms-resource]",d).every(b=>b.hidden);}
  // Legal task chooser
  const cms=q("#cmsPanel");
  if(cms&&!q(".pv-legal-tasks",cms)){
   const box=mk("div","pv-legal-tasks");
   box.innerHTML="<strong>What do you want to edit?</strong>";
   const b1=mk("button","btn","Edit Terms");b1.type="button";b1.dataset.pvLegal="tos_versions";
   const b2=mk("button","btn alt","Edit commission form");b2.type="button";b2.dataset.pvLegal="commission_forms";
   const note=mk("p","","Published versions stay locked. Create a new draft, edit it, then publish. If nothing exists yet, the public site uses its built-in static form and shows no CMS Terms — start with Edit Terms or Edit commission form.");
   box.append(b1,b2,note);
   const layout=q(".cms-layout",cms);if(layout)layout.before(box);
  }
  const legalBox=q(".pv-legal-tasks");
  if(legalBox&&cms)legalBox.hidden=cms.dataset.cmsMode!=="legal";
  // Services cards main, list demoted
  const svc=q("#serviceCardsWrap");
  if(svc&&!q("[data-pv-service-list]",svc)){
   const t=mk("button","btn alt","Show services list");t.type="button";t.dataset.pvServiceList="1";
   t.setAttribute("aria-expanded","false");
   t.addEventListener("click",()=>{const hide=cms.classList.toggle("pv-hide-service-list");
    t.textContent=hide?"Show services list":"Hide services list";t.setAttribute("aria-expanded",String(!hide))});
   const head=q(".svc-cards-head",svc);if(head)head.appendChild(t);
   const note=q(".svc-cards-head p",svc);
   if(note)note.textContent="Pick a service card to edit it — packages and add-ons are inline in the editor. The full list is under Show services list.";
  }
  if(cms&&svc&&!svc.hidden&&!cms.dataset.pvSvcInit){cms.dataset.pvSvcInit="1";cms.classList.add("pv-hide-service-list")}
  // Stored-only links collapsed
  const grid=q("#linksPanel .settings-grid");
  if(grid&&!q(".pv-stored",grid)){
   const[d,body]=detailsWrap("Stored only — not shown publicly","pv-stored");
   ["#portfolioLink","#youtubeLink"].forEach(sel=>{const i=q(sel);if(i&&i.parentElement)body.appendChild(i.parentElement)});
   grid.appendChild(d);
  }
  // Audio loudness human line
  qa("#audioPanel .hint").forEach(p=>{
   if(/dBFS|RMS/.test(p.textContent)&&!p.dataset.pvDone){p.dataset.pvDone="1";
    const line=mk("p","hint","Volume is matched automatically when you upload a track.");
    const[d,body]=detailsWrap("Loudness details");p.before(line);line.after(d);body.appendChild(p);}});
  // Freebies workflow upload-first
  const fw=q(".freebie-workflow-note span");
  if(fw)fw.textContent="Drop MP3 → check title / type / artist / date → publish → Save all freebies";
  const fp=q("#freebiesPanel > p, #freebiesPanel .panel-content > p");
  if(fp)fp.textContent="Drop an MP3 into a release; title and file links fill in. Published Freebies with audio also play in the bottom player pool — scheduled ones too, before release. Check the basics, publish, then Save all freebies.";
 }
 document.addEventListener("click",e=>{
  const legal=e.target.closest("[data-pv-legal]");
  if(legal){const b=q('[data-cms-resource="'+legal.dataset.pvLegal+'"]');if(b){b.hidden=false;b.click()}return}
  const next=e.target.closest("[data-pv-next]");
  if(next){
   const id=next.dataset.pvNext,field=next.dataset.pvField,value=next.dataset.pvValue;
   const apply=()=>{
    const row=q('#orders tr.order-detail[data-id="'+CSS.escape(id)+'"]');
    if(!row)return;
    const sel=row.querySelector('[data-field="'+field+'"]');
    if(sel){sel.value=value;sel.dispatchEvent(new Event("input",{bubbles:true}));
     sel.dispatchEvent(new Event("change",{bubbles:true}));}
    const note=row.querySelector("[data-dirty-note]");if(note)note.hidden=false;
    const save=row.querySelector("[data-save-order]");
    if(save){save.textContent="Save commission";save.scrollIntoView({behavior:"smooth",block:"center"});save.focus()}
    syncDirtyBar();
   };
   if(next.closest("#commBoard")){openCommCard(id);setTimeout(apply,140)}
   else apply();
   return;
  }
  const cancelled=e.target.closest("[data-pv-cancelled]");
  if(cancelled){
   commBucket="all";overviewFilter=null;
   const s=q("#searchOrders");if(s)s.value="";
   const a=q("#filterArchive");if(a)a.value="active";
   setCommView("table");
   const f=q("#filterStatus");if(f){f.value="Cancelled";f.dispatchEvent(new Event("input",{bubbles:true}))}
   const more=q(".pv-more-filters");if(more)more.open=true;
  }
 });
 function processBoard(){
  qa("#commBoard .comm-card:not([data-pv-next-done])").forEach(card=>{
   card.dataset.pvNextDone="1";
   const o=orders.find(x=>x.request_id===card.dataset.commOpen);if(!o)return;
   const acts=nextActions(o);if(!acts.length)return;
   const wrap=mk("div","pv-next");wrap.appendChild(mk("span","pv-next-label","Next action"));
   acts.forEach(([label,field,value])=>{
    const b=mk("button","btn alt",label);b.type="button";
    b.dataset.pvNext=o.request_id;b.dataset.pvField=field;b.dataset.pvValue=value;
    wrap.appendChild(b);});
   card.after(wrap);
  });
  const note=q(".comm-board-note");
  if(note&&!note.dataset.pvDone){note.dataset.pvDone="1";
   note.textContent="Needs action overlaps other columns: new reviews + overdue, derived from the deadline — not a stored status. Next action only fills the status/payment; press Save commission to apply. ";
   const cancelled=orders.filter(o=>o.status==="Cancelled"&&!o.is_archived).length;
   if(cancelled){const b=mk("button","btn alt","Cancelled ("+cancelled+")");b.type="button";
    b.dataset.pvCancelled="1";note.appendChild(b);}}
  qa("#commBoard .comm-col[data-col='attention'] .comm-colhead span:first-child").forEach(s=>{
   if(/Attention/.test(s.textContent))s.childNodes.forEach(n=>{if(n.nodeType===3)n.textContent=n.textContent.replace("Attention","Needs action")});});
 }
 function processOrdersTable(){
  qa("#orders tr.order-detail:not([data-pv-next-done])").forEach(row=>{
   row.dataset.pvNextDone="1";
   const o=orders.find(x=>x.request_id===row.dataset.id);if(!o)return;
   const save=row.querySelector("[data-save-order]");if(save)save.textContent="Save commission";
   const acts=nextActions(o);if(!acts.length)return;
   const label=[...row.querySelectorAll(".order-section-label")].find(x=>/Update order/.test(x.textContent));
   const wrap=mk("div","pv-next");wrap.appendChild(mk("span","pv-next-label","Next action — fills the fields below, save to apply"));
   acts.forEach(([text,field,value])=>{
    const b=mk("button","btn alt",text);b.type="button";
    b.dataset.pvNext=o.request_id;b.dataset.pvField=field;b.dataset.pvValue=value;wrap.appendChild(b);});
   if(label)label.after(wrap);
  });
 }
 function wrapAdvanced(row,selectors){
  if(row.dataset.pvFiles)return;row.dataset.pvFiles="1";
  const nodes=[];
  selectors.forEach(sel=>qa(sel,row).forEach(n=>{
   const wrap=n.closest("[data-advanced-wrap]")||n.closest("label")||(n.tagName==="DIV"?n:n.parentElement);
   if(wrap&&!nodes.includes(wrap))nodes.push(wrap);}));
  if(!nodes.length)return;
  const d=mk("details","pv-files-advanced");
  const s=mk("summary","","Files & advanced");
  const grid=mk("div","pv-files-grid");d.append(s,grid);
  nodes[0].before(d);nodes.forEach(n=>grid.appendChild(n));
 }
 function processFreebies(){
  qa("#freebieRows .freebie-entry").forEach(row=>{
   wrapAdvanced(row,["[data-freebie-download]","[data-freebie-preview]","[data-freebie-cover]","[data-freebie-usage]"]);
   if(!q(".pv-row-summary",row)){
    const meta=q("[data-freebie-meta]",row);
    const file=q("[data-freebie-download]",row)?.value,cover=q("[data-freebie-cover]",row)?.value;
    const sum=mk("span","pv-row-summary",(file?"File attached":"No file yet")+" · "+(cover?"Cover set":"No cover"));
    if(meta)meta.after(sum);
   }
  });
 }
 function processAudio(){
  qa("#audioTrackRows .audio-track-row").forEach(row=>{
   wrapAdvanced(row,["[data-audio-cover]","[data-audio-preview-wrap]"]);
   const gain=q("[data-audio-gain-note]",row);
   if(gain&&/dB|RMS|gain/i.test(gain.textContent))gain.textContent="Volume matched automatically";
   if(!q(".pv-row-summary",row)){
    const src=q("[data-audio-src]",row)?.value,cover=q("[data-audio-cover]",row)?.value;
    const sum=mk("span","pv-row-summary",(src?"File attached":"No file yet")+" · "+(cover?"Cover set":"No cover"));
    const meta=q(".entry-meta",row);if(meta)meta.appendChild(sum);
   }
  });
 }
 function processIdentity(){
  const wrap=q("#identityFields");if(!wrap)return;
  if(!q(".pv-idn-tools",wrap)){
   const tools=mk("div","pv-idn-tools");
   const changed=mk("button","btn alt","Changed only");changed.type="button";changed.setAttribute("aria-pressed","false");
   const defaults=mk("button","btn alt","Empty / default only");defaults.type="button";defaults.setAttribute("aria-pressed","false");
   const most=mk("button","btn alt","Most edited");most.type="button";
   const apply=()=>{
    const c=changed.getAttribute("aria-pressed")==="true",d=defaults.getAttribute("aria-pressed")==="true";
    qa("[data-identity-card]",wrap).forEach(card=>{
     const fields=qa("[data-identity-field]",card);
     const custom=fields.some(f=>f.value.trim());
     card.hidden=(c&&!custom)||(d&&custom);});
    qa("[data-identity-group]",wrap).forEach(g=>{
     g.hidden=qa("[data-identity-card]",g).every(card=>card.hidden);
     if(!g.hidden&&(c||d))g.open=true;});
   };
   [changed,defaults].forEach(b=>b.addEventListener("click",()=>{
    const on=b.getAttribute("aria-pressed")!=="true";
    changed.setAttribute("aria-pressed","false");defaults.setAttribute("aria-pressed","false");
    b.setAttribute("aria-pressed",String(on));apply();}));
   most.addEventListener("click",()=>{
    const keys=["brand_name","slogan","cta_button","favicon_url","logo_url","hero_heading","home_heading"];
    let first=null;
    qa("[data-identity-card]",wrap).forEach(card=>{
     const hit=keys.some(k=>card.dataset.identityCard===k||card.dataset.identityCard.startsWith(k));
     card.hidden=!hit;if(hit&&!first)first=card;});
    qa("[data-identity-group]",wrap).forEach(g=>{
     g.hidden=qa("[data-identity-card]",g).every(card=>card.hidden);
     if(!g.hidden)g.open=true;});
    if(first)first.scrollIntoView({behavior:"smooth",block:"center"});
   });
   tools.append(changed,defaults,most);
   const note=q(".idn-note",wrap);if(note)note.after(tools);else wrap.prepend(tools);
   wrap.addEventListener("input",()=>setTimeout(()=>{processIdentityBadges();apply()},0));
  }
  processIdentityBadges();
 }
 function processIdentityBadges(){
  qa("#identityFields [data-identity-card]").forEach(card=>{
   const fields=qa("[data-identity-field]",card);if(!fields.length)return;
   const custom=fields.some(f=>f.value.trim());
   let badge=q(".pv-idn-badge",card);
   if(!badge){badge=mk("span","pv-idn-badge");
    const row=q(".idn-label-row",card)||card;row.appendChild(badge);}
   badge.textContent=custom?"Custom":"Default";badge.classList.toggle("is-custom",custom);
  });
 }
 function processMedia(){
  // Picker upload: upload then auto-select into origin field
  const overlay=q("#mediaOverlay");
  if(overlay&&!q("[data-pv-picker-upload]",overlay)){
   const label=mk("label","btn alt","Upload & use file");
   const input=document.createElement("input");input.type="file";input.hidden=true;
   input.accept="image/jpeg,image/png,image/webp,image/avif,.mp3,audio/mpeg";
   input.dataset.pvPickerUpload="1";label.appendChild(input);
   const toolbar=q(".media-toolbar",overlay);if(toolbar)toolbar.appendChild(label);
   input.addEventListener("change",async()=>{
    const file=input.files&&input.files[0];if(!file)return;
    label.firstChild.textContent="Uploading… ";
    try{
     const isAudio=/\.mp3$/i.test(file.name)||/^audio\//.test(file.type);
     const url=isAudio?await uploadAdminAudio(file):await uploadAdminImage(file,"portfolio");
     uploadPending=true;
     if(typeof mediaPickTarget!=="undefined"&&mediaPickTarget){
      mediaPickTarget.value=url;
      mediaPickTarget.dispatchEvent(new Event("input",{bubbles:true}));
      mediaPickTarget.dispatchEvent(new Event("change",{bubbles:true}));
     }
     if(typeof mediaSessionUploads!=="undefined")mediaSessionUploads.unshift({url,type:isAudio?"audio":"image"});
     closeMediaPicker();renderMedia();
     showToast("Uploaded and selected. Not live yet — save this page.");
    }catch(err){showToast(err.message||"Upload failed.","error")}
    finally{input.value="";label.firstChild.textContent="Upload & use file";syncDirtyBar()}
   });
  }
  qa("#mediaGrid .media-card:not([data-pv-use])").forEach(card=>{
   card.dataset.pvUse="1";
   const copy=q("[data-media-copy]",card);if(!copy)return;
   const url=copy.dataset.mediaCopy;
   const wrap=mk("div","pv-media-use");
   const sel=document.createElement("select");sel.setAttribute("aria-label","Use this file in");
   sel.innerHTML='<option value="">Use in…</option><option value="freebies">Freebies</option><option value="audio">Bottom Player</option><option value="cms">Works & Services</option><option value="identity">Site identity</option>';
   const btn=mk("button","btn alt","Go");btn.type="button";
   btn.addEventListener("click",()=>{
    if(!sel.value){showToast("Choose where to use this file first.");return}
    gotoPage(sel.value);
    showToast("Pick this file into its field, then save that page. URL: "+url);
    if(navigator.clipboard)navigator.clipboard.writeText(url).catch(()=>{});
   });
   wrap.append(sel,btn);
   const actions=q(".media-actions",card);if(actions)actions.appendChild(wrap);
   const used=q(".media-used",card);
   if(used&&/Not used yet/.test(used.textContent))used.textContent="Not used yet — not live until picked into a field and that page is saved.";
  });
 }
 function processUploadText(){
  qa("[data-upload-status],[data-freebie-upload-status],[data-audio-upload-status],.media-scope").forEach(e=>{
   if(/uploaded/i.test(e.textContent)&&!/not live/i.test(e.textContent)){
    e.textContent=e.textContent.replace(/\s*Save[^.]*\.?/i,"")+" Uploaded, not live yet — save this page.";
    uploadPending=true;
   }});
 }
 let simplifyObserver=null,simplifyScheduled=false;
 function processAll(){
  if(processing)return;processing=true;
  // Disconnect while transforming: processAll writes textContent/DOM itself,
  // and observing those writes retriggered processAll every frame (idle loop).
  if(simplifyObserver)simplifyObserver.disconnect();
  try{staticTransforms();processBoard();processOrdersTable();
   processFreebies();processAudio();processIdentity();processMedia();processUploadText();syncDirtyBar();}
  catch(e){console.warn("pvSimplify",e)}
  finally{processing=false;
   if(simplifyObserver)simplifyObserver.observe(document.body,{childList:true,subtree:true});}
 }
 simplifyObserver=new MutationObserver(()=>{if(processing||simplifyScheduled)return;
  simplifyScheduled=true;requestAnimationFrame(()=>{simplifyScheduled=false;processAll()})});
 simplifyObserver.observe(document.body,{childList:true,subtree:true});
 processAll();
})();

syncThemeToggle();notifyFromGlobal();
init();
