'use strict'
const options={
 font:['글꼴','font'],color:['글자색','color'],bold:['굵게','check'],italic:['기울임','check'],
 underline:['밑줄','check'],strike:['취소선','check'],vertical:['세로쓰기','check'],shadow:['그림자','check'],
 align:['정렬',{left:'왼쪽',center:'가운데',right:'오른쪽'}],valign:['세로 위치',{middle:'중앙',top:'위',bottom:'아래'}],
 leading:['행간',.8,3,.05],spacing:['자간',-4,40],stretch:['너비 %',35,250],skew:['기울기 °',-45,45],
 angle:['회전 °',-180,180],arc:['휘기 px',-200,200],stroke:['외곽선',0,50],edge:['외곽선 색','color'],
 opacity:['불투명 %',0,100],shadowColor:['그림자색','color'],blur:['흐림',0,50],offset:['그림자 거리',-40,40]
}
const extraKeys=Object.keys(options).filter(k=>!styles.includes(k))
const baseLook={...defaultStyle,valign:'middle',stretch:100,opacity:100,shadowColor:'#172839',blur:3,offset:3,arc:0,spacing:0,skew:0}
let shelf={presets:[],colors:[],map:{},favorites:[]},focusRange=null
try{Object.assign(shelf,JSON.parse(localStorage.getItem('letterStyles')||'{}'))}catch{}
const persistShelf=()=>localStorage.setItem('letterStyles',JSON.stringify(shelf))
function lettering(c,l){
 if(!l.text)return
 c.save();c.translate(l.x+l.w/2,l.y+l.h/2);c.rotate((l.angle||0)*Math.PI/180)
 c.globalAlpha=(l.opacity??100)/100
 if(l.shadow){c.shadowColor=l.shadowColor||'#182237';c.shadowBlur=l.blur??3;c.shadowOffsetX=c.shadowOffsetY=l.offset??3}
 const {px,lines}=measureType(c,l)
 setFace(c,l,px);c.textAlign='left';c.textBaseline='middle';c.lineJoin='round';c.strokeStyle=l.edge;c.lineWidth=2*l.stroke
 const sx=l.stretch/100||1
 c.transform(sx,0,-Math.tan((l.skew||0)*Math.PI/180),1,0,0)
 // Draw all outlines first so neighbouring glyphs keep their fill.
 for(const outline of (l.stroke?[true,false]:[false])){
 let pos=0
 const run=(s,x,y)=>outline?c.strokeText(s,x,y):c.fillText(s,x,y)
 lines.forEach((line,i)=>{
  const len=l.vertical?uprightSpan(line,px,l):c.measureText(line).width,span=l.vertical?l.h:l.w/sx,depth=l.vertical?l.w/sx:l.h
  const lineHeight=px*l.leading
  const start=l.align==='left'?-span/2:l.align==='right'?span/2-len:-len/2
  const offset=(i-(lines.length-1)/2)*lineHeight+({top:-1,bottom:1}[l.valign]||0)*(depth-px-lineHeight*(lines.length-1))/2
  const y=offset-px*.04
  c.fillStyle=l.color
  if(!l.vertical&&!l.arc&&!l.em)run(line,start,y)
  else{
   let x=start
   pos=Math.max(pos,l.text.indexOf(line,pos))
   for(const ch of line){
    const step=l.vertical?uprightStep(ch,px,l):c.measureText(ch).width,mid=x+step/2,t=(mid-start)/Math.max(1,len)*2-1
    const em=l.em&&l.em.text===l.text&&pos>=l.em.a&&pos<l.em.b
    c.save()
    if(em){c.fillStyle=l.em.color;setFace(c,{...l,bold:true},px*1.15)}
    if(l.vertical)c.translate(-offset,mid)
    else{c.translate(mid,y+(l.arc||0)*(t*t-1));if(l.arc)c.rotate(Math.atan(4*l.arc*t/Math.max(1,len)))}
    run(ch,-c.measureText(ch).width/2,0);c.restore()
    x+=step;pos+=ch.length
   }
  }
  if(!outline)for(const dy of [l.underline?px*.5:null,l.strike?0:null])if(dy!==null){
   if(l.vertical)c.fillRect(-offset-dy,start,Math.max(1,px/18),len)
   else c.fillRect(start,y+dy,len,Math.max(1,px/18))
  }
 })
 }
 c.restore()
}
function applyMapping(l){
 const item=shelf.presets.find(v=>v.name===shelf.map[l.role])
 if(item)Object.assign(l,item.style)
}
function readLook(){
 return Object.fromEntries(Object.keys(options).map(k=>{
  const el=$('look_'+k)
  return [k,el.type==='checkbox'?el.checked:el.type==='number'?clamp(+el.value,+el.min,+el.max):el.value]
 }))
}
function setLook(value){
 for(const k of Object.keys(options)){
  const el=$('look_'+k),v=value[k]??baseLook[k]
  if(el.type==='checkbox')el.checked=!!v
  else{el.value=v;if(k==='font'&&!el.value)el.selectedIndex=0}
 }
 previewLook()
}
function previewLook(){
 const c=$('specimen').getContext('2d'),look=readLook()
 c.clearRect(0,0,840,202)
 const text=look.vertical?'말풍':(layer()?.text||'구름 너머로, 출발!').slice(0,26)
 lettering(c,{...look,x:30,y:15,w:780,h:172,cap:56,text,size:0})
}
function selectLook(value){
 const a=chosen().filter(l=>!l.points&&l.kind!=='image')
 if(a.length){checkpoint();a.forEach(l=>Object.assign(l,value));chooseLayer(selected)}
 else{Object.assign(defaultStyle,value);say('새 글자 상자의 기본 서식을 변경했습니다.')}
}
function quickPreset(i){const item=shelf.presets[i];if(item)selectLook(item.style)}
function drawShelf(){
 const labels=()=>shelf.presets.map((v,i)=>new Option((i<10?'⇧'+(i+1)%10+' · ':'')+v.name,v.name))
 $('preset').replaceChildren(new Option('프리셋 불러오기',''),...labels())
 $('mapping').replaceChildren()
 for(const role of ['대사','설명','주석','표제','효과음']){
  const label=append($('mapping'),'label',role),s=append(label,'select')
  s.append(new Option('자동 맞춤',''),...labels());s.value=shelf.map[role]||''
  s.onchange=()=>{shelf.map[role]=s.value;persistShelf()}
 }
 $('palette').replaceChildren()
 shelf.colors.forEach((color,i)=>{
  const el=append($('palette'),'button');el.style.backgroundColor=color;el.title=color+' · Shift+클릭 삭제'
  el.onclick=e=>{if(e.shiftKey){shelf.colors.splice(i,1);persistShelf();drawShelf()}else{$('look_color').value=color;previewLook()}}
 })
 const add=append($('palette'),'button','＋ 색 저장')
 add.onclick=()=>{shelf.colors=[...new Set([$('look_color').value,...shelf.colors])].slice(0,12);persistShelf();drawShelf()}
 const star=append($('palette'),'button','☆ 글꼴')
 star.onclick=()=>{let f=$('look_font').value;shelf.favorites=shelf.favorites.includes(f)?shelf.favorites.filter(v=>v!==f):[f,...shelf.favorites];persistShelf();fontList(f)}
}
function fontList(value){
 const fav=v=>shelf.favorites.includes(v)
 const opts=[...$('font').options].sort((a,b)=>Number(fav(b.value))-Number(fav(a.value)))
 $('look_font').replaceChildren(...opts.map(o=>{let v=new Option((fav(o.value)?'★ ':'')+o.text,o.value);v.style.fontFamily=o.value;return v}))
 $('look_font').value=value
}
function openDesigner(){
 const l=chosen().find(v=>!v.points&&v.kind!=='image')
 const a=$('translated').selectionStart,b=$('translated').selectionEnd
 focusRange=l&&l===layer()&&b>a&&l.text=== $('translated').value?{a,b,text:l.text}:null
 $('partial').disabled=!focusRange;$('noPartial').disabled=!l?.em
 $('emNote').textContent=focusRange?'선택 부분을 현재 색상과 굵은 글씨로 15% 키웁니다.':'번역문 일부를 드래그한 뒤 이 창을 열면 선택한 부분만 강조할 수 있습니다.'
 $('styleTitle').textContent=l?'글자 서식 · 선택 '+chosen().length+'개':'새 글자의 기본 서식'
 $('roleRow').hidden=!l;$('userRole').value=''
 drawShelf();fontList((l||defaultStyle).font);setLook(l||defaultStyle);$('designBox').showModal()
}
for(const [k,[label,type,max,step]] of Object.entries(options)){
 const box=append($('styleFields'),'label',label)
 const el=append(box,type==='font'||typeof type==='object'?'select':'input')
 el.id='look_'+k
 if(type==='check')el.type='checkbox'
 else if(type==='color')el.type='color'
 else if(typeof type==='number')Object.assign(el,{type:'number',min:type,max,step:step||1})
 else if(type!=='font')for(const [key,name] of Object.entries(type))el.add(new Option(name,key))
 el.oninput=previewLook
}
$('openStyles').onclick=openDesigner
$('closeStyle').onclick=()=>$('designBox').close()
$('assignRole').onclick=()=>{
 const item=shelf.presets.find(v=>v.name===shelf.map[$('userRole').value])
 if(item)setLook(item.style);else alert('아래 종류별 자동 서식에서 프리셋을 먼저 지정하세요.')
}
$('commitStyle').onclick=()=>{const style=readLook();if($('userRole').value)style.role=$('userRole').value;selectLook(style);$('designBox').close()}
$('partial').onclick=()=>{checkpoint();layer().em={...focusRange,color:$('look_color').value};$('designBox').close();paint()}
$('noPartial').onclick=()=>{checkpoint();layer().em=null;$('designBox').close();paint()}
$('preset').onchange=()=>{const item=shelf.presets.find(v=>v.name===$('preset').value);if(item)setLook(item.style)}
$('newPreset').onclick=()=>{
 const name=prompt('새 프리셋 이름')?.trim().slice(0,32);if(!name)return
 if(shelf.presets.some(v=>v.name===name))return alert('이름이 이미 있습니다. 덮어쓰기를 이용하세요.')
 shelf.presets.push({name,style:readLook()});persistShelf();drawShelf();$('preset').value=name
}
$('overwrite').onclick=()=>{let item=shelf.presets.find(v=>v.name===$('preset').value);if(item){item.style=readLook();persistShelf()}else alert('프리셋을 먼저 선택하세요.')}
$('erasePreset').onclick=()=>{
 const name=$('preset').value
 if(!name||!confirm(name+' 프리셋을 삭제할까요?'))return
 shelf.presets=shelf.presets.filter(v=>v.name!==name)
 for(const k of Object.keys(shelf.map))if(shelf.map[k]===name)delete shelf.map[k]
 persistShelf();drawShelf()
}
document.addEventListener('keydown',e=>{
 if(e.target.type!=='number'||!e.shiftKey||!['ArrowUp','ArrowDown'].includes(e.key))return
 e.preventDefault();e.target.stepUp(e.key==='ArrowUp'?10:-10);e.target.dispatchEvent(new Event('input'))
})
