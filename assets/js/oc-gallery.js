// Shared by the producer editor, gallery and profile. Only bounded values reach CSS.
window.PVOC = (() => {
'use strict'
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b))
function hex(rgb){return '#'+rgb.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('')}
function hue([r,g,b]){
 const top=Math.max(r,g,b),d=top-Math.min(r,g,b)
 return d<20?270:((top===r?(g-b)/d:top===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360
}
function color(h,s,l){
 l/=100;let a=s*Math.min(l,1-l)/100
 return hex([0,8,4].map(n=>{let k=(n+(h+720)/30)%12;return 255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))}))
}
async function analyze(src){
 const img=new Image();img.src=src;await img.decode()
 if(img.width*img.height>45000000)throw Error('Maximum 45 megapixels.')
 const c=document.createElement('canvas'),ratio=200/Math.max(img.width,img.height),w=c.width=Math.max(1,Math.round(img.width*ratio)),h=c.height=Math.max(1,Math.round(img.height*ratio)),ctx=c.getContext('2d')
 ctx.drawImage(img,0,0,w,h)
 const data=ctx.getImageData(0,0,w,h).data,bins=new Map()
 let left=w,right=-1,top=h,bottom=-1,count=0,edge=0,sum=0,outline=0,alpha=false
 for(let k=0;k<data.length;k+=4){
  const a=data[k+3];if(a<245)alpha=true;if(a<45)continue
  const x=k/4%w,y=Math.floor(k/4/w),r=data[k],g=data[k+1],b=data[k+2],key=(r>>5)*64+(g>>5)*8+(b>>5)
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
  if(!bins.has(key))bins.set(key,[0,0,0,0])
  const bin=bins.get(key);bin[0]+=r;bin[1]+=g;bin[2]+=b;bin[3]++
  const light=(.2126*r+.7152*g+.0722*b)/255
  sum+=light;count++
  if(!x||!y||x===w-1||y===h-1||data[k-1]<90||data[k+7]<90||data[k+3-w*4]<90||data[k+3+w*4]<90){edge++;outline+=light}
 }
 if(!count)throw Error('Empty image.')
 let samples=[]
 for(const bin of [...bins.values()].sort((a,b)=>b[3]-a[3])){
  const rgb=bin.slice(0,3).map(v=>v/bin[3])
  if(!samples.some(o=>Math.hypot(...rgb.map((v,i)=>v-o[i]))<58))samples.push(rgb)
  if(samples.length===5)break
 }
 const base=samples.find(rgb=>Math.max(...rgb)-Math.min(...rgb)>45)||samples[0]
 const side=Math.max(w,h),scale=clamp(.95*side/Math.max(right-left+1,bottom-top+1),1,3)
 return {h:hue(base),bright:(sum/count+outline/Math.max(1,edge))>1.05,sw:samples.map(hex),alpha,
 fit:{zoom:Math.round(scale*100),x:clamp(Math.round(50*scale*(w-left-right-1)/side),-100,100),y:clamp(Math.round(50*scale*(h-top-bottom-1)/side),-100,100)}}
}
function auto(m){
 const {h,bright}=m.analysis
 let base=h<22||h>342?327:h>295?269:h>240?310:h<85?22:h<179?175:211
 base+=[0,35,-31,100,-112,161][m.seed%6]
 m.c1=color(base,81,bright?48:82);m.c2=color(base-36,76,bright?23:63)
 m.autoPattern=1+((Math.round(h/32)+5+m.seed)%6)
}
function pattern(m){
 const tone=parseInt(m.c1.slice(1,3),16)*.3+parseInt(m.c1.slice(3,5),16)*.6+parseInt(m.c1.slice(5),16)*.1>158?'#401354':'#fff4ff'
 const svg=s=>'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="'+tone+'">'+s+'</svg>').replaceAll("'","%27")+'")'
 switch(m.pattern||m.autoPattern){
 case 1:return 'radial-gradient('+tone+' 17%,transparent 20%) 0 0/3% 3%'
 case 2:return 'repeating-conic-gradient(from 12deg at 50% 44%,'+tone+' 0deg 8deg,transparent 8deg 18deg)'
 case 3:return svg(Array.from({length:21},(_,k)=>'<path d="M-5 '+(k*5-6)+' q15 22 30 0 t30 0t30 0t30 0" fill="none" stroke="'+tone+'" stroke-width=".8"/>').join(''))+' center/cover'
 case 4:return svg('<path d="M25 3 Q27 22 44 25Q27 28 25 47Q23 28 6 25Q23 22 25 3M77 66L80 76 90 79 80 82 77 93 74 82 63 79 74 76Z"/><circle cx="80" cy="25" r="3"/>')+' 0 0/29% 29%'
 case 5:return 'conic-gradient('+tone+' 25%,transparent 25% 50%,'+tone+' 50% 75%,transparent 75%) 0 0/20% 20%'
 default:return 'none'
 }
}
function normalize(raw={}) {
 const m=raw||{}
 const number=(key,min,max,fallback)=>Number.isFinite(m[key])?clamp(Math.round(m[key]),min,max):fallback
 const tint=(key,fallback)=>typeof m[key]==='string'&&/^#[0-9a-f]{6}$/i.test(m[key])?m[key]:fallback
 return {mode:['custom','none'].includes(m.mode)?m.mode:'auto',
  h:number('h',0,360,300),bright:m.bright===true,seed:number('seed',0,5,0),
  c1:tint('c1','#d0acff'),c2:tint('c2','#614ec5'),pattern:number('pattern',0,6,0),
  autoPattern:number('autoPattern',1,6,4),opacity:number('opacity',0,100,28),
  x:number('x',-100,100,0),y:number('y',-100,100,0),zoom:number('zoom',30,300,100)}
}
function generate(m){
 const result={analysis:m,seed:m.seed}
 auto(result)
 Object.assign(m,{mode:'auto',c1:result.c1,c2:result.c2,autoPattern:result.autoPattern,pattern:0})
}
async function inspect(file){
 const url=URL.createObjectURL(file)
 try {
  const a=await analyze(url)
  const m=normalize({...a,...a.fit})
  generate(m)
  if(!a.alpha)m.mode='none'
  return m
 } finally {URL.revokeObjectURL(url)}
}
function paint(el,raw){
 const m=normalize(raw)
 el.classList.add('oc-art')
 el.style.background=m.mode==='none'?'transparent':'linear-gradient(135deg,'+m.c1+','+m.c2+')'
 el.style.setProperty('--oc-pattern',pattern(m))
 el.style.setProperty('--oc-strength',m.mode==='none'?0:m.opacity/100)
 el.style.setProperty('--oc-place','translate('+m.x+'%,'+m.y+'%) scale('+m.zoom/100+')')
 el.style.setProperty('--oc-fit',raw?'contain':'cover')
 el.style.setProperty('--oc-point',raw?'center':'50% 28%')
 return m
}
function gallery(grid,producers){
 const cards=Array.from(grid.children)
 cards.forEach((card,i)=>{
  const p=producers[i], art=card.querySelector('.team-avatar')
  const m=paint(art,p.oc)
  card.style.setProperty('--oc-accent',p.oc && m.mode!=='none' ? m.c1 : ['#be91ff','#ff94c4','#86caff','#ffb073'][i%4])
  const img=art.querySelector('img')
  if(img){
   const fallback=()=>{const initial=document.createElement('span');initial.className='team-initial';initial.textContent=Array.from(p.name||'?')[0];img.replaceWith(initial)}
   img.addEventListener('error',fallback,{once:true})
   if(img.complete&&!img.naturalWidth)fallback()
  }
 })
 const old=grid.previousElementSibling
 const tools=document.createElement('div')
 tools.className='oc-tools'
 tools.innerHTML=`
   <label class="oc-find">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="7"/><path d="m15 15 7 7"/></svg>
    <input type="search" placeholder="Find a producer" aria-label="Find a producer">
   </label>
   <select class="oc-filter" aria-label="Filter producers">
    <option value="">All producers</option>
   </select>
   <div class="oc-index">
    <svg aria-hidden="true" width="30" height="24" viewBox="0 0 30 24" stroke-linecap="round" stroke-width="3.6">
     <path stroke="#7545c8" d="M2 10v4m26-4v4M15 3v18"/><path stroke="#e43187" d="M8 6v12m13-11v10"/>
    </svg>
    <output aria-live="polite"></output><span class="oc-rule"></span>
    <button type="button" aria-label="Sort by producer name"></button>
   </div>
   <div class="oc-empty" hidden>No matching producers. <button type="button">Clear filters</button></div>`
 const search=tools.querySelector('input'),sort=tools.querySelector('.oc-index button'),count=tools.querySelector('output')
 const select=tools.querySelector('.oc-filter'),empty=tools.querySelector('.oc-empty')
 const specialties=new Map()
 const rows=cards.map((card,i)=>{
  const p=producers[i]
  const name=card.querySelector('h3').textContent.trim()
  const id='producer:'+(p.id||card.dataset.producerId)
  const filters=new Set([id])
  for(const label of Array.isArray(p.tags)?p.tags:[]){
   if(typeof label!=='string'||!label.trim())continue
   const tag='tag:'+label.trim().toLowerCase()
   filters.add(tag)
   if(!specialties.has(tag))specialties.set(tag,label.trim())
  }
  return {card,name,id,filters}
 })
 function addGroup(label,entries){
  if(!entries.length)return
  const group=document.createElement('optgroup')
  group.label=label
  entries.sort((a,b)=>a[1].localeCompare(b[1],'en',{sensitivity:'base',numeric:true}))
  for(const [id,name] of entries)group.append(new Option(name,id))
  select.append(group)
 }
 addGroup('Producer',rows.map(row=>[row.id,row.name]))
 addGroup('Specialty / genre',[...specialties])
 let order=0
 if(old?.matches('.oc-tools')){
  search.value=old.querySelector('input').value
  const previous=old.querySelector('.oc-filter')?.value
  if(previous && rows.some(row=>row.filters.has(previous)))select.value=previous
  order=Number(old.dataset.order)||0
  old.remove()
 }
 function filter(){
  const query=search.value.trim().toLowerCase()
  let visible=0
  for(const {card,name,filters} of rows){
   card.hidden=(select.value!==''&&!filters.has(select.value))||!name.toLowerCase().includes(query)
   if(!card.hidden)visible++
  }
  count.textContent='Producers ('+visible+')'
  empty.hidden=visible!==0
  grid.dataset.size=cards.length
 }
 function arrange(){
  tools.dataset.order=order
  const list=rows.slice()
  if(order)list.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true,sensitivity:'base'})*order)
  for(const {card} of list)grid.append(card)
  sort.textContent=order===1?'Sort Z–A ↑':'Sort A–Z ↓'
  sort.setAttribute('aria-label',order===1?'Sort by name Z to A':'Sort by name A to Z')
 }
 select.onchange=filter
 empty.querySelector('button').onclick=()=>{
  search.value=''
  select.value=''
  filter()
  search.focus()
 }
 search.oninput=filter
 sort.onclick=()=>{order=order===1?-1:1;arrange()}
 grid.before(tools)
 arrange()
 filter()
}
return {normalize,generate,inspect,paint,gallery}
})()
