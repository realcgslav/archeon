// A sheet of poses: on the ground, on a window (if there is one) and during his games
const p=A._pet,S=170,F=[];A._bubble&&A._close();p.look.size=S;p.act=0;p.body.set_size(S*1.5/.9,S*1.5/.9);ptr.to(100,120);
A._say=()=>{};await sl(3200);
const snap=async n=>{p._tick=()=>{};await sl(30);await shot(`${GLib.get_user_cache_dir()}/${n}.png`);const c=[Math.round(p.x),Math.round(p.y)];F.push([n,...c,p.mode,+p.ang.toFixed(2)]);delete p._tick;p.last=GLib.get_monotonic_time()};
p.wake();p.x=1050;await sl(500);p.hello();await sl(500);await snap('waves');await sl(1800);await snap('stands');p.go(p.x-150);await sl(700);await snap('walks');await sl(150);await snap('walks2');await sl(3000);
p._start(p._sitdown());await sl(900);await snap('sits');p._stop();p.sleep();await sl(1500);await snap('sleeps');p.wake();await sl(700);
p._start(p._dance());await sl(350);await snap('dance');p._stop();await sl(600);p._start(p._yawn());await sl(900);await snap('yawns');await sl(1500);
p._start(p._hangout());await sl(2300);await snap('hangs');p._stop();p.vx=0;await sl(2500);
const o=global.get_window_actors().map(a=>a.meta_window)[0];
if(o){o.move_resize_frame(true,300,430,460,240);await sl(400);p._stop();p.x=500;p.y=250;p.vx=p.vy=p.av=0;p.oops=null;p.tumble=false;p.on=null;p.mode='air';await sl(1200);await snap('on_window');
p._start(p._sitdown());await sl(1000);await snap('window_sits');p._stop();p.sleep();await sl(1500);await snap('window_sleeps');p.wake();await sl(600);
p.x=690;await sl(200);p._start(p._peek());while(!p.pose.lean||Math.abs(p.pose.lean)<.18)await sl(20);await sl(500);await snap('peeks');p._stop();p.x=530;await sl(600);
o.minimize();await sl(250);await snap('gone');await sl(420);await snap('falls');await sl(750);await snap('butt');await sl(1100);await snap('angry');o.unminimize()}
return F
