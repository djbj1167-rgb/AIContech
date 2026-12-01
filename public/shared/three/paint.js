/* 절차적 결함 질감 생성. 기준 HTML의 p2_paint.js를 모듈로 옮겼다. 실제 현장 사진이 없을 때의 교육·샘플용 시각화다. */
const TW=1024,TH=640;
function mkCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function rng(seed){let s=(seed>>>0)||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return((s>>>0)%100000)/100000}}
function jpoly(cx,cy,rx,ry,R,n=18){const p=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2,k=.72+R()*.45;p.push([cx+Math.cos(a)*rx*k,cy+Math.sin(a)*ry*k])}return p}
function ppath(c,pts){c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath()}
function walk(R,x0,y0,x1,y1,n,amp){const p=[[x0,y0]];for(let i=1;i<=n;i++){const t=i/n;p.push([x0+(x1-x0)*t+(R()-.5)*amp,y0+(y1-y0)*t+(R()-.5)*amp*.4])}return p}
function strk(c,pts,w,st){c.strokeStyle=st;c.lineWidth=w;c.lineCap='round';c.lineJoin='round';c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.stroke()}
function wet(c,cx,cy,rx,ry,a){c.save();c.translate(cx,cy);c.scale(1,ry/rx);const g=c.createRadialGradient(0,0,0,0,0,rx);g.addColorStop(0,`rgba(30,40,52,${a})`);g.addColorStop(1,'rgba(30,40,52,0)');c.fillStyle=g;c.fillRect(-rx,-rx,2*rx,2*rx);c.restore()}
function eff(c,x,y,len,w,a,R){const p=walk(R,x,y,x+(R()-.5)*14,y+len,6,6);strk(c,p,w,`rgba(246,246,240,${a})`);if(c.__b)strk(c.__b,p,w+1,'#e8e8e8')}
function rust(c,x,y,len,w,a,R){const p=walk(R,x,y,x+(R()-.5)*18,y+len,6,6);const g=c.createLinearGradient(0,y,0,y+len);g.addColorStop(0,`rgba(150,70,25,${a})`);g.addColorStop(1,'rgba(150,70,25,0)');strk(c,p,w,g)}

