'use strict'
// Keep measurement identical for the editor and the full resolution export canvas.
const layoutCache=new WeakMap()
function setFace(c,l,px){
 c.letterSpacing=(l.spacing||0)+'px'
 c.font=(l.italic?'italic ':'')+(l.bold?'700 ':'400 ')+px+'px "'+l.font+'","Malgun Gothic",sans-serif'
}
function breakParagraph(c,text,width,px){
 const chars=Array.from(text.trim()),n=chars.length
 if(!n||c.measureText(text).width<=width)return [text.trim()]
 const cost=new Float64Array(n+1),next=new Uint32Array(n)
 const widths=new Map()
 for(let i=n-1;i>=0;i--){
  if(chars[i]===' '){cost[i]=cost[i+1];next[i]=i+1;continue}
  cost[i]=Infinity
  let w=0
  for(let j=i;j<n&&j<i+96;j++){
   const ch=chars[j]
   if(!widths.has(ch))widths.set(ch,c.measureText(ch).width)
   w+=widths.get(ch)
   if(w>width&&j>i)break
   if(ch===' ')continue
   const after=chars[j+1]||''
   let penalty=after&&after!==' '?5:0
   if(/[（「『“(]/.test(ch)||/[。、?!.,！？…」』”%)）]/.test(after))penalty+=18
   if(/[0-9a-zA-Z]/.test(ch)&&/[0-9a-zA-Z]/.test(after))penalty+=6
   if(j===i&&n>2)penalty+=4
   const score=cost[j+1]+.9+penalty+4*(1-w/width)**2
   if(score<cost[i]){cost[i]=score;next[i]=j+1}
  }
 }
 const lines=[]
 for(let i=0;i<n;){
  const end=next[i]||i+1
  let line=chars.slice(i,end).join('').trim()
  if(line)lines.push(line)
  i=end
 }
 return lines
}
function uprightStep(ch,px,l){
 return Math.max(1,(ch===' '?px*.48:px*1.09)+(l.spacing||0))
}
function uprightSpan(line,px,l){
 return Array.from(line).reduce((sum,ch)=>sum+uprightStep(ch,px,l),0)
}
function verticalLines(text,w,px,l){
 const result=[]
 for(const para of text.split('\n')){
  let width=0,line=''
  for(const ch of para){
   const advance=uprightStep(ch,px,l)
   if(width+advance>w&&line){result.push(line.trimEnd());line='';width=0}
   if(!line&&ch===' ')continue
   line+=ch;width+=advance
  }
  result.push(line)
 }
 return result
}
function measureType(c,l){
 const key=JSON.stringify([l.text,l.size,l.font,l.bold,l.leading,l.stroke,l.w,l.h,l.cap,l.factor,l.spacing,l.italic,l.vertical,l.stretch,l.source])
 let cached=layoutCache.get(l)
 if(cached?.key===key)return cached
 const w=Math.max(1,(l.vertical?l.h:l.w/(l.stretch/100||1))-l.stroke*2-1),h=Math.max(1,(l.vertical?l.w/(l.stretch/100||1):l.h)-l.stroke*2-1)
 function at(px){
  setFace(c,l,px)
  const lines=l.vertical?verticalLines(l.text,w,px,l):l.text.split('\n').flatMap(s=>breakParagraph(c,s,w,px))
  let overflow=px*(1+(lines.length-1)*l.leading)>h||lines.some(s=>(l.vertical?uprightSpan(s,px,l):c.measureText(s).width)>w+.01)
  return {px,lines,overflow,key}
 }
 const ceiling=l.cap?l.cap*(l.factor||1):l.source?Math.max(14,Math.sqrt(l.rect.w*l.rect.h/l.source.length)*.92):500
 let px=l.size||Math.max(3,Math.floor(Math.min(w,h,ceiling,500)))
 let best=at(px)
 if(!l.size&&best.overflow){
  let low=3,high=px-1
  best=at(low)
  while(low<=high){
   const mid=(low+high)>>1,trial=at(mid)
   if(trial.overflow)high=mid-1
   else{low=mid+1;best=trial}
  }
 }
 // A small reduction can keep phrases or a short answer intact.
 if(!l.size&&best.lines.length>1&&l.text.length<160){
  const splits=m=>m.lines.reduce((n,s)=>n+s.split(/\s+/).length,0)-l.text.trim().split(/\s+/).length
  const ratio=l.role==='주석'?0.70:(l.text.length<8?0.76:0.88)
  const min=Math.ceil(best.px*ratio)
  for(let i=best.px-1;i>=min;i--){
   const trial=at(i)
   if(!trial.overflow&&trial.lines.length+2*splits(trial)<best.lines.length+2*splits(best))best=trial
  }
 }
 layoutCache.set(l,best)
 return best
}
function autoEdge(l,mode=$('strokeMode').value){
 const unit=Math.max(1,l.cap||measureType(ctx,l).px)
 const ink=parseInt(l.color.slice(1),16)
 const light=((ink>>16)*.299+((ink>>8)&255)*.587+(ink&255)*.114)>150
 l.edge=light?'#101010':'#ffffff'
 const scale=l.fit?.decor ? .13 : l.role==='주석' ? .09 : .055
 l.stroke=mode==='off'?0:Math.max(.5,Math.round(unit*scale*(mode==='strong'?1.75:1)*2)/2)
}
function positionLogo(l,p,choice){
 const f=l.fit.titleRect||l.fit
 l.logoChoice=choice;l.hideWords=choice==='keep'
 l.color=choice==='band'?'#ffffff':'#151515'
 l.cover=l.pending?'off':choice==='band'?'color':choice==='replace'?'patch':'off'
 if(choice==='band')l.bg='#131418'
 if(choice==='caption'){
  const top=f.captionTop??(f.y+f.h)
  const h=Math.min(f.captionHeight??Infinity,Math.round(p.im.width*.045),Math.floor(f.h*.42),p.im.height-top)
  const below=h>=14
  const height=below?h:Math.max(14,Math.round(f.h*.25))
  Object.assign(l,{x:f.x,y:below?top:Math.max(0,f.y-height),w:f.w,h:height,cap:Math.round(height*.73),size:0})
  if(l.fit.part){
   const split=Math.round(f.w*.39)
   if(l.fit.part==='title')l.w=split-3
   else Object.assign(l,{x:f.x+split+3,w:f.w-split-3})
  }
 }else if(l.fit.part){
  const r=l.fit,pad=choice==='band'?3:0
  Object.assign(l,{x:r.x+pad,y:r.y+pad,w:r.w-2*pad,h:r.h-2*pad,cap:r.cap,size:0})
 }else if(choice==='band'){
  const inset=Math.min(f.h*.13,f.w*.08)
  Object.assign(l,{x:f.x+inset,y:f.y+inset,w:f.w-2*inset,h:f.h-2*inset,cap:f.cap,size:0})
 }else Object.assign(l,{x:f.x,y:f.y,w:f.w,h:f.h,cap:f.cap,size:0})
 autoEdge(l)
}
function normalCover(l){
 if(l.logoChoice==='band')return 'color'
 return l.patch&&(!l.logoChoice||l.logoChoice==='replace')?'patch':'off'
}
function installFit(l,f,factor=1){
 const {x,y,w,h,role,cap}=f
 Object.assign(l,{x,y,w,h,role,cap,factor,fit:f,size:0,angle:0,align:'center',stroke:0,
  color:f.dark?'#ffffff':'#151515',bold:role!=='설명'&&role!=='주석',leading:role==='표제'?1.1:1.29,vertical:f.decor==='side'})
 autoEdge(l)
}
function overlapArea(a,b){
 return Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y))
}
function separateBoxes(items){
 for(let i=0;i<items.length;i++){
  const a=items[i]
  if(!a.visible)continue
  for(const b of items.slice(i+1)){
   if(!b.visible||!overlapArea(a,b))continue
   const dx=Math.abs((a.x+a.w/2)-(b.x+b.w/2))/(a.w+b.w)
   const dy=Math.abs((a.y+a.h/2)-(b.y+b.h/2))/(a.h+b.h)
   const [pos,len]=dx>dy?['x','w']:['y','h']
   const [u,v]=a[pos]+a[len]/2<b[pos]+b[len]/2?[a,b]:[b,a]
   const edge=Math.round((u[pos]+u[len]+v[pos])/2)
   const end=v[pos]+v[len]
   if(edge-u[pos]<6||end-edge<6)continue
   u[len]=edge-u[pos]-1;v[pos]=edge+1;v[len]=end-v[pos]
  }
 }
}
function warning(l,items){
 if(!l.visible||l.points||l.kind==='erase'||l.hideWords)return ''
 if(items.some(o=>o!==l&&o.visible&&!o.points&&o.text&&l.text&&overlapArea(o,l)>0))return '겹침 확인'
 if(l.text){
  let m=measureType(ctx,l)
  if(m.overflow)return '상자 초과'
  if(!l.checked&&projectStyle.tone==='auto'&&/(たい|だよ|だね|だろ|なの|てる)[？?!！。…]*$/.test(l.source)&&/(요|습니다|니까|니다)[?!…。]*$/.test(l.text))return '말투 확인'
  if(!l.checked&&projectStyle.tone==='auto'&&/(?:です|でした|ます|ました|ません|ましょう)(?:か|よ|ね)?[？?!！。…]*$/.test(l.source)&&/(?:싶어|했어|아|어|야|니|래|해|자)[?!…。]*$/.test(l.text))return '말투 확인'
  if(/[⁇�]/.test(l.text)||l.source.length>15&&l.text.length<l.source.length*.45)return '번역 확인'
  if(m.px<Math.min(ctx.canvas.width,ctx.canvas.height)*.012)return '작은 글자'
 }
 return l.checked?'':l.fit?.risk|| (l.fit?.review?'원문 확인':'')
}
function bumpSize(step){
 const l=layer()
 if(!l||l.points||l.kind==='erase'||l.kind==='image')return
 checkpoint();for(const o of chosen())if(!o.points&&!['erase','image'].includes(o.kind))o.size=clamp(measureType(ctx,o).px+step,3,500)
 chooseLayer(selected)
}
function nudge(key,shift){
 const delta=shift?10:1
 checkpoint()
 for(const l of chosen()){
  if(l.points)continue
  l.x=clamp(l.x+delta*((key==='arrowright')-(key==='arrowleft')),0,Math.max(0,pg().im.width-l.w))
  l.y=clamp(l.y+delta*((key==='arrowdown')-(key==='arrowup')),0,Math.max(0,pg().im.height-l.h))
  if(l.kind==='text')l.rect={x:l.x,y:l.y,w:l.w,h:l.h}
 }
 layerList();paint()
}
function fitControls(){
 const l=layer(),enabled=l&&!l.points&&l.kind!=='erase'
 $('fitStrip').hidden=!enabled
 if(!enabled)return
 const m=measureType(ctx,l)
 $('fitPx').textContent=(l.role||'글자')+' · '+m.px+' px'
 $('fitPx').title=m.lines.length+'줄 · Ctrl+휠 크기 조절 · 방향키 이동'
 if(!l.size&&document.activeElement!==$('size'))$('size').value=m.px
 $('fitOne').disabled=!l.source
 $('markRead').hidden=!(l.fit?.risk||l.fit?.review)||l.checked
}
async function refit(scope){
 if(!pg()||busy)return
 const list=scope==='all'?pages:[pg()]
 const factor=Number($('typeScale').value)/100
 await task('번역문 유지 · 자동 식자',async()=>{
  let count=0,held=0
  try{
   for(const [index,p] of list.entries()){
    const items=(scope==='one'?[layer()]:p.layers).filter(l=>l?.visible&&l.source&&['region','auto'].includes(l.kind))
    if(!items.length)continue
    const fits=items.map(l=>l.fit?.version===3?l.fit:null)
    const missing=items.flatMap((l,i)=>fits[i]?[]:[i])
    for(let i=0;i<missing.length;i+=100){
     const ids=missing.slice(i,i+100)
     const res=await processAI({image:p.src,refit:ids.map(k=>items[k].rect)},index,list.length)
     ids.forEach((k,j)=>fits[k]=res.fits[j])
    }
    check();recordPage(p)
    items.forEach((l,i)=>{
     const f=fits[i]
     if(!f)return
     if(scope!=='one'&&l.kind==='auto'&&(
       ($('protectArt').checked&&f.risk)||items.some((o,j)=>o.kind==='auto'&&o.visible&&j!==i&&
        overlapArea(o.rect,l.rect)>.74*l.rect.w*l.rect.h&&
        (o.rect.w*o.rect.h>l.rect.w*l.rect.h||o.rect.w*o.rect.h===l.rect.w*l.rect.h&&j<i)))){
      l.visible=false;held++;return
     }
     installFit(l,f,factor);if(f.decor==='logo')positionLogo(l,p,$('logoMode').value);applyMapping(l);count++
    })
    separateBoxes(items)
   }
   say(count||held?count+'개 배치 보정'+(held?' · 중복·그림 '+held+'개 숨김':'')+' · Ctrl+Z로 페이지별 취소':'보정할 번역 레이어가 없습니다.')
  }finally{displayWork()}
 })
}
