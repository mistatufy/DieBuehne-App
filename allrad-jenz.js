// Coordinates use pixels and seconds. Positive angles point the front wheel down.
const sectors={
 hof:['Hinterhof',[320,320,290,210,335,327,260,197,330,320,320]],
 tor:['Altes Stadttor',[320,320,292,238,353,366,281,210,297,320,320]],
 bahn:['Altes Bahndepot',[320,320,300,203,345,369,285,182,353,320,320]],
 wald:['Fichtenwald',[320,320,266,205,276,361,310,238,307,320,320]],
 viadukt:['Viadukt',[320,320,318,242,159,273,330,208,345,320,320]],
 kies:['Kiesgrube',[320,320,352,278,190,362,288,195,325,320,320]],
 stern:['Sternwarte',[320,320,272,153,305,266,215,154,296,320,320]],
 kamm:['Bergkamm',[320,320,318,250,146,295,317,168,350,320,320]],
 ziel:['Wirtshausplatz',[320,320,301,218,341,345,275,208,300,320,320]]
};
function route(name,speed,spacing,stages){
 const length=spacing*10;
 const ground=[],tokens=[],checkpoints=[];
 for(const [stage,key] of stages.entries()){
   const [label,heights]=sectors[key];
   const start=stage*length;
   checkpoints.push({start,label});
   for(const [i,height] of heights.entries()){
     if(stage===0||i>0)ground.push([start+i*spacing,height]);
     if(i>2&&i<heights.length-2&&height>heights[i-1]+40)tokens.push(start+(i-.35)*spacing);
   }
   tokens.push(start+9.4*spacing);
 }
 return {name,speed,ground,tokens,checkpoints};
}
export const tracks=[
 route('Der Hinterhof',225,190,['hof','tor','wald','kies','viadukt','ziel']),
 route('Gleis minus eins',255,195,['bahn','viadukt','kies','tor','stern','wald','ziel']),
 route('Der Gipfel am Stammtisch',280,201,['wald','kamm','stern','bahn','viadukt','kies','kamm','ziel'])
];
const radius=23;
const gravity=970;
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
export function terrain(track,x){
 const points=track.ground;
 const index=points.findIndex(([point],i)=>i>0 && x<point);
 if(index<0)return {height:points.at(-1)[1],slope:0};
 const [[x0,y0],[x1,y1]]=points.slice(index-1,index+1);
 const slope=(y1-y0)/(x1-x0);
 return {height:y0+(x-x0)*slope,slope};
}
export function newRun(track){
 return {track,x:84,y:terrain(track,84).height-radius,vy:0,angle:0,spin:0,air:false,
   time:0,marks:new Set(),result:null,stage:0,retries:0};
}
export function resumeRun(run){
 const x=run.track.checkpoints[run.stage].start+84;
 Object.assign(run,{x,y:terrain(run.track,x).height-radius,vy:0,angle:0,spin:0,air:false,
   result:null,time:run.time+3,retries:run.retries+1});
}
export function step(run,lean,dt){
 if(run.result)return;
 run.time+=dt;
 const old=terrain(run.track,run.x);
 run.x+=run.track.speed*dt;
 const ground=terrain(run.track,run.x);
 if(!run.air && ground.slope-old.slope>.46){
   run.air=true;
   run.vy=old.slope*run.track.speed-82;
 }
 if(run.air){
   run.vy+=gravity*dt;
   run.y+=run.vy*dt;
   run.spin=(run.spin+lean*9*dt)*Math.exp(-3.2*dt);
   run.angle=wrap(run.angle+run.spin*dt);
   if(run.y>=ground.height-radius && run.vy>ground.slope*run.track.speed){
     if(Math.abs(wrap(run.angle-Math.atan(ground.slope)))>.74){
       run.result='crash';
     }else{
       run.air=false;
       run.y=ground.height-radius;
       run.angle=Math.atan(ground.slope);
       run.spin=0;
     }
   }
 }else{
   const wanted=Math.atan(ground.slope)+lean*.23;
   run.angle+=(wanted-run.angle)*Math.min(1,dt*12);
   run.y=ground.height-radius;
 }
 for(const x of run.track.tokens){
   if(Math.abs(run.x-x)<23 && Math.abs(run.y-(terrain(run.track,x).height-64))<65)run.marks.add(x);
 }
 if(!run.result && !run.air && run.track.checkpoints[run.stage+1]?.start<=run.x)run.stage++;
 if(!run.result && run.x>=run.track.ground.at(-1)[0]-60)run.result='finish';
}

