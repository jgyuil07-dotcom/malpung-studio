'use strict'
$('asLogo').onclick=e=>{
 e.preventDefault();$('bulkBox').close()
 const l=layer()
 if(!l?.bitmap||l.kind==='image'||l.points)return say('영역 번역이나 영역 도구로 만든 한 곳을 선택하세요.')
 const {x,y,w,h}=l.rect
 checkpoint()
 l.fit={x,y,w,h,cap:Math.max(9,Math.round(Math.min(pg().im.width*.065,h*.42))),decor:'logo',role:'로고',version:3,review:true}
 l.role='로고';l.bold=true;l.vertical=false
 positionLogo(l,pg(),$('logoMode').value);chooseLayer(selected)
}
$('recoverLogo').onclick=async()=>{
 const p=pg(),old=layer(),idx=selected
 if(busy||!old||old.fit?.decor!=='logo'||old.fit.part)return
 if(langs[0]!=='jpn_Jpan'||langs[1]!=='kor_Hang')return say('제목 대조는 일본어 → 한국어에서 사용할 수 있습니다.')
 await task('PC에서 제목과 부제 대조 중',async()=>{
  const {boxes}=await processAI({image:p.src,langs,logoOnly:old.rect})
  check()
  if(boxes?.length!==2||!boxes.every(b=>b.source?.trim()&&b.text?.trim()&&b.fit?.part))return say('제목과 부제를 함께 확인하지 못해 기존 로고를 유지했습니다.')
  const items=await Promise.all(boxes.map(async b=>{
   const l=autoBlock(b,old.kind,p)
   l.bitmap=await loadImage(b.patch)
   l.visible=old.visible
   positionLogo(l,p,old.logoChoice||'caption');applyMapping(l)
   return l
  }))
  check()
  if(pg()!==p||p.layers[idx]!==old)return
  if(!confirm('인식한 제목과 부제를 검토하세요. 선택한 로고를 아래 두 레이어로 교체할까요?\n\n'+items.map(l=>l.text).join('\n')+'\n\n다른 레이어는 유지합니다.'))return
  checkpoint();clearGroup();p.layers.splice(idx,1,...items);chooseLayer(idx);paint()
  say('제목과 부제를 분리했습니다. Ctrl+Z로 되돌릴 수 있습니다.')
 })
}
$('edgeNow').onclick=()=>changeGroup(items=>{
 for(const l of items)if(!l.points&&l.kind!=='image')autoEdge(l,'strong')
})
$('logoChoice').onchange=()=>{
 checkpoint()
 const r=layer().fit.titleRect
 for(const item of pg().layers){
  const q=item.fit?.titleRect
  if(item===layer()||r&&q&&q.x===r.x&&q.y===r.y)positionLogo(item,pg(),$('logoChoice').value)
 }
 chooseLayer(selected)
}

