'use strict'
const MODEL_NAMES={'local':'내 PC · NLLB','gpt-6-luna':'GPT-6 Luna','gpt-6.1-terra':'GPT-6.1 Terra','gpt-6.2-sol':'GPT-6.2 Sol','gpt-6.3-astra':'GPT-6.3 Astra'}
const remoteModels=Object.keys(MODEL_NAMES).slice(1),roleTitles={translate:'일본어 → 한국어 번역',review:'대사 검수 제안',vision:'선택 영역 다시 인식'}
const styleLimits={notes:2000,cast:2000,glossary:4000}
let projectStyle={genre:'general',tone:'auto',notes:'',cast:'',glossary:''}
let settings={translate:'local',review:'gpt-6.2-sol',vision:'local',context:false,effort:Object.fromEntries(remoteModels.map((m,i)=>[m,i>=2?'medium':'low']))}
let info
const usd=n=>'$'+Number(n).toFixed(5).replace(/0{1,3}$/,'')
const effortsFor=id=>[...((id==='gpt-6-luna'||id==='gpt-6.1-terra')?['none']:[]),'low','medium','high','xhigh','max']
const append=(parent,tag,content)=>{let el=document.createElement(tag);if(content!==undefined)el.textContent=content;parent.append(el);return el}
const roleLabel=role=>{let m=settings[role];return m==='local'?(role==='vision'?'내 PC · Manga OCR':'내 PC · NLLB'):MODEL_NAMES[m]+' · '+settings.effort[m]}
function showSettingsState(){
 const model=settings.translate
 $('modelTag').textContent=model==='local'?'LOCAL':MODEL_NAMES[model].replace(/^GPT-[\d.]+ /,'')+' · '+settings.effort[model]
 $('modelTag').classList.toggle('cloud',model!=='local')
 $('modelTag').title=roleLabel('translate')+' · 모델 설정'
 $('readCrop').title=roleLabel('vision')+' · 선택한 사각형의 일본어만 다시 인식'
 $('quickGenre').value=projectStyle.genre
}
function loadStyle(data={}){
 let src=data||{}
 projectStyle={genre:info?.genres?.[src.genre]&&Object.hasOwn(info.genres,src.genre)?src.genre:'general',
 tone:['formal','casual','period'].includes(src.tone)?src.tone:'auto'}
 for(const [key,n] of Object.entries(styleLimits))projectStyle[key]=typeof src[key]==='string'?src[key].slice(0,n):''
 showSettingsState()
}
function loadPreferences(){
 let prefs={}
 try{prefs=JSON.parse(localStorage.getItem('malpung-models-v2'))||{}}catch{}
 for(let k in roleTitles)if(remoteModels.includes(prefs[k]))settings[k]=prefs[k]
 for(let m of remoteModels)if(effortsFor(m).includes(prefs.effort?.[m]))settings.effort[m]=prefs.effort[m]
 settings.context=prefs.context===true
}
function showUsage(data){
 info=data
 const u=data.usage
 $('keyState').textContent=data.key==='session'?'세션 전용'+(data.saved?' · 기존 저장 키 있음':''):data.key==='saved'?'Windows 암호화 저장됨':'미등록'
 $('forgetKey').disabled=!data.key
 $('usageData').textContent=u.month+'  ·  입력 '+u.input.toLocaleString()+' / 출력 '+u.output.toLocaleString()+' 토큰\n'+
 '추산 비용 '+usd(u.spent)+'  /  월 한도 '+usd(u.budget)+(u.reserved>0.0000001?'\n청구 미확인·처리 중 '+usd(u.reserved):'')+
 Object.entries(u.models).map(([m,v])=>'\n'+(MODEL_NAMES[m]||m)+'   '+usd(v)).join('')+
 (u.last?'\n최근 응답  '+u.last.model+' · '+u.last.input+' → '+u.last.output+' 토큰':'')
}
async function refreshUsage(){showUsage(await api('cloud/status'))}
function makeSettings(){
 loadPreferences()
 for(const [id,[name]] of Object.entries(info.genres)){
  $('quickGenre').add(new Option(name,id));$('genre').add(new Option(name,id))
 }
 for(let [role,label] of Object.entries(roleTitles)){
  let el=append($('roleRows'),'label',label),sel=append(el,'select');sel.id='role-'+role
  if(role!=='review')sel.add(new Option(role==='vision'?'내 PC · Manga OCR':MODEL_NAMES.local,'local'))
  for(let m of remoteModels)sel.add(new Option(MODEL_NAMES[m],m))
 }
 for(let m of remoteModels){
  const row=append($('efforts'),'label',MODEL_NAMES[m]),prices=info.prices[m]
  append(row,'small','$'+prices[0]+' / $'+prices[1])
  let s=append(row,'select');s.id='effort-'+m
  for(let v of effortsFor(m))s.add(new Option(v,v))
 }
 showSettingsState()
}
const ready=refreshUsage().then(makeSettings).then(()=>true).catch(()=>{say('처리기 버전이 다릅니다. 말풍 실행 파일을 다시 여세요.');return false})
function tab(name){
 for(let b of document.querySelectorAll('[data-tab]')){
  b.classList.toggle('active',b.dataset.tab===name);$(b.dataset.tab+'Tab').hidden=b.dataset.tab!==name
 }
}
for(let b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab)
for(let b of document.querySelectorAll('[data-dismiss]'))b.onclick=()=>$(b.dataset.dismiss).close()
function hint(){
 $('genreHint').textContent=info.genres[$('genre').value][1]
}
async function openSettings(view='work'){
 if(!await ready)return say('말풍 처리기를 다시 실행해 주세요.')
 try{await refreshUsage()}catch(e){return say(e.message)}
 $('apiKey').value='';$('settingsMsg').textContent='';$('budget').value=info.usage.budget
 for(let k of Object.keys(projectStyle))$(k).value=projectStyle[k]
 for(let role in roleTitles)$('role-'+role).value=settings[role]
 for(let m of remoteModels)$('effort-'+m).value=settings.effort[m]
 $('context').checked=settings.context
 tab(view);hint();$('settings').showModal()
}
$('genre').onchange=hint
$('quickGenre').onchange=()=>{projectStyle.genre=$('quickGenre').value;dirty()
 say(info.genres[projectStyle.genre][0]+' · 다음 번역부터 '+(settings.translate==='local'?'일치하는 대사에 장르 사전을 적용합니다.':'작품 지침을 적용합니다.'))}
