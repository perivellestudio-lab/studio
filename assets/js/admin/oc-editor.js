window.mountOCEditor = function(host, initial) {
  const avatar = host.querySelector('[data-cms-field="avatar_url"]')
  const panel = document.createElement('section')
  panel.className='oc-editor'
  const ranges=[['opacity','Pattern intensity',0,100],['zoom','Zoom',30,300],['x','Horizontal',-100,100],['y','Vertical',-100,100]]
  panel.innerHTML=`
    <input type="hidden" data-oc-value>
    <div class="oc-view"><strong>✦ OC Gallery</strong>
      <div class="oc-art"><img alt="Producer preview"><span>✦</span></div>
      <small>Upload a transparent PNG or WebP above for automatic colors and framing. Save producer to apply.</small>
    </div>
    <div class="oc-controls">
      <label>Background<select data-option="mode"><option value="auto">Auto</option><option value="custom">Custom</option><option value="none">None</option></select></label>
      <div><input data-option="c1" aria-label="Start color" type="color"> <input data-option="c2" aria-label="End color" type="color">
      <button type="button" class="btn alt" data-next>Shuffle</button></div>
      <label>Pattern<select data-option="pattern"><option value="0">Auto</option><option value="1">Halftone</option><option value="2">Sunburst</option><option value="3">Waveform</option><option value="4">Y2K sparkle</option><option value="5">Geometric</option><option value="6">Soft gradient</option></select></label>
      ${ranges.map(([k,label,min,max])=>`<label>${label}<input type="range" data-option="${k}" min="${min}" max="${max}"><output></output></label>`).join('')}
      <button type="button" class="btn alt" data-fit>Reset position</button>
    </div>`
  avatar.closest('.cms-upload-field').parentNode.insertBefore(panel,host.querySelector('.cms-advanced'))
  const value=panel.querySelector('[data-oc-value]')
  const img=panel.querySelector('img'), next=panel.querySelector('[data-next]')
  let m=PVOC.normalize(initial)
  function source(){
    const url=avatar.value.trim()
    img.hidden=true
    img.nextElementSibling.hidden=false
    if(/^https:\/\//i.test(url)) img.src=url
    else img.removeAttribute('src')
  }
  img.onload=()=>{img.hidden=false;img.nextElementSibling.hidden=true}
  function draw(edit=true){
    if(edit)value.value=JSON.stringify(m)
    PVOC.paint(img.parentNode,value.value?m:null)
    for(const input of panel.querySelectorAll('[data-option]')){
      const k=input.dataset.option
      input.value=m[k]
      input.disabled=(m.mode==='none'&&['c1','c2','opacity','pattern'].includes(k))||
        (k==='opacity'&&(m.pattern||m.autoPattern)===6)
      if(input.type==='range')input.nextElementSibling.textContent=m[k]+'%'
    }
    if(edit)value.dispatchEvent(new Event('change',{bubbles:true}))
  }
  avatar.addEventListener('change',source)
  avatar.addEventListener('oc-upload',e=>{m=PVOC.normalize(e.detail);source();draw()})
  panel.oninput=e=>{
    const k=e.target.dataset.option
    if(!k)return
    m[k]=['mode','c1','c2'].includes(k)?e.target.value:Number(e.target.value)
    if(k==='mode'&&m.mode==='auto')PVOC.generate(m)
    if(['c1','c2','pattern'].includes(k))m.mode='custom'
    draw()
  }
  next.onclick=()=>{m.seed=(m.seed+1)%6;PVOC.generate(m);draw()}
  panel.querySelector('[data-fit]').onclick=()=>{Object.assign(m,{x:0,y:0,zoom:100});draw()}
  value.value=initial?JSON.stringify(initial):''
  source()
  draw(false)
}
