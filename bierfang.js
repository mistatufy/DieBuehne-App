const get=id=>document.getElementById(id);
const canvas=get('court');
const ctx=canvas.getContext('2d');
const buttons=[...document.querySelectorAll('.lanes button')];
const start=get('start');
const fighterButtons=[...document.querySelectorAll('[data-fighter]')];
const fighters=new Map([
 ['rocker',{color:'#ffbf65',icon:'🎸'}],
 ['dart',{color:'#7ad7b1',icon:'🎯'}],
 ['karaoke',{color:'#f49ac4',icon:'🎤'}]
]);
let fighter=fighters.get('rocker');
const recordKey='buehne-bierfang-best';
const catchLine=374;
let record=0;
try{record=Math.max(0,Number(localStorage.getItem(recordKey))||0);}catch{}
let lane=1, score=0, lives=3, mugs=[], running=false, previous=0, untilNext=0;
get('record').textContent=record;

function draw(){
 ctx.fillStyle='#231a14';
 ctx.fillRect(0,0,360,420);
 for(let i=0;i<3;i++){
   ctx.fillStyle=i===lane?'#4b3220':'#30231b';
   ctx.fillRect(i*120+2,12,116,394);
 }
 ctx.fillStyle=fighter.color;
 ctx.fillRect(lane*120+12,catchLine+10,96,10);
 ctx.font='22px system-ui';
 ctx.textAlign='center';
 ctx.fillText(fighter.icon,lane*120+60,415);
 for(const mug of mugs){
   const x=mug.lane*120+44;
   const y=mug.y;
   ctx.strokeStyle='#ffdb9c';
   ctx.lineWidth=4;
   ctx.strokeRect(x+27,y+9,13,16);
   ctx.fillStyle='#df842c';
   ctx.fillRect(x,y+5,31,29);
   ctx.fillStyle='#fff0d3';
   ctx.fillRect(x-2,y,35,10);
 }
}

function choose(next){
 lane=Math.max(0,Math.min(2,next));
 buttons.forEach((button,index)=>button.setAttribute('aria-pressed',String(index===lane)));
 draw();
}
function finish(){
 running=false;
 start.disabled=false;
 fighterButtons.forEach(button=>{button.disabled=false;});
 start.textContent='Noch eine Runde';
 get('status').textContent='Runde beendet. Punkte: '+score+'.';
}
function tick(time){
 if(!running)return;
 const elapsed=previous?Math.min(time-previous,35):0;
 previous=time;
 untilNext-=elapsed;
 if(untilNext<=0){
   mugs.push({lane:Math.floor(Math.random()*3),y:18});
   untilNext=Math.max(490,1200-score*22);
 }
 const speed=Math.min(.48,.16+score*.012);
 mugs=mugs.filter(mug=>{
   if(lives<=0)return false;
   mug.y+=speed*elapsed;
   if(mug.y+34<catchLine)return true;
   if(mug.lane===lane){
     score++;
     get('score').textContent=score;
     if(score>record){
       record=score;
       get('record').textContent=record;
       try{localStorage.setItem(recordKey,String(record));}catch{}
     }
   }else{
     lives--;
     get('lives').textContent=lives;
   }
   return false;
 });
 draw();
 if(lives<=0)finish();
 else requestAnimationFrame(tick);
}

start.onclick=()=>{
 if(running)return;
 score=0;
 lives=3;
 mugs=[];
 previous=0;
 untilNext=450;
 get('score').textContent=score;
 get('lives').textContent=lives;
 get('status').textContent='';
 start.disabled=true;
 fighterButtons.forEach(button=>{button.disabled=true;});
 running=true;
 choose(1);
 requestAnimationFrame(tick);
};
fighterButtons.forEach(button=>{
 button.onclick=()=>{
   if(running)return;
   fighter=fighters.get(button.dataset.fighter);
   for(const option of fighterButtons)option.setAttribute('aria-pressed',String(option===button));
   draw();
 };
});
buttons.forEach((button,index)=>{button.onclick=()=>choose(index);});
canvas.addEventListener('pointerdown',event=>{
 const rect=canvas.getBoundingClientRect();
 choose(Math.floor((event.clientX-rect.left)*3/rect.width));
});
window.addEventListener('keydown',event=>{
 if(!running || event.altKey || event.ctrlKey || event.metaKey)return;
 if(event.key==='ArrowLeft' || event.key==='ArrowRight'){
   event.preventDefault();
   choose(lane+(event.key==='ArrowRight'?1:-1));
 }
});
draw();
