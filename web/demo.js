// Original illustrated sample, rendered locally at full resolution.
function makeSample(){
 const page=document.createElement('canvas');page.width=1080;page.height=1390
 const c=page.getContext('2d')
 let seed=307
 function rnd(){seed=seed*16807%2147483647;return seed/2147483647}
 function rect(x,y,w,h,s){c.fillStyle=s;c.fillRect(x,y,w,h)}
 function shape(s,d,line,w=4){let p=new Path2D(d);if(s){c.fillStyle=s;c.fill(p)}if(line){c.strokeStyle=line;c.lineWidth=w;c.stroke(p)}}
 function line(s,w,...d){c.beginPath();c.moveTo(...d[0]);d.slice(1).forEach(x=>c.lineTo(...x));c.lineWidth=w;c.strokeStyle=s;c.stroke()}
 function oval(x,y,w,h,s,stroke,sw=5){c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=s;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=sw;c.stroke()}}
 function sky(y,h,cols){const g=c.createLinearGradient(0,y,0,y+h);cols.forEach((v,i)=>g.addColorStop(i/(cols.length-1),v));rect(0,y,1080,h,g)}
 const ink='#162c3d'
 rect(0,0,1080,1390,'#fffdf7')
 c.save();c.beginPath();c.rect(24,24,1032,745);c.clip()
 sky(24,650,['#28618a','#70bfc7','#f9d6aa','#ff8266'])
 for(let i=0;i<100;i++){
  let x=rnd()*1080,y=40+rnd()*405,r=rnd()*65+8
  oval(x,y,r,r*.08,'#fffad83a')
 }
 for(let i=0;i<100;i++){
  let x=rnd()*500+590,y=265+Math.sin(x*.013)*55+rnd()*63
  oval(x,y,35+rnd()*80,8+rnd()*27,'#ffefcf')
 }
 oval(675,451,91,91,'#fff4c2')
 for(let j=0;j<3;j++){
  let d='M0 760'
  for(let x=0;x<=1100;x+=20)d+=' L'+x+' '+(465+j*62+Math.sin(x*.013+j)*32+Math.sin(x*.036)*6+rnd()*13)
  shape(['#ac8491','#756f86','#42566e'][j],d+' L1100 760Z')
 }
 for(let x=0;x<1080;x+=20){
  let y=545+rnd()*55
  rect(x,y,23,200,'#324c64')
  for(let j=0;j<4;j++)if(rnd()<.5)rect(x+4,y+j*13+4,9,5,'#ffdb96')
 }
 for(let i=0;i<9;i++){
  const x=450+rnd()*270,y=216+rnd()*130
  shape(null,'M'+x+' '+y+'q12 -5 19 6q5 -11 18 -12',ink,3)
 }
 for(let i=0;i<4;i++)shape(null,'M-40 '+(255+i*22)+'Q550 '+(485+i*24)+' 1140 '+(114+i*28),ink,i%2===0?5:2)
 for(const [x,y] of [[80,227],[900,85]]){
  rect(x,y,17,690,ink);rect(x-80,y+63,170,11,ink);rect(x-37,y+25,96,9,ink)
  for(let i=-75;i<=75;i+=50)rect(x+i,y+43,10,26,ink)
  line(ink,6,[x-71,y+68],[x+6,y+126],[x+78,y+68])
 }
 rect(0,690,1080,80,ink)
 function train(x,y,s){
  c.save();c.translate(x,y);c.scale(s,s)
  shape('#fcddac','M0 32Q0 0 40 0H1180Q1220 0 1220 38V237H0Z',ink,7)
  rect(0,153,1220,51,'#bd5046');rect(0,211,1220,15,'#993e3b');rect(0,5,1220,15,'#6f6c70')
  for(let i=0;i<10;i++){
   const x=18+119*i;let door=i%4===1
   if(door){rect(x-2,30,110,202,ink);rect(x+2,34,102,196,'#eeae83');rect(x+51,30,4,204,ink)}
   rect(x+6,46,94,89,ink);rect(x+12,52,82,76,'#638c97');rect(x+12,93,82,35,'#3f5a6c')
   shape('#bde1dc66','M'+(x+13)+' 53h62l-50 74h-12Z')
   if(i%3===0){oval(x+67,87,15,16,ink);oval(x+67,124,26,25,ink)}
   rect(x+46,46,5,88,ink)
  }
  rect(0,232,1220,15,ink);c.restore()
 }
 train(-90,565,.88)
 rect(0,701,1080,8,ink);rect(0,723,1080,5,ink)
 for(let i=0;i<1080;i+=70)rect(i,683,8,100,ink)
 c.restore()
 c.save();c.beginPath();c.rect(24,794,1032,572);c.clip()
 sky(794,570,['#50759a','#fdcda0','#ff9466','#4a475b'])
 for(let i=0;i<12;i++)oval(rnd()*940,994+rnd()*180,195,6+rnd()*18,'#ffe3b5a6')
 oval(518,1062,84,84,'#fff5be')
 shape('#805e78','M0 1156L210 1056 438 1155 515 1129 725 1098 1080 1129V1390H0Z')
 train(607,862,2.02)
 shape('#344359','M0 1165L626 1230 930 1390H0Z')
 line('#ffe4a8',8,[0,1183],[471,1240],[689,1390])
 for(let i=0;i<5;i++)line(ink,4,[-30,1230+i*42],[518,1265+i*44])
 rect(52,810,23,408,ink);shape(ink,'M0 800H639L0 934Z')
 // Platform silhouette with scarf, shoulder bag and warm rim light
 shape(ink,'M313 1047Q276 1089 263 1187L278 1197 263 1276 293 1280 288 1368H311L333 1281H352L379 1370H402L390 1279 425 1272 388 1168 399 1106 367 1058Z')
 oval(337,1001,51,61,ink);shape(ink,'M287 987Q282 1042 239 1074Q288 1083 325 1053L366 1049 377 1027 394 1014 380 990Z')
 shape('#e76350','M290 1051Q351 1045 368 1059L378 1083 307 1072Q225 1133 103 1076Q208 1096 290 1051Z')
 line('#f9c487',5,[379,972],[388,1006],[381,1031])
 line('#ffd797',4,[374,1084],[399,1110],[393,1141])
 shape('#46566c','M293 1171L360 1156 373 1227 300 1242Z',ink,6);line('#46566c',7,[306,1086],[329,1165])
 for(let j=0;j<40;j++){let x=rnd()*610,y=rnd()*400+865;oval(x,y,rnd()*3+1,2,'#ffe799')}
 c.restore()
 c.strokeStyle=ink;c.lineWidth=6;c.strokeRect(24,24,1032,745);c.strokeRect(24,794,1032,572)
 function bubble(x,y,w,h,lines,side=1){
  let tx=x+side*w*.49,ty=y+h*.81
  shape('white','M'+(tx-24)+' '+(ty-25)+'L'+(tx+side*70)+' '+(ty+62)+'L'+(tx+23)+' '+(ty-22),ink,5)
  oval(x,y,w,h,'white',ink)
  shape('white','M'+(tx-22)+' '+(ty-30)+'L'+(tx+side*63)+' '+(ty+53)+'L'+(tx+20)+' '+(ty-26))
  c.fillStyle='#132435';c.textAlign='center';c.textBaseline='middle';c.font='bold 41px "Yu Gothic","Meiryo",sans-serif'
  lines.forEach((s,i)=>c.fillText(s,x,y+6+(i-(lines.length-1)/2)*57))
 }
 bubble(307,187,233,121,['今日も','いい天気ですね。'])
 bubble(819,987,193,115,['また明日！'],-1)
 return page.toDataURL('image/png')
}
