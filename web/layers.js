'use strict'
function planes(p,withoutText=false){
 const under=[],letters=[],over=[]
 for(const [idx,l] of p.layers.entries()){
  if(!l.visible)continue
  const name=' '+(idx+1)
  if(l.kind==='image'){
   letters.push({l,name:'Image'+name,draw(c){
    c.save();c.globalAlpha=(l.opacity??100)/100;c.translate(l.x+l.w/2,l.y+l.h/2)
    c.rotate(l.angle*Math.PI/180);c.drawImage(l.bitmap,-l.w/2,-l.h/2,l.w,l.h);c.restore()
   }})
   continue
  }
  const base=l.kind==='restore'||l.restore?over:under
  if(l.points){
   base.push({l,name:(l.kind==='restore'?'Restore':'Brush')+name,draw(c){
    const pts=l.points;c.save();c.lineWidth=l.radius;c.lineJoin=c.lineCap='round';c.strokeStyle=l.kind==='restore'?c.createPattern(p.im,'no-repeat'):l.color
    c.beginPath();c.moveTo(...pts[0]);if(pts.length===1)c.lineTo(pts[0][0]+.001,pts[0][1]);else for(let i=1;i<pts.length;i++)c.lineTo(...pts[i]);c.stroke();c.restore()
   }})
  }else{
   if(l.cover==='patch'&&l.bitmap)base.push({l,name:(l.restore?'Restore':'Repair')+name,draw(c){
    c.save();c.filter=l.light?'brightness('+l.light+')':'none'
    c.drawImage(l.bitmap,l.rect.x,l.rect.y,l.rect.w,l.rect.h);c.restore()
   }})
   if(l.cover==='color')base.push({l,name:'Fill'+name,draw(c){c.fillStyle=l.bg;c.fillRect(l.rect.x,l.rect.y,l.rect.w,l.rect.h)}})
   if(!withoutText&&!l.hideWords&&l.text)letters.push({l,name:'Text'+name,draw:c=>lettering(c,l)})
  }
 }
 return [...under,...letters,...over]
}
function canvasOf(w,h){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas
}
function bounds(data,w,h){
 let left=w,top=h,right=-1,bottom=-1
 for(let y=0;y<h;y++)for(let x=0,i=y*w*4+3;x<w;x++,i+=4)if(data[i]){
  if(x<left)left=x;if(y<top)top=y;if(x>right)right=x;if(y>bottom)bottom=y
 }
 return right>=0?{x:left,y:top,w:right-left+1,h:bottom-top+1}:null
}
function saveCutout(){
 if(!pg())return
 const p=pg(),set=chosen()
 const canvas=canvasOf(p.im.width,p.im.height),c=canvas.getContext('2d')
 for(const part of planes(p))if(set.includes(part.l)&&/^(Image|Text)/.test(part.name))part.draw(c)
 const box=bounds(c.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)
 if(!box)return say('보이는 글자 또는 그림을 선택하세요.')
 const crop=canvasOf(box.w,box.h);crop.getContext('2d').drawImage(canvas,-box.x,-box.y)
 crop.toBlob(blob=>saveFile(blob,cleanName($('title').value)+'_레이어.png'))
}
// PSD v1, 8-bit RGB. Each drawing pass is a separate cropped, uncompressed RGBA layer.
async function layeredPSD(p){
 const w=p.im.width,h=p.im.height
 if(Math.max(w,h)>30000||w*h>24000000)throw Error('PSD는 한 변 3만 px, 2400만 화소 이하에서 지원합니다.')
 const canvas=canvasOf(w,h),c=canvas.getContext('2d',{willReadFrequently:true})
 const u16=n=>Uint8Array.of(n>>8,n),u32=n=>Uint8Array.of(n>>>24,n>>>16,n>>8,n),empty=u32(0)
 const stack=[{name:'Original',draw:cc=>cc.drawImage(p.im,0,0)},...planes(p)]
 const records=[],pixels=[]
 let bytes=0
 for(const part of stack){
  check();c.clearRect(0,0,w,h);part.draw(c)
  const raw=c.getImageData(0,0,w,h).data,box=bounds(raw,w,h)
  if(!box)continue
  const {x,y,w:bw,h:bh}=box,n=bw*bh
  bytes+=4*n
  if(bytes>350000000)throw Error('PSD 레이어가 너무 큽니다. 레이어 수를 줄여 주세요.')
  const channels=[],blocks=[]
  for(const k of [0,1,2,3]){
   channels.push(u16(k===3?-1:k),u32(n+2))
   const plane=new Uint8Array(n)
   for(let row=0,t=0;row<bh;row++)for(let j=0,s=((y+row)*w+x)*4+k;j<bw;j++,s+=4)plane[t++]=raw[s]
   blocks.push(u16(0),plane)
  }
  const label=new TextEncoder().encode(part.name),pascal=new Uint8Array(Math.ceil((label.length+1)/4)*4)
  pascal[0]=label.length;pascal.set(label,1)
  records.push(new Blob([u32(y),u32(x),u32(y+bh),u32(x+bw),u16(4),...channels,'8BIMnorm',Uint8Array.of(255,0,8,0),u32(8+pascal.length),empty,empty,pascal]))
  pixels.push(new Blob(blocks))
  if(records.length%3===0)await wait(1)
 }
 const body=new Blob([u16(records.length),...records,...pixels])
 const opaque=canvasOf(w,h).getContext('2d')
 render(opaque,p);opaque.globalCompositeOperation='destination-over';opaque.fillStyle='#fff';opaque.fillRect(0,0,w,h)
 const composite=opaque.getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3)
 for(let k=0;k<3;k++)for(let i=0;i<w*h;i++)rgb[k*w*h+i]=composite[4*i+k]
 return new Blob(['8BPS',u16(1),new Uint8Array(6),u16(3),u32(h),u32(w),u16(8),u16(3),empty,empty,u32(body.size+8),u32(body.size),body,empty,u16(0),rgb],{type:'image/vnd.adobe.photoshop'})
}