function drawJens(ctx,run,portrait){
 ctx.save();
 ctx.translate(run.x,run.y);
 ctx.rotate(run.angle);
 if(portrait.naturalWidth){
   const width=146;
   const height=width*portrait.naturalHeight/portrait.naturalWidth;
   ctx.drawImage(portrait,-width*.553,radius-height,width,height);
   ctx.restore();
   return;
 }
 ctx.lineCap='round';
 ctx.lineJoin='round';
 const line=(color,width,...points)=>{
   ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
   points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
 };
 const disk=(color,x,y,r)=>{
   ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
 };
 for(const x of [-23,29]){
   disk('#19161a',x,13,10);
   disk('#b68854',x,13,5);
   line('#e9c38b',1,[x-4,9],[x+4,17]);
 }
 line('#222126',5,[-23,13],[-12,-11],[13,-11],[29,13]);
 line('#45444a',5,[29,9],[17,-26],[4,-25]);
 line('#3c2722',8,[-22,-8],[-1,-8]);
 line('#251c1c',9,[-20,-21],[-15,-6],[2,4]);
 line('#0e1014',7,[2,4],[12,4]);
 ctx.fillStyle='#211e24';
 ctx.beginPath();ctx.moveTo(-26,-42);ctx.lineTo(-7,-41);ctx.lineTo(-1,-18);
 ctx.lineTo(-29,-10);ctx.lineTo(-40,-17);ctx.closePath();ctx.fill();
 line('#343036',8,[-13,-37],[-2,-25],[9,-25]);
 disk('#edb88c',10,-25,4);
 disk('#d7a47f',-13,-51,10);
 line('#18161b',6,[-22,-54],[-17,-61],[-7,-59]);
 disk('#fff4de',-7,-53,3);
 disk('#2b251e',-5,-53,1.3);
 line('#84421e',5,[19,-10],[19,-22]);
 line('#ffe6af',3,[19,-15],[19,-13]);
 line('#dcac6e',2,[-19,-39],[-17,-19]);
 ctx.restore();
}