function baseTex(c,b,R){
 c.fillStyle='#a6a59f';c.fillRect(0,0,TW,TH);b.fillStyle='#808080';b.fillRect(0,0,TW,TH);
 for(let i=0;i<45;i++){const x=R()*TW,y=R()*TH,r=60+R()*140,g=c.createRadialGradient(x,y,0,x,y,r),d=R()<.5;g.addColorStop(0,d?'rgba(70,70,65,.13)':'rgba(230,230,225,.14)');g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)}
 for(let i=0;i<9000;i++){const x=R()*TW,y=R()*TH;c.fillStyle=R()<.5?`rgba(80,80,75,${.1+R()*.25})`:`rgba(220,220,214,${.1+R()*.25})`;c.fillRect(x,y,1+R()*1.6,1+R()*1.6);const g=100+R()*60|0;b.fillStyle=`rgb(${g},${g},${g})`;b.fillRect(x,y,1.5,1.5)}
 for(let i=0;i<260;i++){const x=R()*TW,y=R()*TH,r=1+R()*2.6;c.fillStyle='rgba(40,40,38,.45)';c.beginPath();c.ellipse(x,y,r,r*.8,0,0,7);c.fill();b.fillStyle='#4a4a4a';b.beginPath();b.arc(x,y,r,0,7);b.fill()}
 strk(c,[[0,320],[TW,320]],2,'rgba(50,50,48,.35)');strk(c,[[0,323],[TW,323]],1,'rgba(240,240,235,.25)');strk(b,[[0,320],[TW,320]],3,'#505050');
 [[170,160],[854,160],[170,480],[854,480]].forEach(([x,y])=>{c.fillStyle='rgba(45,45,42,.75)';c.beginPath();c.arc(x,y,9,0,7);c.fill();b.fillStyle='#303030';b.beginPath();b.arc(x,y,9,0,7);b.fill()});
}
function cavity(c,b,cx,cy,rx,ry,R,deep){
 const pts=jpoly(cx,cy,rx,ry,R,20);
 c.save();ppath(c,pts);c.fillStyle='#8a867d';c.fill();c.lineWidth=4;c.strokeStyle='#33312d';c.stroke();c.clip();
 for(let i=0;i<280;i++){const x=cx+(R()-.5)*rx*2.4,y=cy+(R()-.5)*ry*2.4;c.fillStyle=`rgba(${150+R()*50|0},${140+R()*40|0},${125+R()*30|0},.8)`;c.beginPath();c.arc(x,y,2+R()*5,0,7);c.fill()}
 const g=c.createRadialGradient(cx,cy,5,cx,cy,Math.max(rx,ry));g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(0,0,0,.45)');c.fillStyle=g;c.fillRect(cx-rx*1.4,cy-ry*1.4,rx*2.8,ry*2.8);c.restore();
 b.save();ppath(b,pts);b.fillStyle=deep?'#101010':'#262626';b.fill();b.lineWidth=6;b.strokeStyle='#e0e0e0';b.stroke();b.restore();
 return pts;
}
function bar(c,b,meta,x0,x1,y,r,state,R){
 const col={ok:'#7a7d80',rust:'#8d4b24',heavy:'#6e3517',thin:'#5d2e14',broken:'#5d2e14'}[state];
 const mid=(x0+x1)/2,segs=state==='broken'?[[x0,mid-34],[mid+34,x1]]:[[x0,x1]];
 const rr=(state==='thin'||state==='broken')?r*.62:r;
 segs.forEach(([a,e])=>{
  c.fillStyle='rgba(120,60,20,.28)';c.fillRect(a,y-rr-5,e-a,2*rr+10);
  strk(c,[[a,y],[e,y]],rr*2,col);strk(c,[[a,y-rr*.4],[e,y-rr*.4]],Math.max(1,rr*.5),'rgba(255,200,150,.28)');
  for(let x=a;x<e;x+=9)strk(c,[[x,y-rr],[x+4,y+rr]],1.5,'rgba(0,0,0,.35)');
  strk(b,[[a,y],[e,y]],rr*2,'#d8d8d8');
  meta.rebars.push({x0:a,x1:e,y,r:rr,state});
 });
 if(state!=='ok')rust(c,mid+(R()-.5)*60,y+rr,70+R()*60,10,.55,R);
}
function gauge(c){
 const x=775,y=428,w=235,h=200;
 c.fillStyle='rgba(250,250,246,.96)';c.fillRect(x,y,w,h);c.strokeStyle='#222';c.lineWidth=2;c.strokeRect(x,y,w,h);
 c.fillStyle='#111';c.font='bold 14px sans-serif';c.fillText('균열폭 게이지 (확대 표시)',x+10,y+22);
 [.1,.2,.3,.5,1.0].forEach((mm,i)=>{const yy=y+48+i*30;strk(c,[[x+14,yy],[x+120,yy]],Math.max(1,mm*7),'#111');c.fillStyle='#111';c.font='13px sans-serif';c.fillText(mm.toFixed(1)+' mm',x+136,yy+5)});
}
function pCrack(c,b,L,R,meta){
 const mm=[.05,.2,.35,.7,1.5][L-1],w=Math.max(1,mm*7),x0=330+R()*200;
 const main=walk(R,x0,-10,x0+(R()-.5)*140,TH+10,26,34);
 if(L>=4)wet(c,main[17][0],main[17][1],170,160,.38);
 if(L>=4)for(let i=0;i<18;i++){const p=main[6+(R()*16|0)];eff(c,p[0]+(R()-.5)*10,p[1],30+R()*90,2+R()*5,.75,R)}
 if(L>=3){const s=main[8+(R()*6|0)],br=walk(R,s[0],s[1],s[0]+(R()<.5?-1:1)*(120+R()*90),s[1]+60+R()*50,10,16);strk(c,br,w*.55,'#2b2a28');strk(b,br,w*.55+1,'#101010')}
 if(L>=4)rust(c,main[10][0],main[10][1],120,7,.6,R);
 if(L>=5){cavity(c,b,main[9][0]+10,main[9][1],46,30,R,true);cavity(c,b,main[19][0]-8,main[19][1],38,26,R,true);const p2=main.map(p=>[p[0]+34,p[1]]);strk(c,p2,w*.5,'#2b2a28');for(let i=0;i<4;i++)rust(c,main[12+i][0],main[12+i][1],140,8,.6,R)}
 strk(c,main,w+2,`rgba(0,0,0,${L===1?.06:.18})`);strk(c,main,w,`rgba(30,29,27,${L===1?.4:.95})`);strk(b,main,w+2,'#0e0e0e');
 gauge(c);b.fillStyle='#8a8a8a';b.fillRect(775,428,235,200);
}
function pLeak(c,b,L,R,meta){
 if(L===1)return;const sx=520;
 wet(c,sx,330,L===2?170:L===3?210:310,L===2?60:L===3?130:230,L===2?.3:.42);
 if(L>=3){const j=walk(R,sx,0,sx+(R()-.5)*20,330,12,10);strk(c,j,2.5,'#2c2b29');for(let i=0;i<(L===3?16:30);i++)eff(c,sx-60+R()*120,320+R()*10,40+R()*(L===3?80:150),2+R()*5,.55+R()*.3,R)}
 if(L>=4){for(let i=0;i<12;i++){const x=sx-150+R()*300,len=50+R()*90;c.fillStyle='rgba(244,242,232,.93)';c.beginPath();c.moveTo(x-7,322);c.lineTo(x+7,322);c.lineTo(x+(R()-.5)*4,322+len);c.closePath();c.fill();b.fillStyle='#e8e8e8';b.beginPath();b.moveTo(x-7,322);b.lineTo(x+7,322);b.lineTo(x,322+len);b.closePath();b.fill()}
  for(let i=0;i<6;i++)rust(c,sx-110+R()*220,330,120+R()*160,6+R()*8,.62,R)}
 if(L>=5){const g=c.createLinearGradient(0,460,0,TH);g.addColorStop(0,'rgba(110,80,50,0)');g.addColorStop(1,'rgba(110,80,50,.65)');c.fillStyle=g;c.fillRect(0,460,TW,180);cavity(c,b,300,470,75,48,R,true);bar(c,b,meta,235,365,470,6,'thin',R);for(let i=0;i<8;i++)rust(c,200+R()*600,300,250,9,.55,R)}
}
function pSpall(c,b,L,R,meta){
 if(L===1)return;
 if(L===2){for(let i=0;i<42;i++){const x=250+R()*520,y=180+R()*300,rx=5+R()*14,pts=jpoly(x,y,rx,rx*.8,R,9);ppath(c,pts);c.fillStyle='rgba(190,186,174,.9)';c.fill();c.strokeStyle='rgba(60,58,52,.7)';c.lineWidth=1.5;c.stroke();ppath(b,pts);b.fillStyle='#585858';b.fill()}return}
 const cx=500,cy=320,d={3:[110,75],4:[190,120],5:[300,185]}[L];
 cavity(c,b,cx,cy,d[0],d[1],R,L>=4);
 if(L===4)[-45,0,45].forEach(dy=>bar(c,b,meta,cx-d[0]*.68,cx+d[0]*.68,cy+dy,7,'rust',R));
 if(L===5){[-70,-5,60].forEach((dy,i)=>bar(c,b,meta,cx-d[0]*.66,cx+d[0]*.66,cy+dy,8,i===1?'broken':'thin',R));[-150,-60,40,130].forEach(x=>{strk(c,[[cx+x,cy-100],[cx+x+10,cy-30],[cx+x-6,cy+40],[cx+x+4,cy+110]],5,'#5d2e14')});cavity(c,b,170,150,52,36,R,false);cavity(c,b,840,490,62,40,R,false);for(let i=0;i<6;i++)rust(c,300+R()*400,450,150,9,.55,R)}
}
function pRebar(c,b,L,R,meta){
 if(L===1)return;
 if(L===2){for(let i=0;i<8;i++)rust(c,280+R()*440,110+R()*210,90+R()*150,3+R()*8,.5,R);for(let i=0;i<14;i++){c.fillStyle='rgba(140,70,28,.55)';c.beginPath();c.arc(260+R()*500,140+R()*320,2+R()*4,0,7);c.fill()}return}
 if(L===3){cavity(c,b,520,320,78,44,R,false);bar(c,b,meta,462,582,320,5,'rust',R);rust(c,520,345,100,8,.55,R);return}
 if(L===4){const o=jpoly(500,330,270,175,R,22);c.save();c.setLineDash([14,8]);ppath(c,o);c.strokeStyle='rgba(30,29,27,.8)';c.lineWidth=3;c.stroke();c.restore();cavity(c,b,500,330,170,100,R,true);[-36,36].forEach(dy=>bar(c,b,meta,380,625,330+dy,8,'heavy',R));for(let i=0;i<7;i++)rust(c,340+R()*320,420,180,8,.6,R);return}
 cavity(c,b,500,330,275,165,R,true);[-80,0,80].forEach((dy,i)=>bar(c,b,meta,330,670,330+dy,9,i===1?'broken':'thin',R));[-120,0,120].forEach(x=>strk(c,[[500+x,230],[500+x+8,330],[500+x-6,430]],5,'#5d2e14'));for(let i=0;i<10;i++)rust(c,250+R()*520,430,200,10,.6,R);
}
function pSettle(c,b,L,R,meta,o){
 const step=[0,2,7,22,45][L-1],jx=512;meta.step=step;
 if(o.flat&&step){const off=Math.round(step*1.5);c.drawImage(c.canvas,jx,0,TW-jx,TH,jx,off,TW-jx,TH);c.fillStyle='#55534f';c.fillRect(jx,0,TW-jx,off)}
 c.fillStyle='rgba(20,20,18,.85)';c.fillRect(jx-2-L,0,4+2*L,TH);b.fillStyle='#000';b.fillRect(jx-2-L,0,4+2*L,TH);
 if(L>=3){for(let i=0;i<3;i++){const sg=i%2?1:-1,p=walk(R,jx+sg*8,150+i*140,jx+sg*(150+R()*130),170+i*140+(R()-.3)*90,9,14);strk(c,p,L>=5?5:2.2,'#2b2a28');strk(b,p,3,'#101010')}}
 if(L>=4){c.save();c.translate(780,520);c.scale(1,.32);const g=c.createRadialGradient(0,0,0,0,0,170);g.addColorStop(0,'rgba(95,130,165,.7)');g.addColorStop(1,'rgba(95,130,165,0)');c.fillStyle=g;c.fillRect(-170,-170,340,340);c.restore();for(let i=0;i<7;i++)eff(c,jx-40+R()*80,260+R()*30,40+R()*80,3+R()*4,.6,R)}
 if(L>=5){const p=walk(R,80,40,940,610,14,30);strk(c,p,7,'#2b2a28');strk(b,p,8,'#0e0e0e');for(let i=0;i<5;i++)rust(c,300+R()*400,300,230,9,.55,R)}
}
function paint(type,level,seed,opt={}){
 const cv=mkCanvas(TW,TH),bm=mkCanvas(TW,TH),c=cv.getContext('2d'),b=bm.getContext('2d');
 c.__b=b;const R=rng(seed*977+level*131+type.length*7+3),meta={rebars:[]};
 baseTex(c,b,R);
 ({crack:pCrack,leak:pLeak,spall:pSpall,rebar:pRebar,settle:pSettle})[type](c,b,level,R,meta,opt);
 return{cv,bm,meta};
}
const thumbCache={};
function thumbURL(type,level,seed,w=480,flat=true){
 const k=[type,level,seed,w,flat].join('|');if(thumbCache[k])return thumbCache[k];
 const p=paint(type,level,seed,{flat}),t=mkCanvas(w,Math.round(w*TH/TW));t.getContext('2d').drawImage(p.cv,0,0,t.width,t.height);
 return thumbCache[k]=t.toDataURL('image/jpeg',.82);
}

export { TW, TH, mkCanvas, rng, paint, thumbURL };
