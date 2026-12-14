'use strict'
let vertices=[],cutMode=''
function resetMask(){vertices=[];cutMode='';$('shape').disabled=$('maskAction').disabled=false}
function configureMask(){
 const shape=$('shape').value
 $('closePoly').hidden=shape!=='poly';$('diameter').hidden=shape!=='brush'
 $('ink').hidden=$('maskAction').value!=='fill'||!!cutMode
 $('maskAction').hidden=!!cutMode;$('shape').options[0].disabled=!!cutMode
 $('doneMask').textContent=cutMode?'취소':'종료'
 vertices=[];handles()
}
$('mergeMasks').onclick=e=>{
 e.preventDefault();$('bulkBox').close()
 const p=pg(),a=chosen()
 if(a.length<2||a.some(l=>l.text||l.source||l.restore||l.kind==='restore'||l.kind==='image'||(!l.points&&l.cover==='off')||!l.visible))
  return say('글자·원문이 없는 보이는 배경 칠하기나 지우기 영역을 둘 이상 선택하세요.')
 task('배경 영역 합치기',async()=>{
  const canvas=canvasOf(p.im.width,p.im.height),c=canvas.getContext('2d')
  for(const part of planes(p))if(a.includes(part.l))part.draw(c)
  const rect=bounds(c.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)
  if(!rect)return
  const part=canvasOf(rect.w,rect.h);part.getContext('2d').drawImage(canvas,-rect.x,-rect.y)
  const patch=part.toDataURL(),bitmap=await loadImage(patch)
  const l={...newLayer(rect,'','patch','mask'),patch,bitmap,imageName:'합친 배경'}
  checkpoint();clearGroup()
  const last=a.at(-1)
  p.layers=p.layers.flatMap(o=>o===last?[l]:a.includes(o)?[]:[o])
  chooseLayer(p.layers.indexOf(l));pageList()
 })
}
function beginMask(shape,action='fill',cut=''){
 if(!pg())return
 resetMask();cutMode=cut
 if(!cut){clearGroup();chooseLayer(-1)}
 $('shape').value=shape;$('maskAction').value=action
 setMode('mask');configureMask()
 say(cut?'분리하거나 지울 부분을 사각형·브러시·다각형으로 지정하세요.':shape==='bubble'?'밝은 말풍선의 빈 곳을 누르세요. Ctrl+Z로 취소할 수 있습니다.':'영역을 그리세요. 다각형은 Enter 또는 더블클릭으로 닫습니다.')
}
$('maskOpen').onclick=()=>beginMask('box')
$('balloon').onclick=()=>beginMask('bubble')
$('maskAction').onchange=$('shape').onchange=configureMask
$('doneMask').onclick=()=>setMode('select')
$('closePoly').onclick=()=>{if(vertices.length>=3){const path=vertices;vertices=[];finishMask(path)}else say('점 세 개 이상을 찍어 주세요.')}
function traceMask(){
 if($('shape').value==='poly'&&vertices.length)drawPath(vertices,false)
 if(gesture?.op==='mask')drawPath(gesture.path,$('shape').value==='brush')
}
function drawPath(path,brush){
 ov.save();ov.strokeStyle='#784be6b0';ov.lineJoin=ov.lineCap='round';ov.lineWidth=brush?+$('diameter').value:2/zoom
 ov.beginPath();ov.moveTo(...path[0]);for(const pt of path)ov.lineTo(...pt)
 if(!brush){ov.closePath();ov.fillStyle='#784be633';ov.fill()}
 ov.stroke();ov.restore()
}
function maskDown(e,x,y){
 const shape=$('shape').value
 if(shape==='bubble'){finishMask([[x,y]]);return}
 if(shape==='poly'){vertices.push([x,y]);handles();return}
 gesture=shape==='brush'?{op:'mask',path:[[x,y]]}:{op:'maskRect',x,y,box:dragbox(x,y,x,y)}
}
async function finishMask(points){
 if(cutMode)return trimImage(points,cutMode)
 const manual={shape:$('shape').value,action:$('maskAction').value,points,color:$('ink').value,size:+$('diameter').value}
 await task('내 PC에서 영역 처리',async()=>{
  const p=pg(),b=await processAI({image:p.src,manual})
  const l=newLayer({x:b.x,y:b.y,w:b.w,h:b.h},'','patch','mask')
  l.patch=b.patch;l.bitmap=await loadImage(l.patch);l.restore=manual.action==='restore'
  l.imageName=l.restore?'원본 복원':manual.shape==='bubble'?'말풍선 채우기':manual.action==='repair'?'주변 복원':'단색 칠하기'
  checkpoint();p.layers.push(l);chooseLayer(p.layers.length-1);pageList()
  say('선택 작업 → 원문 다시 인식으로 이 영역을 번역할 수 있습니다.')
 })
}
async function readSelected(){
 if(langs[0]!=='jpn_Jpan')return say('영역 인식은 일본어 전용입니다.')
 const items=chosen().filter(l=>!l.points&&l.kind!=='image'&&!l.skipT)
 if(!items.length)return say('인식할 영역을 선택하세요.')
 if(items.some(l=>l.source)&&!confirm('선택한 레이어의 원문을 PC에서 다시 인식해 교체할까요? 번역문은 유지됩니다.'))return
 await task('PC에서 선택 영역 인식',async()=>{
  const results=[]
  for(const [i,l] of items.entries()){
   const box=Object.fromEntries(['x','y','w','h'].map(k=>[k,Math.round(l.rect[k])]))
   const res=await processAI({image:pg().src,box,ocrOnly:true},i,items.length)
   if(res.boxes.length)results.push([l,res.boxes[0]])
  }
  checkpoint()
  for(const [l,b] of results){l.source=b.source;l.checked=false;if(!l.text){installFit(l,b.fit);applyMapping(l)}}
  chooseLayer(selected);pageList();say(results.length+'개 원문 인식 · 선택 작업에서 대사 번역을 누르세요.')
 })
}
function tintSelection(){
 changeGroup(items=>{
  const p=pg(),c=canvasOf(p.im.width,p.im.height).getContext('2d',{willReadFrequently:true})
  c.drawImage(p.im,0,0)
  for(const l of items){
   if(!l.bitmap||l.cover!=='patch')continue
   if(l.light){l.light=0;continue}
   const {x,y,w,h}=l.rect,small=canvasOf(w,h).getContext('2d')
   small.drawImage(l.bitmap,0,0)
   const patch=small.getImageData(0,0,w,h).data,raw=c.getImageData(x,y,w,h).data
   let sum=0,bg=0,count=0
   for(let i=0;i<patch.length;i+=4){
    if(!patch[i+3])continue
    const j=[i-4,i+4,i-w*4,i+w*4].find(j=>j>=0&&j<patch.length&&!patch[j+3]&&Math.abs(raw[j+1]-patch[i+1])<64)
    if(j===undefined)continue
    sum+=patch[i]+2*patch[i+1]+patch[i+2];bg+=raw[j]+2*raw[j+1]+raw[j+2];count++
   }
   if(!count||!sum){say('비교할 경계를 찾지 못했습니다.');continue}
   l.light=clamp(bg/sum,.7,1.35)
  }
 })
}
$('addImage').onclick=()=>{if(pg())$('imageFile').click();else say('페이지를 먼저 열어 주세요.')}
$('imageFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return
 await task('그림 레이어 추가',async()=>{
  const src=await read(f),im=await loadImage(src),p=pg()
  const scale=Math.min(1,p.im.width*.85/im.width,p.im.height*.85/im.height),w=Math.round(im.width*scale)||1,h=Math.round(im.height*scale)||1
  const l=newLayer({x:Math.round((p.im.width-w)/2),y:Math.round((p.im.height-h)/2),w,h},'','off','image')
  Object.assign(l,{imageName:f.name,patch:src,bitmap:im,opacity:100,angle:0})
  checkpoint();clearGroup();p.layers.push(l);setMode('select');chooseLayer(p.layers.length-1);pageList()
 })
}
for(const [id,key] of [['picTurn','angle'],['picAlpha','opacity']]){
 $(id).oninput=e=>{
  if(!e.target.dataset.edit){checkpoint();e.target.dataset.edit='1'}
  layer()[key]=clamp(+e.target.value,+e.target.min,+e.target.max);paint()
 }
 $(id).onchange=e=>{delete e.target.dataset.edit}
}
$('savePic').onclick=saveCutout
$('splitPic').onclick=()=>beginMask('box','fill','split')
$('cutPic').onclick=()=>beginMask('box','fill','delete')
async function trimImage(points,action){
 const l=layer()
 if(l?.kind!=='image')return
 if(l.angle)return say('회전을 0으로 맞춘 뒤 분리하세요.')
 const im=l.bitmap,sx=im.width/l.w,sy=im.height/l.h
 await task('그림 레이어 편집',async()=>{
  const canvas=canvasOf(im.width,im.height),c=canvas.getContext('2d')
  const mask=canvasOf(im.width,im.height),m=mask.getContext('2d')
  m.scale(sx,sy);m.translate(-l.x,-l.y);m.beginPath()
  if($('shape').value==='box'){
   const r=dragbox(...points[0],...points.at(-1))
   m.fillRect(r.x,r.y,r.w,r.h)
  }else{
   m.moveTo(...points[0]);for(const p of points)m.lineTo(...p)
   if($('shape').value==='brush'){
    m.lineWidth=+$('diameter').value;m.lineJoin=m.lineCap='round';m.stroke()
   }else{m.closePath();m.fill()}
  }
  c.drawImage(im,0,0);c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0)
  const box=bounds(c.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)
  if(!box)throw Error('그림과 겹치는 부분을 지정하세요.')
  const {x,y,w,h}=box
  const piece=canvasOf(w,h);piece.getContext('2d').drawImage(canvas,-x,-y)
  c.globalCompositeOperation='copy';c.drawImage(im,0,0);c.globalCompositeOperation='destination-out';c.drawImage(mask,0,0)
  const src=canvas.toDataURL(),bitmap=await loadImage(src)
  let other
  if(action==='split'){
   const part=piece
   const patch=part.toDataURL(),box={x:l.x+x/sx,y:l.y+y/sy,w:w/sx,h:h/sy}
   other={...l,...box,rect:box,patch,bitmap:await loadImage(patch),imageName:l.imageName+' · 분리'}
  }
  checkpoint();l.patch=src;l.bitmap=bitmap;clearGroup();setMode('select')
  if(other)pg().layers.push(other)
  chooseLayer(other?pg().layers.length-1:selected);pageList()
 })
}
$('rasterize').onclick=e=>{
 e.preventDefault();$('bulkBox').close()
 const items=chosen().filter(l=>l.visible&&l.text&&!l.hideWords)
 if(!items.length)return say('보이는 글자를 선택하세요.')
 task('글자를 그림으로 변환',async()=>{
  const p=pg(),canvas=canvasOf(p.im.width,p.im.height),ctx=canvas.getContext('2d',{willReadFrequently:true}),out=[]
  for(const l of items){
   ctx.clearRect(0,0,canvas.width,canvas.height);lettering(ctx,l)
   const box=bounds(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)
   if(!box)continue
   const part=canvasOf(box.w,box.h);part.getContext('2d').drawImage(canvas,-box.x,-box.y)
   const patch=part.toDataURL()
   out.push({l,pic:{...newLayer(box,'','off','image'),imageName:'그림 글자 · '+l.text.slice(0,18),angle:0,opacity:100,patch,bitmap:await loadImage(patch)}})
  }
  if(!out.length)return
  check();checkpoint();clearGroup()
  for(const {l,pic} of out){l.hideWords=true;p.layers.push(pic)}
  setMode('select');chooseLayer(p.layers.length-1);pageList()
  say('원래 글자는 숨겼습니다. 선택 작업에서 다시 표시할 수 있습니다.')
 })
}
let quad=[],dragCorner=-1,warpBox
function drawQuad(){
 const c=$('warpArea').getContext('2d'),r=warpBox
 c.clearRect(0,0,620,420);c.globalAlpha=.75;c.drawImage(layer().bitmap,r.x,r.y,r.w,r.h);c.globalAlpha=1
 c.strokeStyle='#077766';c.lineWidth=2;c.beginPath()
 quad.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.stroke()
 for(const [x,y] of quad){c.fillStyle='#fff';c.fillRect(x-6,y-6,12,12);c.strokeRect(x-6,y-6,12,12)}
}
function warpPoint(e){const r=$('warpArea').getBoundingClientRect();return [clamp((e.clientX-r.x)*620/r.width,6,614),clamp((e.clientY-r.y)*420/r.height,6,414)]}
$('warpArea').onpointerdown=e=>{
 const [a,b]=warpPoint(e);dragCorner=quad.findIndex(([x,y])=>Math.hypot(a-x,b-y)<22)
 if(dragCorner>=0)e.target.setPointerCapture(e.pointerId)
}
$('warpArea').onpointermove=e=>{if(dragCorner>=0){quad[dragCorner]=warpPoint(e);drawQuad()}}
$('warpArea').onlostpointercapture=()=>dragCorner=-1
$('resetWarp').onclick=()=>{
 const l=layer(),k=Math.min(460/l.w,300/l.h),w=k*l.w,h=k*l.h,x=310-w/2,y=210-h/2
 warpBox={x,y,w,h,k};quad=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];drawQuad()
}
$('distort').onclick=()=>{
 if(layer().angle)return say('회전을 0으로 맞춘 뒤 변형하세요.')
 $('warpDialog').showModal();$('resetWarp').click()
}
$('cancelWarp').onclick=()=>$('warpDialog').close()
$('applyWarp').onclick=()=>{
 const r=warpBox,l=layer()
 const points=quad.map(([x,y])=>[(x-r.x)/r.k,(y-r.y)/r.k])
 $('warpDialog').close()
 task('원근 변형',async()=>{
  const result=await processAI({image:l.patch,warp:points})
  const bitmap=await loadImage(result.patch)
  check();checkpoint()
  const box={x:l.x+result.x,y:l.y+result.y,w:result.w,h:result.h}
  Object.assign(l,box,{rect:box,patch:result.patch,bitmap});chooseLayer(selected)
 })
}