function mount(){
 const get=id=>document.getElementById(id);
 const canvas=get('course'),ctx=canvas.getContext('2d');
 const picker=get('track'), overlay=get('overlay'), status=get('status'), start=get('restart');
 const back=get('back'),forward=get('forward'), fullRestart=get('full-restart');
 const stageLabel=get('stage'), distance=get('distance'),timeLabel=get('time'), tokenLabel=get('tokens');
 const portrait=new Image();
 portrait.src='./allrad-jens.png';
 const scenery=new Image();
 scenery.src='./allrad-wald.png';
 const keys=new Set(), pointers=new Map();
 const format=new Intl.NumberFormat('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
 const bestKey=()=> 'allrad-jenz-tour-best-'+picker.value;
 let run,active=false,lastFrame=0,lag=0,previousScore='';
 for(const [index,track] of tracks.entries())picker.add(new Option(track.name,index));
 const best=()=>{
   try{return Number(localStorage.getItem(bestKey()))||null;}catch{return null;}
 };
 function reset(play){
   run=newRun(tracks[Number(picker.value)]);
   active=play;
   lag=0;
   previousScore='';
   overlay.hidden=play;
   fullRestart.hidden=true;
   if(!play){status.textContent='Bereit zum Abheben?';start.textContent='Losfahren';}
   const time=best();
   get('record').textContent=time?'Bestzeit '+format.format(time)+' s':'';
 }
 function finish(){
   active=false;
   overlay.hidden=false;
   start.textContent='Noch einmal';
   if(run.result==='crash'){
     status.textContent='Der Mantel hat gebremst.';
     start.textContent=run.stage?'Ab Kontrollpunkt (+3 s)':'Noch einmal';
     fullRestart.hidden=!run.stage;
   }else{
     const old=best();
     const record=old===null||run.time<old;
     if(record){
       try{localStorage.setItem(bestKey(),String(run.time));}catch{/* optional storage */}
       get('record').textContent='Bestzeit '+format.format(run.time)+' s';
     }
     status.textContent=(record?'Neue Bestzeit! ':'Im Ziel! ')+format.format(run.time)+' s.';
   }
   start.focus();
 }
 function paint(){
   const width=canvas.clientWidth,height=canvas.clientHeight;
   const dpr=Math.min(window.devicePixelRatio||1,2);
   if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){
     canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
   }
   ctx.setTransform(dpr,0,0,dpr,0,0);
   const scale=Math.min(height/410,width/560);
   const lookAhead=width/scale*.24;
   const left=Math.max(0,run.x-lookAhead);
   if(scenery.naturalWidth){
     const zoom=Math.max(width/scenery.naturalWidth,height/scenery.naturalHeight)*1.12;
     const sceneWidth=scenery.naturalWidth*zoom,sceneHeight=scenery.naturalHeight*zoom;
     const ratio=run.x/run.track.ground.at(-1)[0];
     ctx.drawImage(scenery,(width-sceneWidth)*ratio,(height-sceneHeight)*.55,sceneWidth,sceneHeight);
   }else{
   const sky=ctx.createLinearGradient(0,0,0,height);
   sky.addColorStop(0,'#2d2736');sky.addColorStop(1,'#ae6944');
   ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
   }
   ctx.translate(0,height-410*scale);ctx.scale(scale,scale);
   const visible=width/scale;
   if(!scenery.naturalWidth){
   ctx.fillStyle='#e7ae6e';ctx.beginPath();ctx.arc(visible*.81,85,32,0,Math.PI*2);ctx.fill();
   for(const [depth,color,amplitude] of [[.16,'#61404b',42],[.32,'#41313d',62]]){
     ctx.beginPath();ctx.moveTo(0,410);
     for(let x=0;x<=visible+24;x+=24){
       const location=x+left*depth;
       ctx.lineTo(x,215+Math.sin(location/95)*amplitude+Math.sin(location/39)*13);
     }
     ctx.lineTo(visible,410);ctx.fillStyle=color;ctx.fill();
   }
   }
   ctx.fillStyle='#2e292f';
   const drift=left*.53;
   for(let index=Math.floor(drift/33);index*33-drift<visible+30;index++){
     const location=index*33;
     const x=location-drift;
     const base=274+Math.sin(location/95)*37;
     const size=19+Math.sin(index*17)*11;
     ctx.beginPath();ctx.moveTo(x,base-size);
     ctx.lineTo(x-size*.32,base+8);ctx.lineTo(x+size*.32,base+8);
     ctx.fill();
   }
   ctx.translate(-left,0);
   const right=left+visible;
   const stones=run.track.ground.filter(([x])=>x>left && x<right);
   const edge=[[left,terrain(run.track,left).height],...stones,[right,terrain(run.track,right).height]];
   ctx.beginPath();
   edge.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
   const soil=ctx.createLinearGradient(0,165,0,410);
   soil.addColorStop(0,'#61402f');soil.addColorStop(1,'#211819');
   ctx.lineTo(right,410);ctx.lineTo(left,410);ctx.closePath();ctx.fillStyle=soil;ctx.fill();
   ctx.save();ctx.clip();
   for(let x=Math.floor(left/18)*18;x<right;x+=18){
     const seed=Math.sin(x*1.73);
     const y=terrain(run.track,x).height+10+Math.abs(seed)*94;
     ctx.fillStyle=seed>0?'#ab806734':'#17121270';
     ctx.fillRect(x,y,5+Math.abs(seed)*12,2+Math.abs(seed)*3);
   }
   ctx.restore();
   ctx.beginPath();
   edge.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
   ctx.lineWidth=5;ctx.strokeStyle='#e7ac72';ctx.stroke();
   for(const x of run.track.tokens){
     if(run.marks.has(x))continue;
     const y=terrain(run.track,x).height-64;
     ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fillStyle='#ffd38c';ctx.fill();
     ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.strokeStyle='#9e6637';ctx.lineWidth=2;ctx.stroke();
   }
   for(const [index,point] of run.track.checkpoints.entries()){
     if(index===0||point.start<left-10||point.start>right)continue;
     const x=point.start,y=terrain(run.track,x).height;
     ctx.fillStyle='#62584b';ctx.fillRect(x,y-66,4,66);
     ctx.fillStyle=index<=run.stage?'#f8d48a':'#5f7777';
     ctx.beginPath();ctx.moveTo(x+4,y-66);ctx.lineTo(x+27,y-57);ctx.lineTo(x+4,y-49);ctx.fill();
   }
   const end=run.track.ground.at(-1)[0]-60,y=terrain(run.track,end).height;
   ctx.fillStyle='#f6e8d0';ctx.fillRect(end,y-96,4,96);
   for(let row=0;row<3;row++)for(let col=0;col<4;col++){
     ctx.fillStyle=(row+col)%2?'#24202a':'#f6e8d0';
     ctx.fillRect(end+4+col*8,y-96+row*8,8,8);
   }
   drawJens(ctx,run,portrait);
 }
 function render(now){
   const pressed=dir=>keys.has(dir)||[...pointers.values()].includes(dir);
   back.setAttribute('aria-pressed',String(pressed(-1)));
   forward.setAttribute('aria-pressed',String(pressed(1)));
   if(active && lastFrame){
     lag+=Math.min(.06,(now-lastFrame)/1000);
     while(lag>=1/120 && !run.result){
       step(run,Number(pressed(1))-Number(pressed(-1)),1/120);
       lag-=1/120;
     }
     if(run.result)finish();
   }
   const score=format.format(run.time)+' s';
   if(previousScore!==score){
     timeLabel.textContent=score;
     tokenLabel.textContent=run.marks.size+'/'+run.track.tokens.length+' Pfandmarken';
     stageLabel.textContent=(run.stage+1)+'/'+run.track.checkpoints.length+' · '+run.track.checkpoints[run.stage].label;
     distance.value=Math.min(100,run.x/(run.track.ground.at(-1)[0]-60)*100);
     previousScore=score;
   }
   paint();lastFrame=now;requestAnimationFrame(render);
 }
 for(const [button,direction] of [[back,-1],[forward,1]]){
   button.addEventListener('pointerdown',event=>{
     button.setPointerCapture(event.pointerId);
     pointers.set(event.pointerId,direction);
   });
   for(const name of ['pointerup','pointercancel','lostpointercapture']){
     button.addEventListener(name,event=>pointers.delete(event.pointerId));
   }
 }
 window.addEventListener('keydown',event=>{
   if(event.target===picker)return;
   if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
     event.preventDefault();keys.add(event.key==='ArrowLeft'?-1:1);
   }else if(event.key.toLowerCase()==='r'&&!event.repeat){reset(true);}
 });
 window.addEventListener('keyup',event=>{
   if(event.key==='ArrowLeft'||event.key==='ArrowRight')keys.delete(event.key==='ArrowLeft'?-1:1);
 });
 window.addEventListener('blur',()=>{keys.clear();pointers.clear();});
 start.addEventListener('click',()=>{
   if(run.result==='crash'&&run.stage){
     resumeRun(run);lag=0;active=true;overlay.hidden=true;
   }else reset(true);
 });
 fullRestart.addEventListener('click',()=>reset(true));
 picker.addEventListener('change',()=>reset(false));
 reset(false);
 requestAnimationFrame(render);
}
if(typeof document!=='undefined')mount();