$('aiSettings').onclick=$('modelTag').onclick=()=>openSettings('models')
$('projectStyle').onclick=()=>openSettings('work')
$('usageLink').onclick=()=>openSettings('account')
$('settings').onclose=()=>{$('apiKey').value=''}
async function register(del=false){
 if(del&&!confirm('말풍의 세션 키와 이 PC에 저장한 API 키를 삭제할까요? OpenAI의 키 자체는 폐기되지 않습니다.'))return
 if(!del&&info.key&&$('rememberKey').checked&&!confirm('기존 등록 키를 교체할까요?'))return
 $('registerKey').disabled=true
 try{
  const response=await api('cloud/key',del?{delete:true}:{key:$('apiKey').value.trim(),remember:$('rememberKey').checked})
  showUsage(response);$('settingsMsg').textContent=del?'키를 삭제했습니다.':'키를 등록했습니다. 외부 요청은 보내지 않았습니다.'
 }catch(e){$('settingsMsg').textContent=e.message}
 finally{$('apiKey').value='';$('registerKey').disabled=false}
}
$('registerKey').onclick=()=>register()
$('forgetKey').onclick=()=>register(true)
$('settingsApply').onclick=async()=>{
 try{
  if($('apiKey').value.trim()){tab('account');throw Error('입력한 키를 등록하려면 키 등록을 누르세요.')}
  let next=Object.fromEntries(Object.keys(projectStyle).map(k=>[k,$(k).value.trim()]))
  if(next.glossary.split('\n').some(s=>s.trim()&&!/^[^=]*[^\s=][^=]*=\s*\S/.test(s))){
   tab('work');throw Error('용어집은 일본어=한국어 형식으로 한 줄에 하나씩 작성하세요.')
  }
  if(!$('budget').value||!$('budget').checkValidity()){tab('account');throw Error('월 한도는 0~10000달러 범위로 소수점 두 자리까지 입력하세요.')}
  if(+$('budget').value!==info.usage.budget)showUsage(await api('cloud/budget',{budget:+$('budget').value}))
  for(let role in roleTitles)settings[role]=$('role-'+role).value
  for(let m of remoteModels)settings.effort[m]=$('effort-'+m).value
  settings.context=$('context').checked
  if(JSON.stringify(next)!==JSON.stringify(projectStyle))dirty()
  projectStyle=next;showSettingsState();$('settings').close()
  try{localStorage.setItem('malpung-models-v2',JSON.stringify(settings))}catch{return say('현재 창에서만 설정이 적용되었습니다.')}
  say('설정 적용 · '+roleLabel('translate')+' · '+info.genres[next.genre][0])
 }catch(e){$('settingsMsg').textContent=e.message}
}
function askApproval(q,request){
 const repair=request.kind==='repair',vision=request.kind==='vision'||repair,dialog=$('approval')
 $('sendWhat').textContent=repair?'대패질 · GPT Image 2.6 Flare · 중간 품질\n아래 원본 조각(주변 여백 포함)과 수정 범위 마스크를 OpenAI에 보냅니다. 파일명·번역문은 보내지 않습니다.':roleTitles[request.kind]+' · '+roleLabel(request.kind)+'\n'+(vision?'선택한 원본 영역 한 장만 전송합니다.':'PC에서 인식했거나 직접 수정한 일본어 원문'+(request.kind==='review'?', 번역 초안':'')+', 작품 지침'+(settings.context?', 앞 대사':'')+'가 전송됩니다. 이미지와 파일명은 제외됩니다.')
 $('cropPreview').hidden=!vision
 if(vision)$('cropPreview').src=request.groups[0].crop
 $('quoteFacts').textContent='요청 '+q.requests+'건 · '+(vision?'이미지 1개':q.lines+'개 대사')+'\n예상 '+usd(q.estimate)+'  ·  한도 계산용 예약액 '+usd(q.reserve)+'\n월 잔여 예산 '+usd(q.remaining)
 $('previewText').textContent=q.instructions+(vision?'':'\n\n'+JSON.stringify(q.previews||request.groups,null,2))
 $('sendWarning').textContent=q.token?'토큰 수와 비용은 추정치입니다. 요청 후 중단해도 이미 보낸 요청은 과금될 수 있습니다.':'예상 상한이 남은 예산을 초과합니다. 범위나 모델을 변경하거나 월 예산을 확인하세요.'
 $('sendNow').disabled=!q.token;dialog.querySelector('details').open=false
 return new Promise(resolve=>{
  dialog.returnValue=''
  dialog.onclose=()=>{
   $('cropPreview').removeAttribute('src');$('previewText').textContent=''
   resolve(dialog.returnValue==='yes'&&!!q.token)
  }
  $('reject').onclick=()=>dialog.close('no');$('sendNow').onclick=()=>dialog.close('yes')
  dialog.showModal()
 })
}
async function cloudTasks(kind,groups,receive){
 const model=settings[kind],request={kind,model,effort:settings.effort[model],groups}
 if(kind!=='vision')request.style=projectStyle
 update(0,'예상 비용 확인 중')
 const q=await api('cloud/quote',request)
 try{
  check()
  if(!await askApproval(q,request))return false
  for(let part=0;part<groups.length;part++){
   check()
   const {texts,usage}=await processAI({ticket:q.token,part,approved:true},part,groups.length)
   info.usage=usage;receive(texts,part)
  }
  return true
 }finally{
  if(q.token)await api('cloud/release',{token:q.token}).catch(()=>{})
  await refreshUsage().catch(()=>{})
 }
}

