// ZIP32, stored files. PNG/JPEG/WebP are compressed already.
const zipTable=Uint32Array.from({length:256},(_,i)=>{
 for(let k=0;k<8;k++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0
})
function zipHeader(size,fill){
 const buf=new Uint8Array(size),v=new DataView(buf.buffer)
 fill((o,n)=>v.setUint16(o,n,true),(o,n)=>v.setUint32(o,n,true));return buf
}
async function zipPages(blobs,progress){
 let parts=[],directory=[],offset=0,dirLength=0
 if(blobs.length>=65535)throw Error('파일 수가 너무 많습니다.')
 for(let i=0;i<blobs.length;i++){
  const {name,blob}=blobs[i],s=blob.size,n=new TextEncoder().encode(name)
  let crc=-1
  for(const b of new Uint8Array(await blob.arrayBuffer()))crc=(crc>>>8)^zipTable[(crc^b)&255]
  crc=(crc^-1)>>>0
  function common(u,v,k){u(k,20);u(k+2,2048);u(k+8,0x21);v(k+10,crc);v(k+14,s);v(k+18,s);u(k+22,n.length)}
  const local=zipHeader(30,(u,v)=>{v(0,0x04034b50);common(u,v,4)})
  const dir=zipHeader(46,(u,v)=>{v(0,0x02014b50);u(4,20);common(u,v,6);v(42,offset)})
  parts.push(local,n,blob);directory.push(dir,n)
  offset+=30+n.length+s;dirLength+=46+n.length
  if(offset+dirLength>=0xffffffff)throw Error('ZIP은 4GB 미만으로 나누어 저장해 주세요.')
  progress((i+1)/blobs.length)
 }
 const end=zipHeader(22,(u,v)=>{v(0,0x06054b50);u(8,blobs.length);u(10,blobs.length);v(12,dirLength);v(16,offset)})
 return new Blob([...parts,...directory,end],{type:'application/zip'})
}
