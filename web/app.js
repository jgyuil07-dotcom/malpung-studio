'use strict'
const $=id=>document.getElementById(id), ctx=$('art').getContext('2d'),ov=$('overlay').getContext('2d')
const icons={
 file:'M5 3h9l5 5v13H5zM14 3v6h5M9 15h6m-3-3v6',folder:'M3 18V5h7l2 3h9v3M2 20l3-9h17l-3 9z',save:'M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-8h10v8',download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01',plus:'M5 12h14M12 5v14',minus:'M5 12h14',up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',undo:'M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2',redo:'M15 5l6 6-6 6m6-6H9a6 6 0 0 0-6 6v2',arrow:'M4 3l16 10-7 1-4 7z',scan:'M3 8V4h5m8 0h5v4m0 8v4h-5M8 20H3v-4M7 9h10m-5 0v7',text:'M4 7V4h16v3M12 4v16m-4 0h8',brush:'M9 15 19 3q4-1 2 3L11 17M9 15c-5-2-4 4-7 5 8 3 12-2 7-5Z',restore:'M4 4v6h6M4 10a9 9 0 1 1 0 6M12 8v5l3 2',erase:'M3 15 14 4l7 7-10 10H9zM8 10l7 7M9 21h12',compare:'M3 5h18v14H3zM12 2v20M6 15l3-3m6-3 3 3',eye:'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',fit:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M8 9h8v6H8z',spark:'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9M19 2v6m-3-3h6',pick:'M4 16 17 3l4 4-13 13-5 1zM12 5l7 7',image:'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8v1',close:'M5 5l14 14M5 19 19 5'}
const icon=n=>'<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[n]+'"/></svg>'
document.querySelectorAll('[data-i]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.i)))
const styles=['font','size','color','bold','align','leading','stroke','edge','angle']
let defaultStyle={font:'Malgun Gothic',size:0,color:'#182237',bold:true,align:'center',leading:1.22,stroke:0,edge:'#ffffff',angle:0}
let pages=[],index=0,selected=-1,mode='select',zoom=1,dx=0,dy=0,orig=false,hide=false,gesture=null,space=false,busy=false,changed=false,fonts=[],timer,jobId,stopping=false,example=false
const pg=()=>pages[index],layer=()=>pg()?.layers[selected],wait=n=>new Promise(r=>setTimeout(r,n)),clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
function say(s){clearTimeout(timer);$('toast').textContent=s;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,3900)}
const read=f=>new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(Error('파일을 읽을 수 없습니다.'));r.readAsDataURL(f)})
async function loadImage(url){
 if(!/^data:image\/(jpeg|png|webp);base64,/i.test(url))throw Error('지원하지 않는 이미지 형식입니다.')
 let im=new Image();im.src=url;await im.decode()
 if(im.width*im.height>50000000||Math.max(im.width,im.height)>32000)throw Error('5천만 화소 또는 한 변 32,000px를 초과합니다.')
 return im
}
function validateLayer(l){
 const rectOk=r=>r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.w>0&&r.h>0
 if(l&&['restore','paint'].includes(l.kind)&&Array.isArray(l.points)&&l.points.length&&
    l.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))&&Number.isFinite(l.radius))return
 if(!l||l.points||!['text','auto','erase','region','mask','image'].includes(l.kind)||!rectOk(l)||!rectOk(l.rect)||
    typeof l.source!=='string'||typeof l.text!=='string'||((l.kind==='image'||l.cover==='patch')&&!l.patch)){
  throw Error('레이어 정보가 손상됐습니다. 기존 작업을 유지합니다.')
 }
}
async function makePage(src,name,layers=[]){
 let im=await loadImage(src)
 if(!Array.isArray(layers))throw Error('손상된 레이어 목록')
 for(const l of layers){validateLayer(l);if(l.patch)l.bitmap=await loadImage(l.patch)}
 return {src,im,name,layers,undo:[],redo:[]}
}
function newLayer(box,text='',cover='off',kind='text'){
 return {...defaultStyle,kind,visible:true,source:'',text,cover,bg:'#ffffff',...box,rect:{...box}}
}
function snapshot(p){return p.layers.map(l=>({...l}))}
function checkpoint(){const p=pg();if(!p)return;p.undo.push(snapshot(p));if(p.undo.length>45)p.undo.shift();p.redo=[];dirty()}
function dirty(){changed=true;$('undo').disabled=!pg()?.undo.length;$('redo').disabled=!pg()?.redo.length}
function historyStep(dir){
 let p=pg(),a=dir?p?.redo:p?.undo,b=dir?p?.undo:p?.redo
 if(!a?.length)return
 clearGroup()
 b.push(snapshot(p));p.layers=a.pop();dirty();chooseLayer(Math.min(selected,p.layers.length-1));pageList()
}
function updatePageStatus(p,status){
 if(!p||!status)return
 const pending=p.layers.filter(l=>l.pending).length
 const reviews=p.layers.filter(l=>l.visible&&!l.hideWords&&(l.fit?.risk||l.fit?.review)&&!l.checked).length
 status.textContent=p.issue?'확인 필요':p.layers.length?'레이어 '+p.layers.length+(pending?' · 대기 '+pending:reviews?' · 원문 '+reviews:''):'준비'
 status.title=p.issue||(pending?'번역 대기 '+pending+'개':'원문 검토 '+reviews+'개 · 오른쪽 확인 목록에는 글자 크기와 겹침 등도 포함됩니다.')
}
function pageList(){
 $('pageList').replaceChildren();$('npage').textContent=pages.length
 pages.forEach((p,i)=>{
  const el=document.createElement('button');el.className='thumb'+(i===index?' current':'')
  let img=document.createElement('img');img.src=p.src;img.loading='lazy';img.draggable=false;el.title=p.name
  let n=document.createElement('b');n.textContent=String(i+1).padStart(2,'0')
  let nm=document.createElement('span');nm.textContent=(p.layers.length?'✓ ':'')+p.name
  el.append(img,n,nm);el.onclick=e=>markPage(e,p,i)
  if(picking){el.classList.toggle('marked',pageMarks.has(p));n.textContent=(pageMarks.has(p)?'✓ ':'□ ')+(i+1)}
  let status=document.createElement('small')
  updatePageStatus(p,status)
  el.append(status);el.draggable=true
  el.ondragstart=e=>e.dataTransfer.setData('text/malpung-page',String(i))
  el.ondragover=e=>e.preventDefault();el.ondrop=e=>{const from=e.dataTransfer.getData('text/malpung-page');if(from!==''){e.preventDefault();e.stopPropagation();movePage(Number(from),i)}}
  $('pageList').append(el)
 })
 for(const id of ['save','export','auto','all','delpage','fit','minus','plus','original','hideText'])$(id).disabled=!pg()
 $('up').disabled=index===0;$('down').disabled=index>=pages.length-1
 $('undo').disabled=!pg()?.undo.length;$('redo').disabled=!pg()?.redo.length
 pageControls()
 $('info').textContent=pg()?pg().im.width+' × '+pg().im.height+' px'+(example?' · 예제':''):'이미지 없음'
 $('pos').textContent=pg()? (index+1)+' / '+pages.length+' 페이지':''
}
function go(i){
 clearGroup()
 index=clamp(i,0,Math.max(0,pages.length-1));selected=-1;gesture=null;orig=false;hide=false
 const p=pg();$('empty').hidden=!!p;$('paper').hidden=!p
 if(p){for(const k of ['art','overlay']){$(k).width=p.im.width;$(k).height=p.im.height}fit()}
 setMode('select');pageList();chooseLayer(-1)
 $('pageList').querySelector('.current')?.scrollIntoView({block:'nearest'})
}
function setMode(m){
 if(mode==='mask'&&m!=='mask'&&typeof resetMask==='function')resetMask()
 $('maskBar').hidden=m!=='mask'
 mode=m;orig=false;hide=false
 document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===m))
 $('brushes').hidden=!['paint','restore'].includes(m)
 $('brushColor').hidden=$('pick').hidden=m==='restore';$('stage').style.cursor=m==='select'?'default':'crosshair'
 paint()
}
function position(){
 if(!pg())return
 const s=$('stage'),w=pg().im.width*zoom,h=pg().im.height*zoom
 dx=clamp(dx,-(s.clientWidth+w)/2+40,(s.clientWidth+w)/2-40);dy=clamp(dy,-(s.clientHeight+h)/2+40,(s.clientHeight+h)/2-40)
 Object.assign($('paper').style,{width:w+'px',height:h+'px',left:((s.clientWidth-w)/2+dx)+'px',top:((s.clientHeight-h)/2+dy)+'px'})
 $('scale').textContent=Math.round(zoom*100)+'%';handles()
}
function fit(){
 if(!pg())return
 zoom=Math.min(($('stage').clientWidth-48)/pg().im.width,($('stage').clientHeight-48)/pg().im.height,1.7);dx=dy=0;position()
}
function zoomBy(f,x=0,y=0){
 const next=clamp(zoom*f,.01,10),ratio=next/zoom;dx=x+(dx-x)*ratio;dy=y+(dy-y)*ratio;zoom=next;position()
}
function render(c,p,original=false,withoutText=false){
 c.clearRect(0,0,p.im.width,p.im.height);c.drawImage(p.im,0,0)
 if(!original&&p.layers.length)for(const plane of planes(p,withoutText))plane.draw(c)
}
function paint(){
 $('original').classList.toggle('active',orig);$('hideText').classList.toggle('active',hide)
 $('viewFlag').hidden=!(orig||hide);$('viewFlag').textContent=orig?'원본 비교 · O':'글자 숨김 · T'
 if(!pg())return
 render(ctx,pg(),orig,hide);handles();fitControls()
}
function handles(){
 ov.clearRect(0,0,ov.canvas.width,ov.canvas.height)
 if(orig||!pg())return
 if(mode==='mask'&&typeof traceMask==='function')traceMask()
 for(const l of marks)if(l.visible&&!l.points){
  ov.save();ov.strokeStyle='#007d79';ov.lineWidth=2/zoom;ov.strokeRect(l.x,l.y,l.w,l.h)
  ov.fillStyle='#007d79';ov.fillRect(l.x,l.y,22/zoom,17/zoom);ov.font='bold '+12/zoom+'px sans-serif';ov.fillStyle='white';ov.fillText(pg().layers.indexOf(l)+1,l.x+3/zoom,l.y+13/zoom);ov.restore()
 }
 let l=gesture?.box||layer()
 if(!l||l.points||l.visible===false)return
 const z=1/zoom
 ov.save();ov.strokeStyle='#008f83';ov.lineWidth=1.6*z;ov.fillStyle='#17d1b619'
 ov.fillRect(l.x,l.y,l.w,l.h);ov.strokeRect(l.x,l.y,l.w,l.h)
 if(!gesture?.box){ov.fillStyle='#fff';for(let a of [0,1])for(let b of [0,1]){let x=l.x+a*l.w-4*z,y=l.y+b*l.h-4*z;ov.fillRect(x,y,8*z,8*z);ov.strokeRect(x,y,8*z,8*z)}}
 ov.restore()
}
function layerList(){
 let arr=pg()?.layers||[],alerts=0;$('layers').replaceChildren();$('nlayer').textContent=arr.length
 for(let i=arr.length-1;i>=0;i--){
  let l=arr[i],row=document.createElement('div');row.className='layer'+(i===selected?' selected':'')+(l.visible?'':' off')
  let n=document.createElement('i');n.textContent=i+1
  let d=document.createElement('div'),b=document.createElement('b'),sm=document.createElement('small'),eye=document.createElement('button')
  b.textContent=l.text||l.imageName||(l.source?'번역 대기':({restore:'원본 복원',paint:'칠하기',erase:'배경 복원'}[l.kind]||'빈 글자 상자'))
  sm.textContent=l.source||({text:'직접 입력',auto:'자동 번역',region:'영역 번역'}[l.kind]||'배경 보정')
  eye.innerHTML=icon('eye');eye.title=l.visible?'숨기기':'보이기';eye.onclick=e=>{e.stopPropagation();checkpoint();l.visible=!l.visible;layerList();paint()}
  if(l.reference?.source===l.source&&l.reference)sm.textContent='작품 대조 · '+sm.textContent
  const issue=warning(l,arr)
  if(issue){alerts++;n.className='alertNum';n.title=issue;sm.textContent=issue+' · '+sm.textContent}
  if(grouping){n.textContent=(marks.has(l)?'✓':'□')+(i+1);row.classList.toggle('marked',marks.has(l))}
  sm.textContent=(l.skipT?'번역 제외 · ':l.manual?'직접 수정 · ':'')+(l.skipR?'지우기 제외 · ':'')+(l.hideWords?'글자 숨김 · ':'')+sm.textContent
  d.append(b,sm);row.append(n,d,eye);row.onclick=e=>markLayer(e,l,i);$('layers').append(row)
 }
 updatePageStatus(pg(),$('pageList').querySelector('.current small'))
 $('nextIssue').hidden=!alerts;$('nextIssue').textContent='확인 '+alerts
 $('nextIssue').title='원문·번역·글자 크기·겹침 등 전체 확인 대상 '+alerts+'개'
 layerControls();$('del').disabled=!layer();$('forward').disabled=!layer()||selected>=arr.length-1;$('backward').disabled=selected<=0
}
function chooseLayer(i){
 selected=i;let l=layer();layerList();$('editor').hidden=!l||!!l.points||l.kind==='image';$('imageEdit').hidden=l?.kind!=='image';$('tips').hidden=!$('editor').hidden||!$('imageEdit').hidden
 if(l?.kind==='image'){$('imageName').textContent=l.imageName;$('picTurn').value=l.angle;$('picAlpha').value=l.opacity??100}
 if(l&&!l.points){
  $('polish').disabled=!l.patch||l.kind==='image';$('logoRow').hidden=l.fit?.decor!=='logo';$('logoChoice').value=l.logoChoice||'caption'
  $('recoverLogo').hidden=l.fit?.decor!=='logo'||!!l.fit?.part
  $('source').value=l.source;$('translated').value=l.text
  for(const k of [...styles,'cover','bg'])if(k==='bold')$(k).classList.toggle('active',l.bold);else $(k).value=l[k]
  $('cover').options[0].disabled=!l.patch;$('bg').disabled=l.cover!=='color';$('autoSize').classList.toggle('active',!l.size)
  $('layers').querySelector('.selected')?.scrollIntoView({block:'nearest'})
 }
 paint()
}
function removeLayer(){if(!layer())return;checkpoint();pg().layers.splice(selected,1);chooseLayer(-1);pageList()}
function moveLayer(n){let a=pg()?.layers,i=selected+n;if(!a?.[i]||!layer())return;checkpoint();a.splice(i,0,a.splice(selected,1)[0]);chooseLayer(i)}
function editStyle(prop,value){
 let l=layer();if(!l||l.points||l.kind==='image')return;l[prop]=value
 if(prop==='source')l.checked=false
 if(prop==='cover')l.pending=false
 if(prop==='text'&&value.trim()&&l.pending&&l.patch){l.cover=normalCover(l);l.pending=false;$('cover').value=l.cover}
 if(prop==='text'){l.em=null;l.manual=!!value.trim()}
 if(styles.includes(prop)){
  defaultStyle[prop]=value
  for(const o of chosen())if(!o.points&&o.kind!=='image')o[prop]=value
 }
 $('autoSize').classList.toggle('active',!l.size);$('bg').disabled=l.cover!=='color';layerList();paint()
}
for(let k of [...styles,'bg','cover','source','translated']){
 let el=$(k)
 if(k==='bold'){el.onclick=()=>{checkpoint();editStyle('bold',!layer().bold);el.classList.toggle('active',layer().bold)};continue}
 el.onfocus=()=>el.dataset.undo='yes'
 el.oninput=()=>{
  if(!changed||el.dataset.undo!=='no'){checkpoint();el.dataset.undo='no'}
  let v=el.type==='number'?clamp(+el.value,+el.min,+el.max):el.value
  editStyle(k==='translated'?'text':k,v)
 }
 el.onchange=()=>el.dataset.undo='yes'
 if(k==='size')el.onblur=fitControls
}
$('autoSize').onclick=()=>{checkpoint();editStyle('size',0);fitControls()}
$('applyStyle').onclick=()=>{
 if(!layer())return;checkpoint()
 for(let l of pg().layers)if(!l.points&&l.kind!=='image')for(let k of [...styles,...extraKeys])l[k]=layer()[k]
 layerList();paint();say('현재 페이지에 글자 스타일을 적용했습니다.')
}

