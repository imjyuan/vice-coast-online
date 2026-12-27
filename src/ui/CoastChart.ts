import { Config } from '../core/Config';
import { COURTS } from '../systems/interiors/SandVolley';
import { BEACON, LIGHT_MARKS } from '../world/city/BeaconSite';
import { moorings, SLIP } from '../world/city/Moorings';
import { coastX } from '../world/city/Shore';
import { FOUNTAIN } from '../world/city/TideGardens';
import { RESCUE_STATIONS } from '../world/Places';
import { toScreen, type MapView } from './MapDraw';

type Context = CanvasRenderingContext2D;
const coast = Config.world.island;

/** Painted once into the shared north-up chart. The close contour follows
 * the real wet edge of the beach; the outlying bands mark distance to land. */
export function paintWater(ctx: Context): void {
  const {x0,x1,z0,z1}=coast, cx=(x0+x1)*.5, cz=(z0+z1)*.5;
  const stops: [number,string][] = [[288,'#173951'],[238,'#193f58'],[173,'#1a4860'],
    [111,'#1c5268'],[71,'#205f74'],[37,'#236f80'],[17,'#328e93'],[7,'#66b4ac']];
  for (const [r,color] of stops) {
    ctx.beginPath();
    for (let i=0;i<=320;i++) {
      const a=i*Math.PI/160, u=Math.cos(a), v=Math.sin(a);
      const amplitude=1+.062*Math.cos(a*11+.48)+.027*Math.sin(a*19+1.4)+.017*Math.sin(a*37);
      // Offset the four coast segments with rounded joins.
      const t=Math.tan(a);
      const x=Math.abs(u)<1e-8 ? 0 : Math.sign(u)*Math.min(cx-x0,(cz-z0)/Math.abs(t));
      const z=Math.abs(v)<1e-8 ? 0 : Math.sign(v)*Math.min(cz-z0,(cx-x0)*Math.abs(t));
      ctx.lineTo(cx+x+r*u*amplitude,cz+z+r*v*amplitude);
    }
    ctx.closePath();
    ctx.fillStyle=color;
    ctx.fill();
    ctx.lineWidth=.7;
    ctx.strokeStyle='#c2f8ed15';
    ctx.stroke();
  }
  ctx.lineWidth=.76;
  ctx.strokeStyle='#c6f5fc21';
  ctx.beginPath();
  for (let x=100;x<=1260;x+=100) {
    for (let z=-700;z<=700;z+=100) {
      ctx.moveTo(x-3,z);ctx.lineTo(x+3,z);
      ctx.moveTo(x,z-3);ctx.lineTo(x,z+3);
    }
  }
  ctx.stroke();
  for (const [x,z,rotation,scale,accent] of moorings) {
    ctx.save();
    ctx.translate(x,z);
    ctx.rotate(-rotation);
    ctx.scale(scale,scale);
    ctx.beginPath();
    ctx.moveTo(0,7.2);
    ctx.bezierCurveTo(-2.5,3.6,-2.7,-2.2,-1.5,-6.6);
    ctx.lineTo(1.5,-6.6);
    ctx.bezierCurveTo(2.7,-2.2,2.5,3.6,0,7.2);
    ctx.fillStyle='#fff9dd';
    ctx.fill();
    ctx.fillStyle='#'+accent.toString(16).padStart(6,'0');
    ctx.fillRect(-1,-3.5,2,5.6);
    ctx.restore();
  }
  for (const m of LIGHT_MARKS) {
    ctx.beginPath();
    ctx.arc(m.x,m.z,2.36,0,Math.PI*2);
    ctx.fillStyle='#f48c55';ctx.fill();
    ctx.strokeStyle='#fff4ce';ctx.lineWidth=1;ctx.stroke();
  }
}

/** Harbour, sports and park outlines, in street metres. */
export function paintBeach(ctx: Context): void {
  ctx.beginPath();
  ctx.moveTo(878,coast.z0);
  for (let z=coast.z0;z<=coast.z1;z+=2) ctx.lineTo(coastX(z),z);
  ctx.lineTo(878,coast.z1);
  ctx.closePath();
  ctx.strokeStyle='#e9e4ba';
  ctx.lineWidth=2.46;
  ctx.stroke();
  ctx.fillStyle='#ebcf94';
  ctx.fill();
  ctx.fillStyle='#f4dfae';
  ctx.fillRect(878,coast.z0,50,coast.z1-coast.z0);
  for (const z of RESCUE_STATIONS) {
    ctx.fillStyle='#ba6952';
    ctx.fillRect(912.3,z-2.15,5.4,4.3);
  }
  for (const {x,z} of COURTS) {
    ctx.fillStyle='#d4a465';
    ctx.fillRect(x-4,z-8,8,16);
    ctx.strokeStyle='#fff4d5';
    ctx.lineWidth=1;
    ctx.strokeRect(x-4,z-8,8,16);
    ctx.fillStyle='#94696a';
    ctx.fillRect(x-5,z-.75,10,1.5);
  }
  for (const [r,c] of [[15,'#8aae8a'],[10,'#f9e6bd'],[7,'#8ab38a'],[5.4,'#f9e6bd'],[4.3,'#3b99a0']] as const) {
    ctx.fillStyle=c;
    ctx.beginPath();
    ctx.arc(FOUNTAIN.x,FOUNTAIN.z,r,0,Math.PI*2);
    ctx.fill();
  }
}

const labels = [
  [BEACON.x+35,BEACON.z,'北 岬 灯 塔'],[1027,3,'日 落 栈 桥'],[SLIP.end+36,SLIP.z,'南 岸 码 头'],
] as const;

export function chartFurniture(ctx:Context, view:MapView, dpr:number): void {
  const w=ctx.canvas.width/dpr, h=ctx.canvas.height/dpr, scale=view.zoom/dpr;
  ctx.save();
  ctx.scale(dpr,dpr);
  ctx.textBaseline='middle';
  ctx.textAlign='left';
  if (scale>=.5 && w>=440) {
    ctx.font='600 12px "Microsoft YaHei", sans-serif';
    ctx.fillStyle='#d9f6ec';
    ctx.strokeStyle='#112f46b0';
    ctx.lineWidth=3;
    for (const [x,z,title] of labels) {
      const point=toScreen(view,x,z);
      const a=point.x/dpr, b=point.y/dpr;
      if (a<12 || b<18 || a>w-115 || b>h-48) continue;
      ctx.strokeText(title,a,b);ctx.fillText(title,a,b);
    }
  }
  const meters=scale>2 ? 25 : scale>=1 ? 50 : scale>.5 ? 100 : 200;
  const length=meters*scale;
  ctx.translate(w-17-length,h-22);
  ctx.fillStyle='#0b2c38d9';
  ctx.beginPath();ctx.roundRect(-8,-23,length+16,33,6);ctx.fill();
  ctx.fillStyle='#fff2c9';
  ctx.font='bold 11px monospace';
  ctx.textAlign='center';
  ctx.fillText(meters+' m',length*.5,-12);
  ctx.fillRect(0,0,length,1.5);
  for (const i of [0,.5,1]) ctx.fillRect((length-1.5)*i,-4,1.5,5);
  ctx.restore();
}
