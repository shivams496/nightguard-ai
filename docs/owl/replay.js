// The labels below follow the recorded events. Playback compresses the shift.
const $ = id => document.getElementById(id);
const less = matchMedia('(prefers-reduced-motion: reduce)');
const times = '023311 024847 030351 031855 033358 034901 040404 041910 043414 044916 050418 051920 053422 054924 060425 061927 063429 064931 070433 071934 073436 074938 080440 081942 083444 084946 090448 091949 093451 094953 100455 101957'.split(' ').map(t => t.match(/../g).join(':'));
const chapters = [
 ['Overnight code maintenance','You sleep.', 'I keep watch.', 'While you slept, NightGuard monitored a repository for eight hours and tested a fix for a discount bug.'],
 ['Scout  /  Issue #3','10% off.', 'A bug in the bill.', 'A price of 200 should drop to 180. The demo code returned 190. Two of seven tests failed.'],
 ['Omega  /  Tirion','One line.', 'Seven passes.', 'Omega handed the task to Tirion. The patch calculates the discount from the price. All seven sandbox tests passed.'],
 ['Monitoring  /  No repeat repairs','Still watching.', 'No duplicates.', 'NightGuard kept checking the repository. The first cycle had used the single repair allowance.'],
 ['Morning report  /  10:33 IST','Shift over.', 'Check pending.', 'All 32 cycles finished without interruption. The patch still needed a SonarQube check on its exact revision.'],
 ['Follow-up  /  18:50 IST','A tested fix.', 'Your decision.', 'A separate run reproduced the fix. SonarQube passed revision c753615. Pull request #4 awaits human review.']
];
const ticks = times.map((_,i) => {
 const bar = document.createElement('b');
 $('ticks').append(bar);
 return bar;
});
const images = new Map();
const names = ['idle','half','blink',...Array.from({length:6},(_,i)=>'turn'+(i+1)),...Array.from({length:12},(_,i)=>'fly'+i)];
for (const name of names) {
 const image = new Image();
 image.src = window.owlFrames?.[name] || name+'.webp';
 images.set(name,image);
}
for (let i=0;i<32;i++) {
 const star=document.createElement('b');
 star.style.cssText='left:'+Math.random()*100+'%;top:'+(28+Math.random()*60)+'%;animation-delay:-'+Math.random()*9+'s;animation-duration:'+(4+Math.random()*5)+'s';
 $('sparks').append(star);
}
let elapsed=0,playing=false,last=0,previous='',current=-1,stage=0;
const end=30, step=.55;
const atCycle=i=>i===0?0:i===32?26:8+(i-1)*step;
function render(){
 const i=elapsed<8?0:elapsed<26?Math.min(31,1+Math.floor((elapsed-8)/step)):32;
 const chapter=elapsed===0&&!playing?0:elapsed<3.7?1:elapsed<8?2:elapsed<26?3:elapsed<end?4:5;
 const key=[chapter,i,playing].join('.');
 if(key===previous)return;
 const changed=stage!==chapter || !previous;
 previous=key;current=i;stage=chapter;
 if(changed){
 const [tag,a,b,desc]=chapters[chapter];
 $('tag').textContent=tag;
 $('heading').replaceChildren(a,document.createElement('br'),Object.assign(document.createElement('i'),{textContent:b}));
 $('desc').textContent=desc;
 }
 const done=chapter===5;
 $('start').querySelector('use').setAttribute('href',playing?'#pause':done?'#rewind':'#play');
 $('start').querySelector('span').textContent=playing?'Pause replay':done?'Replay again':elapsed?'Resume replay':'Replay night shift';
 $('position').textContent=chapter===0?'8 hours':i===32?'32 / 32':times[i];
 $('status').textContent=['32 cycles  ·  1 repair  ·  7/7 tests passed','Cycle 01  ·  Discount bug selected','Cycle 01  ·  7/7 sandbox tests passed','Cycle '+String(i+1).padStart(2,'0')+'  ·  Monitoring only','Shift ended  ·  Verification pending','Follow-up  ·  No automatic merge'][chapter];
 $('range').value=i;
 $('range').setAttribute('aria-valuetext',i===32?'End of shift':('Cycle '+(i+1)+' at '+times[i]+' IST'));
 $('cursor').style.left=i*100/32+'%';
 ticks.forEach((tick,n)=>tick.classList.toggle('past',n<i));
 $('back').disabled=i===0;
 $('forward').disabled=done;
 $('forward').setAttribute('aria-label',i===32?'Show follow-up':'Next cycle');
}
function toggle(){
 if(elapsed>=end)elapsed=0;
 playing=!playing;last=performance.now();render();
}
function seek(i){
 playing=false;
 elapsed=i>32?end:atCycle(Math.max(0,i));
 if(i===0)elapsed=.001;
 render();
}
$('range').oninput=e=>seek(Number(e.target.value));
$('start').onclick=toggle;
$('back').onclick=()=>seek(current-1);
$('forward').onclick=()=>seek(current+1);
$('proof').onclick=()=>{
 if(playing)toggle();
 $('title').parentElement.showModal();
};
$('close').onclick=()=>$('title').parentElement.close();
let aim=0,look=0,until=0,wink=-1000;
addEventListener('pointermove',e=>{
 if(e.pointerType==='touch')return;
 const mid=$('shadow').getBoundingClientRect();
 aim=Math.max(-6,Math.min(6,(e.clientX-mid.left-mid.width/2)/innerWidth*13));
 until=performance.now()+2400;
});
$('frame').onclick=()=>{wink=performance.now();};
function animateBird(now){
 const reduce=less.matches;
 const air=!reduce && elapsed>.48 && elapsed<25.65;
 const t=now/1000;
 const s=(elapsed-.48)/25.17;
 const lift=air?Math.min(1,Math.sin(Math.PI*s)*6):0;
 const target=now>until?Math.sin(t*.85)*1.2:aim;
 look+=.13*(target-look);
 let face=reduce?0:Math.round(look);
 const blink=now-wink<320?now-wink:(now+2200)%5450;
 let frame=face?'turn'+Math.abs(face):'idle';
 if(!reduce && blink<210){frame=blink>45 && blink<160?'blink':'half';face=0}
 if(air){
  frame='fly'+(Math.floor(elapsed*19)%12);face=0;
 }
 const asset=images.get(frame);
 if(asset.naturalWidth && $('frame').dataset.pose!==frame){
  $('frame').src=asset.src;
  $('frame').dataset.pose=frame;
 }
 $('bird').classList.toggle('flying',air);
 $('frame').style.transform=face<0?'scaleX(-1)':'';
 const x=lift*(-4+12*Math.sin(2*Math.PI*s));
 const y=lift*(-33+6*Math.cos(4*Math.PI*s)+2*Math.sin(elapsed*10));
 const size=1-lift*(.31+.24*Math.sin(Math.PI*s));
 $('bird').style.transform='translate('+x+'%,'+y+'%) rotate('+(lift*6*Math.cos(s*Math.PI*2))+'deg) scale('+size+')';
 $('glow').style.opacity=stage===1?1:0;
 $('shadow').style.opacity=1-lift;
 $('sunrise').style.opacity=Math.min(1,Math.max(0,(elapsed-13)/11));
}
let lastFrame=-500;
function tick(now){
 if(playing){
  elapsed=Math.min(end,elapsed+Math.max(0,(now-last)/1000));
  if(elapsed>=end)playing=false;
  render();
 }
 last=now;
 if(now-lastFrame >= (less.matches?120:32)){animateBird(now);lastFrame=now}
 requestAnimationFrame(tick);
}
// Local wind and soft, spaced tones. No audio is loaded or played before opt-in.
let context;
function forest(){
 const ctx=new AudioContext();
 const mix=ctx.createGain();
 mix.gain.value=.12;mix.connect(ctx.destination);
 const buf=ctx.createBuffer(1,ctx.sampleRate*5,ctx.sampleRate);
 const samples=buf.getChannelData(0);
 for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
 const wind=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
 wind.buffer=buf;wind.loop=true;filter.frequency.value=530;
 wind.connect(filter).connect(mix);wind.start();
 let note=0;
 function chime(){
  if(document.hidden||ctx.state==='suspended')return;
  const osc=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime;
  osc.frequency.value=[293.66,440,587.33,369.99,329.63,493.88][note++%6];
  gain.gain.setValueAtTime(.0001,now);
  gain.gain.exponentialRampToValueAtTime(.22,now+.12);
  gain.gain.exponentialRampToValueAtTime(.0001,now+5);
  osc.connect(gain).connect(mix);osc.start();osc.stop(now+5.2);
 }
 chime();setInterval(chime,3200);
 return ctx;
}
$('audio').onclick=async()=>{
 try{
  context??=forest();
  const on=$('audio').getAttribute('aria-pressed')!=='true';
  if(on)await context.resume();else await context.suspend();
  $('audio').setAttribute('aria-pressed',String(on));
  $('audio').querySelector('span').textContent=on?'Sound on':'Sound off';
 }catch{$('audio').hidden=true}
};
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  if(playing)toggle();
  if(context?.state==='running')$('audio').click();
 }
});
render();requestAnimationFrame(tick);