// Keep the transmitted crop and the editable alpha bounded independently.
// Only the original rectangle receives a patch, even when an image model changes framing.
let fix=null
const sq=()=>canvasOf(1024,1024)
function updateMask(){
 const {original,alpha,rect}=fix,c=$('maskView').getContext('2d')
 c.drawImage(original,0,0)
 c.save();c.globalAlpha=.52;c.drawImage(alpha,0,0);c.restore()
 c.strokeStyle='#00a695';c.lineWidth=3;c.setLineDash([12,8]);c.strokeRect(...rect);c.setLineDash([])
 $('commitFix').disabled=true;fix.preview=null
 $('fixStatus').textContent='범위를 바꾼 뒤에는 복원 미리보기를 눌러 주세요.'
}
function initMask(full){
 const {alpha,l,rect}=fix,c=alpha.getContext('2d')
 c.clearRect(0,0,1024,1024)
 if(!full)c.drawImage(l.bitmap,...rect)
 c.fillStyle='#8e23fb';c.globalCompositeOperation=full?'source-over':'source-in'
 c.fillRect(...rect);c.globalCompositeOperation='source-over'
 updateMask()
}
function changeBrush(add){
 fix.add=add
 $('includeInk').classList.toggle('active',add);$('excludeInk').classList.toggle('active',!add)
}
function drawFix(e){
 const {alpha,rect,add,prev}=fix
 const r=$('maskView').getBoundingClientRect(),x=(e.clientX-r.x)*1024/r.width,y=(e.clientY-r.y)*1024/r.height
 const c=alpha.getContext('2d')
 c.save();c.beginPath();c.rect(...rect);c.clip();c.lineCap='round';c.lineWidth=+$('inkRadius').value
 c.globalCompositeOperation=add?'source-over':'destination-out';c.strokeStyle='#8e23fb'
 c.beginPath();c.moveTo(...(prev||[x-.01,y]));c.lineTo(x,y);c.stroke();c.restore()
 fix.prev=[x,y];updateMask()
}
function rememberMask(){
 fix.undo.push(fix.alpha.getContext('2d').getImageData(0,0,1024,1024))
 if(fix.undo.length>10)fix.undo.shift()
}
$('maskView').onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);rememberMask();fix.prev=null;drawFix(e)}
$('maskView').onpointermove=e=>{if(e.target.hasPointerCapture(e.pointerId))drawFix(e)}
$('allInk').onclick=()=>{rememberMask();initMask(true)}
$('resetInk').onclick=()=>{rememberMask();initMask(false)}
$('undoInk').onclick=()=>{const previous=fix.undo.pop();if(previous){fix.alpha.getContext('2d').putImageData(previous,0,0);updateMask()}}
$('includeInk').onclick=()=>changeBrush(true)
$('excludeInk').onclick=()=>changeBrush(false)
$('repairMethod').onchange=()=>{
 const api=$('repairMethod').value==='cloud'
 $('fixHint').textContent=api?'유료 · 왼쪽에 보이는 주변부를 포함한 원본 조각과 마스크를 전송합니다. 다음 창에서 비용을 확인한 뒤 승인하세요.':'PC에서 주변 색과 선을 보간합니다. 복잡한 배경은 API를 선택해 비교할 수 있습니다.'
 $('testFix').textContent=api?'비용·전송 확인':'복원 미리보기'
}
$('exitFix').onclick=()=>$('fixBox').close()
$('fixBox').onclose=()=>{fix=null}
$('polish').onclick=()=>{
 const l=layer(),im=pg().im
 if(!l?.bitmap||l.kind==='image')return say('인식한 글자나 영역 도구로 만든 레이어를 선택하세요.')
 const {x,y,w,h}=l.rect
 const pad=Math.max(5,Math.round(Math.min(w,h)*.22))
 const left=Math.max(0,x-pad),top=Math.max(0,y-pad)
 const width=Math.min(im.width,x+w+pad)-left,height=Math.min(im.height,y+h+pad)-top
 const scale=976/Math.max(width,height),dx=(1024-width*scale)/2,dy=(1024-height*scale)/2
 const rect=[dx+(x-left)*scale,dy+(y-top)*scale,w*scale,h*scale].map(Math.round)
 const original=sq(),c=original.getContext('2d')
 c.fillStyle='#ffffff';c.fillRect(0,0,1024,1024)
 c.drawImage(im,left,top,width,height,dx,dy,width*scale,height*scale)
 fix={l,rect,original,alpha:sq(),undo:[]}
 for(const id of ['maskView','fixView'])$(id).width=$(id).height=1024
 const right=$('fixView').getContext('2d')
 right.drawImage(original,0,0);right.drawImage(l.bitmap,...rect)
 $('fixName').textContent='기존 복원 패치'
 $('repairMethod').value='local';$('repairMethod').onchange()
 changeBrush(true);initMask(false);$('fixStatus').textContent=''
 $('fixBox').showModal()
}
function alphaMatte(inverted){
 const canvas=sq(),c=canvas.getContext('2d')
 c.fillStyle=inverted?'#fff':'#000';c.fillRect(0,0,1024,1024)
 if(inverted)c.globalCompositeOperation='destination-out'
 c.drawImage(fix.alpha,0,0)
 if(!inverted){
  const image=c.getImageData(0,0,1024,1024)
  for(let i=0;i<image.data.length;i+=4)image.data[i]=image.data[i+1]=image.data[i+2]=image.data[i]>60?255:0
  c.putImageData(image,0,0)
 }
 return canvas.toDataURL()
}
async function sendRepair(crop){
 await refreshUsage()
 if(!info.key)throw Error('AI 설정에서 OpenAI 키를 먼저 등록하세요.')
 const request={kind:'repair',model:'gpt-image-2.6-flare',effort:'medium',groups:[{crop,mask:alphaMatte(true)}]}
 const quote=await api('cloud/quote',request)
 try{
  check()
  if(!await askApproval(quote,request))return null
  check()
  const result=await processAI({ticket:quote.token,part:0,approved:true})
  return result.png
 }finally{
  if(quote.token)await api('cloud/release',{token:quote.token}).catch(()=>{})
  await refreshUsage().catch(()=>{})
 }
}
$('testFix').onclick=async()=>{
 const f=fix,cloud=$('repairMethod').value==='cloud'
 $('fixStatus').textContent=''
 await task(cloud?'OpenAI 복원 요청':'내 PC에서 배경 복원',async()=>{
  try{
   const image=f.original.toDataURL()
   const png=cloud?await sendRepair(image):(await processAI({image,retouch:alphaMatte(false)})).png
   if(!png){$('fixStatus').textContent='요청을 취소했습니다. 전송하지 않았습니다.';return}
   const edited=await loadImage(png);check()
   const masked=sq(),c=masked.getContext('2d')
   c.drawImage(edited,0,0);c.globalCompositeOperation='destination-in';c.drawImage(f.alpha,0,0)
   const r=$('fixView').getContext('2d');r.drawImage(f.original,0,0);r.drawImage(masked,0,0)
   const {w,h}=f.l.rect,patch=canvasOf(w,h)
   patch.getContext('2d').drawImage(masked,...f.rect,0,0,w,h)
   f.preview=patch.toDataURL();$('fixName').textContent=(cloud?'OpenAI':'PC')+' 복원 결과'
   $('commitFix').disabled=false
   $('fixStatus').textContent='결과를 적용하면 이 영역의 기존 복원 패치가 교체됩니다. Ctrl+Z로 취소할 수 있습니다.'
  }catch(e){$('fixStatus').textContent=stopping?'중단했습니다. 이미 보낸 요청은 과금될 수 있습니다.':e.message}
 })
}
$('commitFix').onclick=async()=>{
 const f=fix,src=f?.preview
 if(!src)return
 const bitmap=await loadImage(src)
 if(f!==fix||src!==f.preview)return
 checkpoint()
 Object.assign(f.l,{patch:src,bitmap,cover:'patch',light:0,pending:false})
 if(f.l.logoChoice)positionLogo(f.l,pg(),'replace')
 $('fixBox').close();chooseLayer(selected);pageList()
}