function recordPage(p){
 p.undo.push(snapshot(p));if(p.undo.length>45)p.undo.shift();p.redo=[];dirty()
}
function displayWork(){
 orig=hide=false;pageList();chooseLayer(Math.min(selected,pg()?.layers.length-1))
}
function scopePages(scope){
 return scope==='all'?pages:scope==='picked'?picked():[pg()]
}
function usable(p,scope,repair=false){
 return (scope==='one'?chosen():p.layers).filter(l=>l&&!l.points&&l.kind!=='image'&&(repair?!l.skipR:!l.skipT&&l.source?.trim()))
}
function collect(scope,blank=false){
 return scopePages(scope).map(p=>({p,items:usable(p,scope).filter(l=>(scope==='one'||!l.manual)&&(!blank||!l.text.trim()))})).filter(d=>d.items.length)
}
function contextFor(p,l){
 if(!settings.context)return []
 const last=[]
 function push(a){for(let t of a)if(!t.skipT&&t.source?.trim()){last.push(t.source.slice(0,600));if(last.length>5)last.shift()}}
 const idx=pages.indexOf(p)
 if(idx>0)push(pages[idx-1].layers)
 const end=p.layers.indexOf(l)
 if(end>=0)push(p.layers.slice(0,end))
 return last
}
async function convert(entries,review,commit){
 if(langs[0]!=='jpn_Jpan'||langs[1]!=='kor_Hang')return convertRaw(entries,review,commit)
 const reduced=[],fixed=new Map()
 for(const entry of entries){
  const items=entry.items.filter(l=>{
   if(!l.reference||l.reference.source!==l.source)return true
   fixed.set(l,review?l.text:l.reference.text);return false
  })
  if(items.length)reduced.push({...entry,items,original:entry})
 }
 if(reduced.length&&!await convertRaw(reduced,review,(e,texts)=>{
  let i=0;commit(e.original,e.original.items.map(l=>fixed.has(l)?fixed.get(l):texts[i++]))
 }))return false
 for(const e of entries)if(e.items.every(l=>fixed.has(l)))commit(e,e.items.map(l=>fixed.get(l)))
 return true
}
async function convertRaw(entries,review,commit){
 const kind=review?'review':'translate'
 if(settings[kind]==='local'){
  for(let i=0;i<entries.length;i++){
   const {items}=entries[i],texts=[]
   for(let j=0;j<items.length;j+=100){
    const batch=await processAI({langs,texts:items.slice(j,j+100).map(l=>l.source),style:projectStyle},i,entries.length)
    texts.push(...batch.texts)
   }
   check();commit(entries[i],texts)
  }
  return true
 }
 const parts=[],groupData=[]
 let prev=null
 for(const entry of entries){
  let before=contextFor(entry.p,entry.items[0])
  if(settings.context&&prev&&pages.indexOf(entry.p)===pages.indexOf(prev.p)+1&&entry.fresh&&!entry.region)before=prev.items.slice(-5).map(l=>l.source)
  const collected=[]
  for(let i=0;i<entry.items.length;i+=40){
   const items=entry.items.slice(i,i+40)
   const lines=items.map(l=>review?{source:l.source,draft:l.text}:{source:l.source})
   parts.push({lines,context:before})
   if(settings.context)before=[...before,...items.map(l=>l.source)].slice(-5)
   groupData.push({entry,collected})
  }
  prev=entry
 }
 return cloudTasks(kind,parts,(texts,i)=>{
  const {entry,collected}=groupData[i]
  collected.push(...texts)
  if(collected.length===entry.items.length)commit(entry,collected)
 })
}
function applyTranslation(entry,texts){
 const {p,items,fresh,region}=entry
 if(!items.length||texts&&items.length!==texts.length)throw Error('응답 개수가 맞지 않습니다.')
 recordPage(p)
 items.forEach((l,i)=>{
  if(texts){
   l.text=texts[i];l.em=null;l.manual=false
   if(l.pending&&!l.skipR){l.cover=normalCover(l);l.pending=false}
  }
 })
 if(fresh){
  clearGroup();p.issue=''
  if(!region)p.layers=p.layers.filter(l=>l.kind!=='auto')
  p.layers.push(...items)
 }
 if(p===pg())selected=p.layers.indexOf(items[0])
}
async function checkRole(role){
 if(!await ready){say('말풍 실행 파일로 다시 열어 주세요.');return false}
 if(settings[role]==='local')return true
 try{await refreshUsage()}catch(e){say(e.message);return false}
 if(!info.key){await openSettings('account');$('settingsMsg').textContent=roleTitles[role]+'에 사용할 OpenAI 키를 등록하세요. 유료 호출은 매번 별도 확인합니다.';return false}
 return true
}
async function translatePage(all=false,box=null,erase=false,only=false){
 if(!pg()||busy)return
 if(!erase&&!only&&(!allowedLang('translate',true)||!await checkRole('translate')))return
 if(only&&langs[0]!=='jpn_Jpan')return say('자동 인식은 일본어 전용입니다.')
 const list=all==='picked'?picked():all?pages:[pg()]
 if(!list.length)return say('페이지를 선택하세요.')
 if(!box&&list.some(p=>p.layers.some(l=>l.kind==='auto'))&&!confirm('기존 자동 인식 레이어를 교체합니다. 서식과 원문을 유지하려면 취소 후 단계별 작업에서 대사만 번역하세요. 계속할까요?'))return
 const localCombined=!only&&!erase&&settings.translate==='local'
 await task(erase?'배경 복원 중':only?'PC에서 원문 인식 중':localCombined?'내 PC에서 원문 인식과 번역 중':'1단계 · 원문 인식과 배경 준비',async()=>{
  let total=0,held=0,miss=[],errors=[],entries=[]
  try{
   for(let k=0;k<list.length;k++){
    check()
    const p=list[k]
    try{
     const {boxes,held:skipped}=await processAI({langs,image:p.src,box,erase,logo:$('logoMode').value,protect:$('protectArt').checked,ocrOnly:!localCombined,style:projectStyle},k,list.length)
     held+=skipped||0
     if(!boxes.length){if(skipped)continue;miss.push(pages.indexOf(p)+1);continue}
     const items=await Promise.all(boxes.map(async b=>{
      const l=autoBlock(b,erase?'erase':box?'region':'auto',p)
      l.bitmap=await loadImage(b.patch)
      if(!erase){if(l.fit?.decor==='logo')positionLogo(l,p,$('logoMode').value);applyMapping(l)}
      if(only){l.pending=true;l.cover='off'}
      return l
     }))
     if(!box)separateBoxes(items)
     check();const entry={p,items,fresh:true,region:!!box}
     if(erase||only||localCombined)applyTranslation(entry)
     else entries.push(entry)
     total+=items.length
    }catch(e){if(!stopping)p.issue=e.message;if(stopping||!all)throw e;errors.push((pages.indexOf(p)+1)+'쪽 '+e.message)}
   }
   if(entries.length){
    $('what').textContent='2단계 · '+roleLabel('translate')
    if(!await convert(entries,false,applyTranslation))return say('전송을 취소했습니다. 기존 레이어를 유지합니다.')
   }
   if(!erase)say(total+(only?'개 인식 · 대사를 확인한 후 대사만 번역을 누르세요.':'개 번역 완료')+(held?' · 그림·표제 '+held+'곳 원본 유지':'')+(miss.length?' · '+miss.join(', ')+'쪽 감지 결과 없음':''))
   if(errors.length)alert('처리하지 못한 페이지\n'+errors.join('\n').slice(0,1100))
  }finally{setMode('select');displayWork()}
 })
}
async function existing(scope,blank=false){
 if(!pg()||busy)return
 let entries=collect(scope,blank)
 if(!entries.length)return say('해당하는 원문이 없습니다. 원문만 인식을 먼저 사용해 보세요.')
 if(!allowedLang('translate')||!await checkRole('translate'))return
 if((scope!=='one'||entries[0].items.length>1)&&entries.some(e=>e.items.some(l=>l.text.trim()))&&!confirm('해당 대사의 기존 번역문을 교체합니다. 글자 위치와 서식은 유지됩니다. 계속할까요?'))return
 await task('대사 번역 · '+roleLabel('translate'),async()=>{
  try{
   let ok=await convert(entries,false,applyTranslation)
   say(ok?'대사 번역 완료 · 이미지 처리는 다시 하지 않았습니다.':'전송을 취소했습니다.')
  } finally{displayWork()}
 })
}
function cleanExisting(scope){
 let count=0
 for(let p of scopePages(scope)){
  const items=usable(p,scope,true).filter(l=>l.patch&&normalCover(l)!=='off'&&l.cover!==normalCover(l))
  if(!items.length)continue
  recordPage(p);for(let l of items){l.cover=normalCover(l);l.pending=false;count++}
 }
 displayWork();say(count?count+'개 영역의 배경을 복원했습니다.':'지울 영역이 없거나 이미 적용했습니다.')
}
function steps(proof){
 if(!pg())return say('먼저 이미지를 여세요.')
 $('stepHeading').textContent=proof?'AI 검수':'단계별 작업'
 $('localSteps').hidden=proof;$('proofSteps').hidden=!proof
 $('scopeAI').options[2].disabled=!chosen().length
 $('scopeAI').options[2].textContent='선택 레이어 '+chosen().length+'개'
 $('scopeAI').options[3].disabled=!pageMarks.size
 $('scopeAI').value=pageMarks.size?'picked':'page';$('scopeAI').onchange()
 $('proofInfo').textContent=roleLabel('review')+'로 일본어와 번역문을 대조합니다. 수정 제안 중 원하는 항목만 골라 반영할 수 있습니다.'
 $('stepBox').showModal()
}
$('scopeAI').onchange=()=>{$('detectOnly').disabled=$('scopeAI').value==='one'}
$('steps').onclick=()=>steps(false);$('proof').onclick=()=>steps(true)
for(let id of ['detectOnly','textOnly','cleanOnly','proofRun'])$(id).onclick=()=>{
 let scope=$('scopeAI').value;$('stepBox').close()
 if(id==='detectOnly')translatePage(scope==='picked'?'picked':scope==='all',null,false,true)
 if(id==='textOnly')existing(scope,$('blankOnly').checked)
 if(id==='cleanOnly')cleanExisting(scope)
 if(id==='proofRun')proofread(scope)
}
$('retry').onclick=()=>existing('one')
$('readCrop').onclick=async()=>{
 const target=layer()
 if(!target||target.points||busy||!allowedLang('vision',true)||!await checkRole('vision'))return
 const p=pg(),r=target.rect
 const x=clamp(Math.round(r.x),0,p.im.width),y=clamp(Math.round(r.y),0,p.im.height)
 const w=clamp(Math.round(r.w),0,p.im.width-x),h=clamp(Math.round(r.h),0,p.im.height-y)
 if(!(w>=4&&h>=4))return say('이미지 안에 유효한 영역이 필요합니다.')
 await task('일본어 다시 인식',async()=>{
  let src=''
  if(settings.vision==='local'){
   const res=await processAI({image:p.src,box:{x,y,w,h},ocrOnly:true})
   src=res.boxes[0]?.source
  }else{
   const c=document.createElement('canvas'),f=Math.min(1,768/Math.max(w,h))
   c.width=Math.max(1,Math.round(w*f));c.height=Math.max(1,Math.round(h*f))
   c.getContext('2d').drawImage(p.im,x,y,w,h,0,0,c.width,c.height)
   if(!await cloudTasks('vision',[{crop:c.toDataURL('image/png')}],t=>src=t[0]))return
  }
  if(!src)return say('인식한 글자가 없습니다.')
  if(target.source===src)return say('현재 원문과 같습니다.')
  if(!target.source||confirm('기존 원문을 아래 내용으로 바꿀까요? 번역문과 배경은 유지됩니다.\n\n'+src)){
   checkpoint();target.source=src;chooseLayer(selected);say('원문만 변경했습니다. 다시 번역으로 반영하세요.')
  }
 })
}
async function proofread(scope){
 const entries=collect(scope).map(e=>({...e,items:e.items.filter(l=>l.text.trim())})).filter(e=>e.items.length)
 if(!entries.length)return say('검수할 원문과 번역문이 없습니다.')
 if(!allowedLang('review')||!await checkRole('review'))return
 const changes=[]
 let done=false
 await task('AI 검수 · '+roleLabel('review'),async()=>{
  done=await convert(entries,true,({items,p},texts)=>items.forEach((l,i)=>{
   if(l.text!==texts[i])changes.push({l,p,text:texts[i]})
  }))
 })
 if(!changes.length){if(done)say('검수에서 달라진 대사가 없습니다.');return}
 const area=$('diffRows');area.replaceChildren()
 $('suggestions').querySelector('h1').textContent=done?'AI 검수 제안':'AI 검수 제안 · 완료된 부분만 표시'
 for(let c of changes){
  const row=append(area,'label')
  c.box=append(row,'input');c.box.type='checkbox'
  append(row,'span',c.l.text);append(row,'strong',c.text)
  append(row,'small',(pages.indexOf(c.p)+1)+'쪽 · '+c.l.source)
 }
 $('checkProof').checked=false
 $('checkProof').onchange=()=>changes.forEach(c=>c.box.checked=$('checkProof').checked)
 $('applyProof').onclick=()=>{
  const saved=new Set();let n=0
  for(let {box,l,p,text} of changes)if(box.checked){
   if(!saved.has(p)){saved.add(p);recordPage(p)}
   l.text=text;n++
  }
  $('suggestions').close();displayWork();say(n+'개 검수 제안을 적용했습니다.')
 }
 $('suggestions').onclose=()=>{area.replaceChildren();$('checkProof').onchange=$('applyProof').onclick=null}
 $('suggestions').showModal()
}