async function api(path,data={}){
 const body=JSON.stringify(data)
 const retryable=['received','cloud/status','stop'].includes(path)||(path==='run'&&data.requestId&&!data.ticket)
 for(let attempt=0;;attempt++){
  try{
   const r=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Malpung':'local'},body})
   const d=await r.json()
   if(!r.ok||d.error)throw Error(d.error||'로컬 처리기에 연결하지 못했습니다. 실행 파일을 다시 열어 주세요.')
   return d
  }catch(e){
   if(!(e instanceof TypeError||e instanceof SyntaxError))throw e
   if(!retryable||attempt>=2)throw e
   await wait(250*(attempt+1))
   if(path==='run')check()
  }
 }
}
function update(pct,msg){$('progress').querySelector('progress').value=pct;$('status').textContent=msg}
function cancel(){stopping=true;if(jobId)api('stop',{id:jobId}).catch(()=>{});$('cancel').disabled=true}
$('progress').oncancel=e=>{e.preventDefault();cancel()};$('cancel').onclick=cancel
function check(){if(stopping)throw Error('작업을 중단했습니다. 이미 처리된 페이지는 유지됩니다.')}
async function task(title,fn){
 if(busy)return
 busy=true;stopping=false;$('cancel').disabled=false
 $('what').textContent=title;update(0,'준비 중…');$('progress').showModal()
 try{await wait(20);await fn()}catch(e){say(stopping?'중단했습니다. 처리된 페이지는 유지됩니다.':e.message)}
 finally{jobId=null;busy=false;$('progress').close()}
}
async function processAI(body,i=0,n=1){
 check();let label=n>1?(i+1)+' / '+n+'장 · ':''
 update(i/n*100,label+(body.ticket?'OpenAI 요청 준비 중':body.texts?'대사 번역 중':'이미지 준비 중'))
 const id=crypto.randomUUID().replaceAll('-','')
 try{await api('run',{...body,requestId:id})}
 catch(e){
  // A paid request may already have been accepted. Only poll its original ID.
  if(!body.ticket||!(e instanceof TypeError||e instanceof SyntaxError))throw e
  update(i/n*100,label+'기존 유료 요청 확인 중')
 }
 jobId=id
 let retry=0
 if(stopping){await api('stop',{id});check()}
 while(true){
  check();await wait(150);check()
  let job
  try{
   job=await api('poll',{id})
   retry=0
  }catch(e){
   if((e instanceof TypeError||e instanceof SyntaxError)&&retry++<4){
    update(i/n*100,label+'처리 결과 다시 확인 중 · '+retry)
    await wait(retry*350);continue
   }
   api('received',{id}).catch(()=>{})
   throw e
  }
  check()
  update((i+job.percent/100)*100,label+job.message)
  if(job.result){jobId=null;await api('received',{id}).catch(()=>{});return job.result}
 }
}
function autoBlock(b,type,p=pg()){
 const {x,y,w,h}=b,l=newLayer({x,y,w,h},b.text,'patch',type)
 l.source=b.source;l.patch=b.patch;l.reference=b.reference
 if(type!=='erase'&&b.fit)installFit(l,b.fit,Number($('typeScale').value)/100)
 return l
}
// Translation, OCR-only and proofreading workflows live in studio.js.
function pt(e){
 const r=$('paper').getBoundingClientRect()
 return [clamp(Math.round((e.clientX-r.left)/zoom),0,pg().im.width),clamp(Math.round((e.clientY-r.top)/zoom),0,pg().im.height)]
}
function dragbox(x0,y0,x,y){return {x:Math.min(x,x0),y:Math.min(y,y0),w:Math.abs(x-x0),h:Math.abs(y-y0)}}
const stage=$('stage')
stage.onpointerdown=e=>{
 if(!pg()||gesture||busy||e.target.closest('button,input,#brushes')||e.button===2)return
 const [x,y]=pt(e),p=pg()
 stage.setPointerCapture(e.pointerId)
 const base={x,y,cx:e.clientX,cy:e.clientY}
 if(e.button===1||space||orig){gesture={...base,op:'pan',dx,dy};stage.style.cursor='grabbing';return}
 if(e.target!==$('overlay')){clearGroup();chooseLayer(-1);return}
 if(mode==='mask'){maskDown(e,x,y);return}
 if(mode==='select'){
  let l=layer()
  if(l?.visible&&!l.points&&!e.ctrlKey&&!grouping){
   for(let u of [0,1])for(let v of [0,1])if(Math.abs(x-l.x-l.w*u)<10/zoom&&Math.abs(y-l.y-l.h*v)<10/zoom){
    gesture={...base,op:'resize',px:measureType(ctx,l).px,initial:l.h,ax:l.x+l.w*(1-u),ay:l.y+l.h*(1-v)};return
   }
  }
  let i=p.layers.findLastIndex(l=>l.visible&&!l.points&&x>=l.x&&x<=l.x+l.w&&y>=l.y&&y<=l.y+l.h)
  if(i>=0&&(e.ctrlKey||grouping||e.shiftKey)){markLayer(e,p.layers[i],i);return}
  clearGroup();chooseLayer(i);l=layer()
  if(i<0){gesture={...base,op:'marquee',box:dragbox(x,y,x,y)};return}
  if(l)gesture={...base,op:'move',lx:l.x,ly:l.y}
 }else if(['paint','restore'].includes(mode)){
  checkpoint();p.layers.push({kind:mode,visible:true,color:$('brushColor').value,radius:+$('brushSize').value,points:[[x,y]]})
  gesture={...base,op:'draw'};chooseLayer(p.layers.length-1)
 }else {chooseLayer(-1);gesture={...base,op:mode,box:dragbox(x,y,x,y)}}
}
stage.onpointermove=e=>{
 let g=gesture;if(!pg())return
 const [x,y]=pt(e)
 if(!g){
  if(mode==='select'&&!space){
   let l=layer(),cursor='default'
   if(l?.visible&&!l.points)for(let a of [0,1])for(let b of [0,1])if(Math.abs(x-l.x-a*l.w)*zoom<10&&Math.abs(y-l.y-b*l.h)*zoom<10)cursor=a===b?'nwse-resize':'nesw-resize'
   if(cursor==='default'&&pg().layers.some(l=>l.visible&&!l.points&&x>=l.x&&x<=l.x+l.w&&y>=l.y&&y<=l.y+l.h))cursor='move'
   stage.style.cursor=cursor
  }
  return
 }
 if(g.op==='pan'){dx=g.dx+e.clientX-g.cx;dy=g.dy+e.clientY-g.cy;position();return}
 if(g.op==='mask'){g.path.push([x,y]);handles();return}
 if(g.box){g.box=dragbox(g.x,g.y,x,y);handles();return}
 if(!layer())return
 if(!g.saved&&g.op!=='draw'){checkpoint();g.saved=true}
 let l=layer()
 if(g.op==='draw')l.points.push([x,y])
 if(g.op==='move'){l.x=clamp(g.lx+x-g.x,0,Math.max(0,pg().im.width-l.w));l.y=clamp(g.ly+y-g.y,0,Math.max(0,pg().im.height-l.h))}
 if(g.op==='resize'){
  let box=dragbox(g.ax,g.ay,x,y)
  if(box.w>=9&&box.h>=9){Object.assign(l,box);if(e.shiftKey&&l.kind!=='image')l.size=clamp(Math.round(g.px*l.h/g.initial),3,500)}
 }
 if(l.kind==='text')l.rect={x:l.x,y:l.y,w:l.w,h:l.h}
 paint()
}
stage.onpointerup=e=>{
 const g=gesture;gesture=null
 if(!g)return
 stage.style.cursor=mode==='select'?'default':'crosshair'
 if(g.op==='mask'){finishMask(g.path.concat([pt(e)]));return}
 if(g.box){
  const [x,y]=pt(e),b=dragbox(g.x,g.y,x,y);handles()
  if(g.op==='maskRect'){finishMask([[g.x,g.y],[x,y]]);return}
  if(g.op==='marquee'){
   if(b.w>5&&b.h>5){pg().layers.forEach(l=>{if(!l.points&&l.visible&&overlapArea(l,b))marks.add(l)});grouping=!!marks.size;chooseLayer(pg().layers.indexOf([...marks].at(-1)))}
  }else if(g.op==='text'){
   if(Math.min(b.w,b.h)<9){b.w=Math.min(260,pg().im.width*.32);b.h=Math.min(98,pg().im.height*.16);b.x=clamp(x-b.w/2,0,pg().im.width-b.w);b.y=clamp(y-b.h/2,0,pg().im.height-b.h)}
   checkpoint();pg().layers.push(newLayer(b,'새 글자'));setMode('select');chooseLayer(pg().layers.length-1);$('translated').select();pageList()
  }else if(b.w>=8&&b.h>=8)translatePage(false,b,g.op==='erase')
  else say('영역을 드래그해서 지정하세요.')
 }else if(g.op==='draw')pageList()
 else if(g.saved)layerList()
}
stage.onpointercancel=()=>{gesture=null;paint()}
stage.ondblclick=()=>{if(mode==='mask'&&$('shape').value==='poly')$('closePoly').click();if(mode==='select'&&layer()&&!layer().points)$('translated').select()}
stage.onwheel=e=>{
 if(!pg())return
 e.preventDefault()
 if(e.ctrlKey&&mode==='mask'){$('diameter').value=+$('diameter').value-4*Math.sign(e.deltaY);return}
 if((e.ctrlKey||e.shiftKey)&&mode==='select'&&layer()&&!gesture){bumpSize(-Math.sign(e.deltaY));return}
 if(e.ctrlKey&&['restore','paint'].includes(mode)){$('brushSize').value=+$('brushSize').value-4*Math.sign(e.deltaY);$('brushSize').oninput();return}
 const s=stage.getBoundingClientRect();zoomBy(e.deltaY<0?1.13:1/1.13,e.clientX-s.left-s.width/2,e.clientY-s.top-s.height/2)
}
$('brushSize').oninput=()=>$('brushPx').textContent=$('brushSize').value+' px'
$('pick').onclick=async()=>{try{$('brushColor').value=(await new EyeDropper().open()).sRGBHex}catch(e){if(e.name!=='AbortError')say('크롬에서 색 추출을 지원합니다.')}}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode))
$('original').onclick=()=>{orig=!orig;paint()};$('hideText').onclick=()=>{hide=!hide;orig=false;paint()}
$('undo').onclick=()=>historyStep(false);$('redo').onclick=()=>historyStep(true)
$('auto').onclick=()=>translatePage();$('all').onclick=()=>translatePage(true)
$('del').onclick=removeChosen;$('forward').onclick=()=>moveLayer(1);$('backward').onclick=()=>moveLayer(-1)
$('up').onclick=()=>shiftPages(-1);$('down').onclick=()=>shiftPages(1)
$('delpage').onclick=deletePages
$('plus').onclick=()=>zoomBy(1.2);$('minus').onclick=()=>zoomBy(1/1.2);$('fit').onclick=fit
window.onresize=fit
function cleanName(name){return (name.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'').slice(0,96).replace(/[ .]+$/,'').replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i,'_$1$2')||'말풍 작업')}
function saveFile(blob,name){
 let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function saveProject(){
 if(!pages.length)return
 try{
 const list=pages.map(({src,name,layers})=>({src,name,layers:layers.map(({bitmap,...l})=>l)}))
 const parts=['{"version":1,"langs":',JSON.stringify(langs),',"title":',JSON.stringify($('title').value),',"style":',JSON.stringify(projectStyle),',"fonts":',JSON.stringify(fonts),',"pages":[']
 list.forEach((p,i)=>{if(i)parts.push(',');parts.push(JSON.stringify(p))});parts.push(']}')
 saveFile(new Blob(parts,{type:'application/octet-stream'}),cleanName($('title').value)+'.malpung')
 changed=false;say('작업 파일 다운로드를 요청했습니다. 저장 여부는 브라우저에서 확인하세요.')
 }catch(e){say(e.message)}
}
$('save').onclick=saveProject
$('export').onclick=()=>{$('scope').value=pageMarks.size?'picked':'all';$('output').showModal()}
$('download').onclick=()=>{
 $('output').close()
 task('이미지 내보내기',async()=>{
  let out=[],list=$('scope').value==='one'?[pg()]:$('scope').value==='picked'?picked():pages,fmt=$('format').value,stem=cleanName($('title').value)
  for(let i=0;i<list.length;i++){
   check();let p=list[i];update(i/list.length*80,'이미지 변환 · '+(i+1)+' / '+list.length)
   if(fmt==='psd'){out.push({name:stem+'_'+String(pages.indexOf(p)+1).padStart(3,'0')+'.psd',blob:await layeredPSD(p)});continue}
   let c=document.createElement('canvas');c.width=p.im.width;c.height=p.im.height
   let cc=c.getContext('2d');render(cc,p)
   if(fmt==='jpeg'){cc.globalCompositeOperation='destination-over';cc.fillStyle='white';cc.fillRect(0,0,c.width,c.height)}
   let blob=await new Promise(r=>c.toBlob(r,'image/'+fmt,.95));if(!blob)throw Error('이미지를 변환하지 못했습니다.')
   c.width=1
   out.push({name:stem+'_'+String(pages.indexOf(p)+1).padStart(3,'0')+'.'+(fmt==='jpeg'?'jpg':fmt),blob})
  }
  check()
  if(out.length===1)saveFile(out[0].blob,out[0].name)
  else {let z=await zipPages(out,f=>update(80+f*20,'ZIP 묶기 · '+Math.round(f*100)+'%'));check();saveFile(z,stem+'.zip')}
  say('다운로드를 요청했습니다.')
 })
}
const fontFaces=new Map()
async function prepareFont(f){
 if(!/^data:[\w.+\/-]*;base64,/.test(f.data)||!/^mpfont[0-9a-z]+$/.test(f.id))throw Error('지원하지 않는 글꼴입니다.')
 return new FontFace(f.id,'url('+f.data+')').load()
}
function installFont(f,face){
 if(fontFaces.has(f.id))return
 document.fonts.add(face);fontFaces.set(f.id,face)
 $('font').add(new Option(f.name,f.id));fonts.push(f)
}
async function addFont(f){installFont(f,await prepareFont(f))}
$('fontUpload').onclick=()=>$('fontFile').click()
$('fontFile').onchange=async e=>{
 let f=e.target.files[0];e.target.value='';if(!f)return
 try{
  let id='mpfont'+Date.now();await addFont({id,name:f.name,data:await read(f)})
  checkpoint();$('font').value=id;editStyle('font',id)
 }catch(e){say('글꼴을 추가하지 못했습니다.')}
}
function clearFonts(){
 for(const face of fontFaces.values())document.fonts.delete(face)
 fontFaces.clear()
 for(let f of fonts){let o=[...$('font').options].find(o=>o.value===f.id);o?.remove()}fonts=[];defaultStyle.font='Malgun Gothic'}
function canReplace(){return !changed||confirm('저장하지 않은 편집 내용이 사라집니다. 계속할까요?')}
$('new').onclick=()=>{if(canReplace()){pages=[];example=false;clearFonts();languageUI();loadStyle();$('title').value='제목 없음';changed=false;go(0)}}
$('title').oninput=dirty
async function openFiles(files){
 if(!files.length||busy)return
 const project=files.find(f=>/\.malpung$/i.test(f.name))
 if(project&&files.length>1)return say('작업 파일은 한 번에 하나만 열어 주세요.')
 if((project||example)&&!canReplace())return
 await task('파일 열기',async()=>{
  if(project){
   let d
   try{d=JSON.parse(await project.text())}catch{throw Error('작업 파일을 읽을 수 없습니다. 기존 작업을 유지합니다.')}
   if(!d||d.version!==1||!Array.isArray(d.pages)||!d.pages.length||d.pages.some(p=>!p||!Array.isArray(p.layers)||typeof p.name!=='string')||!Array.isArray(d.fonts??[]))throw Error('올바른 말풍 작업 파일이 아닙니다.')
   let arr=[]
   for(const p of d.pages){check();arr.push(await makePage(p.src,p.name,p.layers));update(arr.length/d.pages.length*100,'페이지 '+arr.length)}
   const prepared=[]
   for(const f of d.fonts||[]){check();prepared.push([f,await prepareFont(f)])}
   check()
   clearFonts();for(const [f,face] of prepared)installFont(f,face)
   languageUI(d.langs);pageMarks.clear();picking=false;pages=arr;example=false;changed=false;$('title').value=d.title;loadStyle(d.style);go(0)
  }else{
   const arr=[]
   for(let f of files){
    check();update(arr.length/files.length*100,f.name)
    if(!/^image\/(jpeg|webp|png)$/.test(f.type))throw Error('JPG, PNG, WebP만 지원합니다.')
    arr.push(await makePage(await read(f),f.name))
   }
   if(example){pages=[];example=false;clearFonts()}
   let first=pages.length
   if(!first)$('title').value=cleanName(arr[0].name.replace(/\.[^.]+$/,''))
   pages.push(...arr);dirty();go(first)
  }
 })
}
for(let k of ['open','add','choose'])$(k).onclick=()=>$('files').click()
$('files').onchange=e=>{let a=[...e.target.files];e.target.value='';openFiles(a)}
window.ondragover=e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))stage.classList.add('dragover')}
window.ondragleave=e=>{if(!e.relatedTarget)stage.classList.remove('dragover')}
window.ondrop=e=>{e.preventDefault();stage.classList.remove('dragover');openFiles([...e.dataTransfer.files])}
window.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();openFiles([...e.clipboardData.files])}}
window.onbeforeunload=e=>{if(changed&&pages.length){e.preventDefault();e.returnValue=''}}
window.onkeydown=e=>{
 if(document.querySelector('dialog[open]')||e.isComposing||busy)return
 let k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey
 if(ctrl&&k==='s'){e.preventDefault();saveProject();return}
 if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)){if(k==='escape')e.target.blur();return}
 if(!pg()||gesture)return
 if(deskKeys(e,k,ctrl))return
 if(ctrl&&k==='z'){e.preventDefault();historyStep(e.shiftKey);return}
 if(ctrl)return
 if(mode==='select'&&layer()?.visible&&!layer().points&&layer().kind!=='erase'){
  if(k.startsWith('arrow')){e.preventDefault();nudge(k,e.shiftKey);return}
  if(k==='enter'){e.preventDefault();$('translated').select();return}
 }
 if(k===' '){e.preventDefault();space=true;stage.style.cursor='grab';return}
 let m={v:'select',b:'text',r:'region',p:'paint',x:'erase',e:'restore'}[k]
 if(m)setMode(m)
 else if(k==='escape'){setMode('select');chooseLayer(-1)}
 else if(k==='o')$('original').click()
 else if(k==='t')$('hideText').click()
 else if(k==='a'||k==='arrowleft')go(index-1)
 else if(k==='d'||k==='arrowright')go(index+1)
 else if(k==='delete')removeChosen()
 else if(k==='0')fit()
}
window.onkeyup=e=>{if(e.key===' '){space=false;stage.style.cursor=mode==='select'?'default':'crosshair'}}
window.onblur=()=>space=false
$('help').onclick=()=>$('guide').showModal()
$('guideText').innerHTML='<p><b>01 · 열기</b><br>JPG, PNG, WebP를 끌어 놓거나 Ctrl+V로 붙여넣으세요. 처음 여는 이미지는 예제를 대신합니다. 페이지는 끌어서 순서를 바꿉니다.</p><p><b>02 · 번역</b><br>이 페이지 번역 또는 전체 번역을 누르세요. 영역 번역(R)은 원본 위의 사각형 안을 다시 인식합니다. 원문을 직접 고친 뒤 다시 번역할 수도 있습니다.</p><p><b>03 · 다듬기</b><br>글자 상자를 끌어 이동하고 모서리로 크기를 조절합니다. 글자(B) · 칠하기(P) · 복원(E) · 배경 지우기(X) · 선택(V). 복원은 글자 위에도 원본을 다시 드러냅니다.</p><p><b>04 · 확인하고 저장</b><br>O 원본 · T 글자 숨기기 · F 크게 보기 · 0 맞춤 · 휠 확대 · 스페이스+드래그 이동 · A/D 페이지 · Ctrl+Z 실행 취소. Ctrl+S로 편집 파일을 저장하고 내보내기로 완성본을 저장하세요.</p><p><b>05 · AI 설정</b><br>장르, 기본 말투와 인물별 지침을 설정하세요. 단계별 작업 → 대사만 번역은 글자 위치와 서식을 유지합니다. 기본 번역은 비상업용 로컬 모델입니다. OpenAI 요청은 전송 전에 확인하며 선택 영역 다시 인식과 API 대패질에서만 이미지가 전송됩니다.</p>'
$('nextIssue').onclick=()=>{
 const items=pg().layers
 for(let j=1;j<=items.length;j++){
  let i=(selected+j)%items.length
  if(warning(items[i],items)){
   setMode('select');chooseLayer(i)
   const l=items[i];dx=(pg().im.width/2-l.x-l.w/2)*zoom;dy=(pg().im.height/2-l.y-l.h/2)*zoom;position()
   say(warning(l,items)+' · '+(l.role||'글자')+' · '+(i+1)+'번 레이어')
   break
  }
 }
}
$('openFit').onclick=()=>$('fitDialog').showModal()
$('markRead').onclick=()=>{checkpoint();layer().checked=true;chooseLayer(selected)}
$('fitOne').onclick=()=>refit('one')
$('typeDown').onclick=()=>bumpSize(-1)
$('typeUp').onclick=()=>bumpSize(1)
$('applyFit').onclick=()=>{$('fitDialog').close();refit($('fitScope').value)}
$('guideText').insertAdjacentHTML('beforeend','<p><b>06 · 자동 식자</b><br>기본 배치는 번역할 때 적용됩니다. 자동 식자에서 크기와 그림 보호를 설정하세요. 확인 버튼으로 검토 대상을 순회합니다. 상자를 선택한 뒤 Ctrl+휠로 크기, 방향키로 위치를 조절합니다. Shift+방향키는 10px씩 움직입니다. Enter로 대사를 편집합니다.</p>')
$('guideText').insertAdjacentHTML('beforeend','<p><b>07 · 여러 장과 여러 레이어</b><br>Ctrl+클릭은 개별 선택, Shift+클릭은 범위 선택입니다. 선택한 페이지를 번역·이동·삭제·저장할 수 있습니다. 선택 작업에서 여러 레이어의 번역과 지우기를 관리하세요. 페이지 전체를 새로 인식하면 기존 자동 레이어도 교체됩니다.</p><p><b>08 · 글자와 그림</b><br>서식·프리셋에서 모양을 설정합니다. Shift+숫자로 프리셋을 적용합니다. 선택 작업 → 글자를 그림으로 변환하면 원근 변형과 부분 분리를 할 수 있습니다. 원래 글자는 숨겨집니다. Q로 보조 도구를 표시하거나 숨기세요.</p><p><b>09 · 복원과 언어</b><br>말풍선 찾기로 밝은 빈 곳을 누르거나 영역 도구에서 모양을 고르세요. 선택 작업에서 원문 다시 인식과 대사 번역을 순서대로 누르세요. 언어 표시는 PC 번역 언어 선택 버튼입니다. 자동 인식은 일본어만 지원합니다.</p>')
async function demo(){pages=[await makePage(makeSample(),'노을 역에서.png')];example=true;changed=false;$('title').value='노을 역에서 · 연습용';go(0)}
$('demo').onclick=demo
let reviewRows=[]
$('review').onclick=()=>{
 reviewRows=[];$('reviewBody').replaceChildren();$('reviewMsg').textContent='';$('pasteArea').hidden=true;$('pasteInput').value=''
 pages.forEach((p,i)=>p.layers.forEach((l,j)=>{
  if(l.points||(!l.text&&!l.source))return
  const id=(i+1)+'-'+(j+1),div=document.createElement('div'),num=document.createElement('b'),src=document.createElement('span'),area=document.createElement('textarea')
  num.textContent='['+id+']';src.textContent=l.source||'직접 입력';area.value=l.text;area.rows=2;area.maxLength=1200
  div.append(num,src,area);$('reviewBody').append(div);reviewRows.push({id,p,l,area})
 }))
 if(!reviewRows.length)return say('번역하거나 직접 추가한 대사가 없습니다.')
 $('reviewCount').textContent=pages.length+'페이지 · '+reviewRows.length+'개 대사'
 $('reviewBox').showModal()
}
$('exitReview').onclick=()=>$('reviewBox').close()
$('copyLines').onclick=async()=>{
 const s=reviewRows.filter(r=>r.l.source).map(r=>'['+r.id+'] '+r.l.source.replace(/\s+/g,' ')).join('\n')
 if(!s){$('reviewMsg').textContent='복사할 원문이 없습니다.';return}
 try{await navigator.clipboard.writeText(s);$('reviewMsg').textContent='원문만 복사했습니다.'}
 catch{$('pasteArea').hidden=false;$('pasteInput').value=s;$('pasteInput').select();$('reviewMsg').textContent='Ctrl+C로 복사하세요.'}
}
$('pasteLines').onclick=()=>{$('pasteArea').hidden=!$('pasteArea').hidden;if(!$('pasteArea').hidden)$('pasteInput').focus()}
$('parse').onclick=()=>{
 const pairs=new Map()
 for(let line of $('pasteInput').value.split(/\r?\n/)){
  if(!line.trim())continue
  const m=line.trim().match(/^\[(\d+-\d+)\]\s*(.+)$/)
  if(!m||!reviewRows.some(r=>r.id===m[1])||pairs.has(m[1])||m[2].length>1200){
   $('reviewMsg').textContent='번호나 중복을 확인하세요. '+line.slice(0,19);return
  }
  pairs.set(m[1],m[2])
 }
 for(const r of reviewRows)if(pairs.has(r.id))r.area.value=pairs.get(r.id)
 $('reviewMsg').textContent=pairs.size+'개를 채웠습니다. 확인 후 적용하세요.';$('pasteArea').hidden=true
}
$('applyReview').onclick=()=>{
 const edited=new Set()
 for(const {p,l,area} of reviewRows){
  if(l.text===area.value)continue
  if(!edited.has(p)){edited.add(p);p.undo.push(snapshot(p));if(p.undo.length>45)p.undo.shift();p.redo=[]}
  l.text=area.value;l.em=null;l.manual=!!l.text.trim()
 }
 if(edited.size){dirty();chooseLayer(selected)}
 $('reviewBox').close();say(edited.size+'페이지 수정 · 실행 취소는 페이지별로 가능합니다.')
}
$('reviewBox').onclose=()=>{reviewRows=[];$('reviewBody').replaceChildren();$('pasteInput').value=''}
function heartbeat(){api('ping').then(()=>{$('device').className='device';$('device').innerHTML='<i></i> 로컬 연결'}).catch(()=>{$('device').className='device failed';$('device').textContent='연결 끊김 · 앱 재실행'})}
heartbeat();setInterval(heartbeat,20000);demo().catch(()=>{go(0);say('예제 대신 작업할 이미지를 열어 주세요.')})
