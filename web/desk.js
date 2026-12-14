'use strict'
const pageMarks=new Set(),marks=new Set()
let picking=false,grouping=false,lastPage=null,anchor=null,clipboard=[],langs=['jpn_Jpan','kor_Hang']
const languageNames={jpn_Jpan:'일본어',kor_Hang:'한국어',eng_Latn:'영어',zho_Hans:'중국어 간체',zho_Hant:'중국어 번체',deu_Latn:'독일어',fra_Latn:'프랑스어',spa_Latn:'스페인어',vie_Latn:'베트남어',tha_Thai:'태국어'}
const picked=()=>pages.filter(p=>pageMarks.has(p))
function chosen(){
 const set=pg()?.layers.filter(l=>marks.has(l))||[]
 return set.length?set:layer()?[layer()]:[]
}
function toggleMark(list,set,first,item,range){
 if(range&&list.includes(first)){
  const a=list.indexOf(first),b=list.indexOf(item)
  for(const entry of list.slice(Math.min(a,b),Math.max(a,b)+1))set.add(entry)
 }else if(set.has(item))set.delete(item)
 else set.add(item)
}
function markPage(e,p,i){
 if(!picking&&!e.ctrlKey&&!e.shiftKey){lastPage=p;go(i);return}
 toggleMark(pages,pageMarks,lastPage||pg(),p,e.shiftKey)
 if(!e.shiftKey)lastPage=p
 picking=true;pageList()
}
function markLayer(e,l,i){
 setMode('select')
 if(!grouping&&!e.ctrlKey&&!e.shiftKey){marks.clear();anchor=l;chooseLayer(i);return}
 toggleMark(pg().layers,marks,anchor||layer(),l,e.shiftKey)
 if(!e.shiftKey)anchor=l
 grouping=true;chooseLayer(pg().layers.indexOf(marks.has(l)?l:[...marks].at(-1)))
}
function pageControls(){
 for(const p of pageMarks)if(!pages.includes(p))pageMarks.delete(p)
 if(!pages.length)picking=false
 $('pickPages').textContent=picking?'선택 종료 '+pageMarks.size:'여러 장 선택'
 $('pageOps').hidden=!picking;$('runPicked').disabled=!pageMarks.size
 $('pickAll').textContent=pageMarks.size===pages.length?'해제':'전체'
 $('scope').querySelector('[value=picked]').disabled=!pageMarks.size
 $('up').disabled=pageMarks.size?pages[0]&&pageMarks.has(pages[0]):!index
 $('down').disabled=pageMarks.size?pageMarks.has(pages.at(-1)):index>=pages.length-1
}
function layerControls(){
 for(const l of marks)if(!pg()?.layers.includes(l))marks.delete(l)
 $('pickLayers').textContent=grouping?'선택 종료 '+marks.size:'여러 레이어 선택'
 $('batch').disabled=!chosen().length
 $('selectEvery').textContent=marks.size&&marks.size===pg()?.layers.length?'해제':'전체'
 $('del').title=marks.size?'선택 '+marks.size+'개 삭제':'레이어 삭제'
}
function clearGroup(){marks.clear();anchor=null;grouping=false}
function reorder(from,to){
 if(!pages[from]||!pages[to])return
 if(!pageMarks.has(pages[from])){pages.splice(to,0,pages.splice(from,1)[0]);dirty();go(to);return}
 const block=picked(),others=pages.filter(p=>!pageMarks.has(p)),target=pages[to]
 if(pageMarks.has(target))return
 others.splice(others.indexOf(target)+(to>from?1:0),0,...block)
 pages=others;dirty();go(pages.indexOf(block[0]))
}
function shiftPages(delta){
 const edge=pageMarks.size?pages.indexOf(delta<0?picked()[0]:picked().at(-1)):index
 reorder(edge,edge+delta)
}
function deletePages(){
 if(!pg())return
 const doomed=pageMarks.size?picked():[pg()]
 if(confirm(doomed.length+'페이지와 편집 기록을 삭제할까요? 이 작업은 되돌릴 수 없습니다. 원본 파일은 유지됩니다.')){
  pages=pages.filter(p=>!doomed.includes(p));pageMarks.clear();picking=false;dirty();go(index)
 }
}
function removeChosen(){
 const group=chosen()
 if(!group.length||group.length>1&&!confirm(group.length+'개 레이어를 삭제할까요?'))return
 checkpoint();pg().layers=pg().layers.filter(l=>!group.includes(l));clearGroup();chooseLayer(-1);pageList()
}
function copyLayers(){
 clipboard=chosen().filter(l=>!l.points&&l.kind!=='erase').map(l=>({...l}))
 if(clipboard.length)say(clipboard.length+'개 복사 · 글자와 그림만 복사됩니다.')
}
function pasteLayers(){
 if(!clipboard.length||!pg())return
 checkpoint();clearGroup()
 for(const src of clipboard){
  const box={x:clamp(src.x+12,0,Math.max(0,pg().im.width-src.w)),y:clamp(src.y+12,0,Math.max(0,pg().im.height-src.h)),w:src.w,h:src.h}
  const l={...src,...box,rect:box,kind:src.kind==='image'?'image':'text',visible:true,cover:'off',pending:false,fit:null,hideWords:false}
  if(l.kind!=='image'){delete l.bitmap;delete l.patch;delete l.tinted}
  pg().layers.push(l);marks.add(l)
 }
 grouping=marks.size>1;if(!grouping)marks.clear()
 chooseLayer(pg().layers.length-1);pageList()
}
function changeGroup(fn){
 const a=chosen();if(!a.length)return
 checkpoint();fn(a);chooseLayer(selected);pageList()
}
function toggleGroup(k){
 changeGroup(a=>{const val=!a.every(l=>l[k]);for(const l of a)l[k]=val})
}
function startGroup(){
 const a=chosen();if(!a.length)return
 $('bulkTitle').textContent=a.length+'개 레이어'
 $('targetT').textContent=a.every(l=>l.skipT)?'번역 대상에 포함':'번역 제외 · ⇧T'
 $('targetR').textContent=a.every(l=>l.skipR)?'지우기 대상에 포함':'지우기 제외 · ⇧R'
 $('bulkBox').showModal()
}
function languageUI(pair){
 langs=Array.isArray(pair)&&pair.length===2&&pair.every(id=>Object.hasOwn(languageNames,id))?pair:['jpn_Jpan','kor_Hang']
 $('languages').textContent=langs.map(id=>languageNames[id]).join(' → ')
 $('source').previousElementSibling.querySelector('label').textContent=languageNames[langs[0]]+' 원문'
 $('translated').previousElementSibling.querySelector('label').textContent=languageNames[langs[1]]+' 식자'
}
function allowedLang(role,ocr=false){
 if(ocr&&langs[0]!=='jpn_Jpan'){say('이미지 인식은 일본어 전용입니다. 다른 언어는 원문을 직접 입력하세요.');return false}
 if(settings[role]!=='local'&&langs.join()!=='jpn_Jpan,kor_Hang'){say('이 언어 조합은 AI 설정에서 번역을 내 PC로 선택하세요.');return false}
 return true
}
let reading=[],cursorPage=0,readOriginal=false,readHidden=false
function turnPage(delta){
 if(!reading.length)return
 cursorPage=clamp(cursorPage+delta,0,reading.length-1)
 const p=reading[cursorPage],c=$('large')
 c.width=p.im.width;c.height=p.im.height;render(c.getContext('2d'),p,readOriginal,readHidden)
 $('readPos').textContent=(pages.indexOf(p)+1)+'쪽 · '+(cursorPage+1)+' / '+reading.length
 $('readOrig').classList.toggle('active',readOriginal);$('readHide').classList.toggle('active',readHidden)
}
function readPages(){
 if(!pg())return
 reading=pageMarks.size?picked():pages.slice();cursorPage=Math.max(0,reading.indexOf(pg()))
 readOriginal=readHidden=false;$('reader').showModal();turnPage(0)
}
function deskKeys(e,k,ctrl){
 if(ctrl&&k==='c'&&chosen().length){e.preventDefault();copyLayers();return true}
 if(ctrl&&k==='v'&&clipboard.length&&!e.shiftKey){e.preventDefault();pasteLayers();return true}
 if(ctrl&&k==='a'){e.preventDefault();$('selectEvery').click();return true}
 if(ctrl)return false
 if(e.shiftKey&&k==='t'){toggleGroup('skipT');return true}
 if(e.shiftKey&&k==='r'){toggleGroup('skipR');return true}
 if(e.shiftKey&&/^Digit[0-9]$/.test(e.code)){quickPreset((Number(e.code.at(-1))+9)%10);return true}
 if(k==='f'){readPages();return true}
 if(k==='q'){$('quickTools').hidden=!$('quickTools').hidden;return true}
 if(k==='escape'){clearGroup();setMode('select');chooseLayer(-1);return true}
 if(k==='enter'&&mode==='mask'&&$('shape').value==='poly'){e.preventDefault();$('closePoly').click();return true}
 return false
}
window.addEventListener('DOMContentLoaded',()=>{
 $('pickPages').onclick=()=>{picking=!picking;if(!picking)pageMarks.clear();pageList()}
 $('pickAll').onclick=()=>{if(pageMarks.size===pages.length)pageMarks.clear();else pages.forEach(p=>pageMarks.add(p));pageList()}
 $('runPicked').onclick=()=>translatePage('picked')
 $('jumpPage').onclick=()=>{const n=Number(prompt('이동할 페이지 번호 (1~'+pages.length+')',index+1));if(Number.isInteger(n)&&pages[n-1])go(n-1)}
 $('pickLayers').onclick=()=>{if(grouping)clearGroup();else grouping=true;layerList()}
 $('selectEvery').onclick=()=>{
  if(!pg())return
  if(marks.size===pg().layers.length){clearGroup();chooseLayer(-1);return}
  grouping=true;pg().layers.forEach(l=>marks.add(l));chooseLayer(pg().layers.length-1)
 }
 $('batch').onclick=startGroup
 const actions={bulkStyle:openDesigner,duplicate:()=>{copyLayers();pasteLayers()},toggleLayer:()=>changeGroup(a=>{let on=a.some(l=>!l.visible);for(const l of a)l.visible=on}),toggleWords:()=>toggleGroup('hideWords'),targetT:()=>toggleGroup('skipT'),targetR:()=>toggleGroup('skipR'),readSelection:readSelected,translateSelection:()=>existing('one'),applyMask:()=>cleanExisting('one'),colorMatch:tintSelection,asPNG:saveCutout,removePicked:removeChosen}
 for(const [id,fn] of Object.entries(actions))$(id).onclick=e=>{e.preventDefault();$('bulkBox').close();fn()}
 $('fullView').onclick=readPages;$('prevRead').onclick=()=>turnPage(-1);$('nextRead').onclick=()=>turnPage(1)
 $('readOrig').onclick=()=>{readOriginal=!readOriginal;turnPage(0)}
 $('readHide').onclick=()=>{readHidden=!readHidden;readOriginal=false;turnPage(0)}
 $('exitRead').onclick=()=>$('reader').close()
 $('reader').onclose=()=>{reading=[];$('large').width=1}
 $('reader').onkeydown=e=>{const id={arrowleft:'prevRead',arrowright:'nextRead',o:'readOrig',t:'readHide'}[e.key.toLowerCase()];if(id){e.preventDefault();$(id).click()}}
 $('theme').onclick=()=>{document.body.classList.toggle('night');localStorage.setItem('night',document.body.classList.contains('night')?'1':'0')}
 document.body.classList.toggle('night',localStorage.getItem('night')==='1')
 for(const [k,v] of Object.entries(languageNames))for(const id of ['fromLang','toLang'])$(id).add(new Option(v,k))
 $('languages').onclick=()=>{[$('fromLang').value,$('toLang').value]=langs;$('langBox').returnValue='';$('langBox').showModal()}
 $('langBox').onclose=()=>{if($('langBox').returnValue==='ok'){languageUI([$('fromLang').value,$('toLang').value]);dirty()}}
})
