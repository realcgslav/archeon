// Measures sliding: by how many px a foot moves while on the ground, and whether rolling matches the spin
const p=A._pet;A._say=()=>{};p.act=0;p.wake();await sl(1500);const R={};const u=()=>p.r*1.1111;
const T=p._tick.bind(p);let log=[];p._tick=()=>{T();const b=p.bounds().b;for(let i=0;i<2;i++){const q=((p.step+i*.5)%1+1)%1;log.push([i,q<.56&&q>.04&&!!p.walk,p.x+p.feet[i].x*u(),p.x])}};
p.x=900;p.go(500);await sl(5000);let worst=0,run={};for(const [i,on,x] of log){if(!on){run[i]=null;continue}run[i]??=x;worst=Math.max(worst,Math.abs(x-run[i]))}R.footPx=+worst.toFixed(2);R.walked=Math.round(900-p.x);
log=[];p._tick=()=>{T();log.push([p.mode,p.x,p.ang,p.y,p.av])};p.x=300;p.y=300;p.mode='air';p.tumble=true;p.vx=800;p.vy=-300;p.av=4;await sl(7000);
let slip=0,rolled=0;for(let i=1;i<log.length;i++){const a=log[i-1],b=log[i];if(a[0]==='roll'&&b[0]==='roll'){let da=b[2]-a[2];slip=Math.max(slip,Math.abs(b[1]-a[1]-da*p.r*.9));rolled+=Math.abs(b[1]-a[1])}}
R.rollSlipPx=+slip.toFixed(3);R.rolled=Math.round(rolled);R.end=[p.mode,+p.ang.toFixed(3)];R.bounces=log.filter((v,i)=>i>1&&log[i-1][3]>v[3]&&log[i-2][3]<=log[i-1][3]).length;
R.rollFrames=log.filter(v=>v[0]==='roll').length;delete p._tick;return R
