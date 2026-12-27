import type { Spot } from './AddressInterior';
import { clubTable } from './ClubTable';
import { cinema, lagoon, type Feature } from './Exhibits';
import { storeys, type Floor } from './Floors';
import type { Place } from '../Places';
import type { RoomArt } from './RoomArt';
import type { Plan } from './RoomShell';
import { PRINT_NAMES } from './RoomArt';

const half = Math.PI/2;

export function liftBay(a: RoomArt,p: Place,plan: Plan,spots:Spot[],floor?: Floor) {
  const count = storeys(p);
  if (count <= 1) return;
  const x = -plan.side*2.335, z = plan.z;
  a.prop('BrassLift',x,z-.159,Math.PI,0,.939,false);
  a.label(x,2.999,z-.236,1.738,(floor?.number ?? 1) + 'F    /    电梯',Math.PI);
  a.glow.addBox(x,2.384,z-.443,1.223,.027,.034,0xffb449);
  spots.push({action:'floors',label:'乘电梯  ·  共 ' + count + ' 层',x,z:z-1.36,ax:x,ay:1.856,az:z-.501,index:0});
}

export function upperPlan(f: Floor): Plan {
  return {x:6.92+((f.seed>>>4)&3)*.359,z:6.33+((f.seed>>>6)&3)*.431,side:f.seed&2?1:-1,wing:0,compact:false};
}

/** Centres, approach points and furniture are defined together in the same
 * local coordinate system. Both orientations leave a path back to the lift. */
export function upstairs(a: RoomArt,p: Place,plan: Plan,floor: Floor) {
  let feature: Feature | undefined;
  const spots: Spot[]=[];
  const {x,z,side:s}=plan;
  const {type,seed}=floor;
  const pin = (action: Spot['action'], label: string, x: number,z: number,ax: number,ay: number,az: number,index=0) =>
    spots.push({action,label,x,z,ax,ay,az,index});
  const near = -s*(x-1.379), wall=s*(x-.718);
  const set = seed%3, sign = Math.PI;
  const guest = (['luz','axel','reef','sol','nika','theo','ines','ben'] as const)[seed>>>16&7];

  a.carpet(0,-.82,5.82,5.97,type==='dance' || type==='reef' || type==='gallery');
  const sw=s*2.072;
  a.wall(sw,1.442,z-.166,.322,.488,.111,a.palette[2]);
  a.glow.addBox(sw,1.443,z-.228,.161,.268,.058,0xffb98a);
  pin('light','切换灯光',sw,z-1.18,sw,1.773,z-.319);
  a.label(s*(x-2.522),2.853,z-.218,3.687,p.name,sign, floor.number+'F   /   '+floor.name);
  a.prop('PalmPot',s*(x-.846),z-.967);
  a.prop('LowPalm',-s*(x-.917),z-.871);
  for (const j of [-1,1]) {
    a.prop('BellSconce',j*(x-.819),-z+.17,0,2.438);
    a.wall(j*(x-.823),1.979,-z+.093,.612,3.952,.114,a.palette[1]);
    a.prop('PatioPalm',j*(x-1.015),-z+1.11,0,0,.799);
  }
  const badge=(seed>>>13)%4;
  const back=-z+1.121;
  const sideArt = () => {
    a.print(wall+s*.534,2.275,-.681,3.224,badge,-s*half);
    pin('print','收集《'+PRINT_NAMES[badge]+'》',wall-s*1.153,-.681,wall+s*.376,1.49,-.681,badge);
  };
  const tea = (px:number,pz:number) => {
    a.prop('CafeTable',px,pz);
    for (const t of [-1,1]) a.prop('CaneChair',px,pz+t*1.05,t>0?sign:0);
    pin('tea','喝杯热茶',px+s*1.144,pz,px,1.476,pz);
  };
  const couch = (px:number,pz:number,angle:number) => {
    const u=Math.sin(angle),v=Math.cos(angle);
    a.prop('DayRoom'+set,px,pz,angle);
    a.prop('TeaTable'+set,px+u*1.79,pz+v*1.79,angle);
    pin('seat','坐下休息',px+u*1.13+v*1.245,pz+v*1.13-u*1.245,px,1.274,pz,angle);
  };

  if (type === 'suite') {
    a.prop('HotelBed',0,-z+1.714);
    pin('rest','休息 3 小时并存档',0,-z+3.988,0,1.141,-z+2.44);
    a.print(0,2.475,-z+.172,2.457,badge);
    a.prop('BukRail',wall,-2.839,-s*half,0,.879);
    pin('wardrobe','打开衣柜',wall-s*1.397,-2.839,wall,1.94,-2.839);
    couch(s*(x-1.126),1.179,-s*half);
    tea(near,.032);
    for (const j of [-1,1]) {
      a.prop('Console',j*2.415,-z+.557);
      a.prop('ShadeLamp',j*2.415,-z+.56,0,1.009);
    }
    a.prop('BellCart',-s*(x-1.691),z-2.143,.31*s);
  } else if (type === 'reef') {
    feature=lagoon(a,back);
    pin('feed','给鱼群投喂',0,back+1.814,0,1.564,back+.961);
    a.prop('Binoculars',near,-1.65,-s*half);
    a.prop('PalmDivider',s*3.788,back+.071,-s*.13,0,.812);
    a.prop('RoundClock',s*4.674,-z+.211,0,2.61);
    couch(-s*2.187,1.857,sign);
    sideArt();
  } else if (type === 'cinema') {
    feature=cinema(a,z);
    pin('projector','换一张放映照片',0,2.691,0,1.965,1.654);
    for (const j of [-1,1]) {
      a.prop('Speaker',j*3.679,-z+.75,-j*.22);
      a.prop('Speaker',j*3.679,-z+.75,-j*.22,1.667);
      for (let k=0;k<2;k++) {
        const px=j*1.727,pz=-1.891+2.294*k;
        a.prop('TheatrePair',px,pz,sign);
        pin('seat','坐下看放映',px-j*.581,pz-.98,px-j*.513,1.411,pz,sign);
      }
    }
    sideArt();
  } else if (type === 'billiards') {
    feature=clubTable(a,-.71);
    pin('cue','打台球 · 六球挑战',0,.746,0,1.235,-.71);
    a.prop('CueRack',0,-z+.222);
    a.prop('RoundClock',0,-z+.319,0,2.982,.675);
    for(const j of [-1,1]) a.prop('LoungeSeat',2.494*j,back+.275,-j*.41);
    a.lamp(0,2.83,-.71,0xffefb4,11,5);
    sideArt();
    tea(near,1.273);
  } else if (type === 'gallery' || type === 'atelier') {
    for (const t of [-1,1]) {
      a.print(t*2.058,2.083,-z+.167,3.432,t<0?2:0);
      a.prop('Easel',t*3.443,-1.154);
      const i=t<0?1:3;
      a.print(t*3.443,1.481,-.987,1.397,i,0,false);
      pin('print','收集《'+PRINT_NAMES[i]+'》',t*3.443,.142,t*3.443,2.326,-.898,i);
    }
    if (type==='atelier') {
      a.prop('ScaleCity',0,-1.178);
      a.prop('TubeStand',wall,1.99);
      pin('read','查看建筑师随笔',0,.536,0,2.142,-1.159);
    } else {
      a.prop('DrawingDesk',0,-1.415);
      a.prop('CaneChair',0,-2.407,0);
      pin('inspect','翻看明信片册',0,.046,0,1.72,-1.178);
    }
    a.prop('LibraryLadder',wall,-2.899,-s*half);
    a.guest(guest,near,2.705,s*half,'idle');
  } else if (type==='library' || type==='games' || type==='board' || type==='studio') {
    const library=type==='library',games=type==='games',board=type==='board';
    if (library) {
      for(const j of [-1,0,1]) a.prop('ArchiveStack',j*3.146,back-.504,0,0,.88);
      a.prop('LibraryLadder',-1.573,back-.063);
      a.prop('ReadingTable',0,-1.211);
      pin('read','翻开绿灯下的书',0,.034,0,1.755,-1.211);
    } else {
      for (const j of [-1,0,1]) {
        const px=j*(games?1.783:board?1.295:3.078);
        a.prop(games?'Arcade':board?'Longboard'+(j+1):'Apparel',px,back);
      }
      if (games) {
        for(const t of [-1,1]) a.prop('BistroStool',t*1.803,back+1.353);
        pin('arcade','启动街机',0,back+1.386,0,1.959,back+.481);
        a.prop('Arcade',wall-s*.369,-2.946,-s*half);
      } else if (board) {
        a.prop('SportsRack',wall-s*.169,-2.64,-s*half);
        pin('surf','租借或归还长板',0,back+1.535,0,2.365,back+.351);
      } else {
        a.prop('TailorsForm',-s*3.892,-1.676,s*.645);
        a.prop('TailorsForm',s*3.892,-1.676,-s*.645);
        pin('wardrobe','试穿新配色',0,back+1.342,0,2.024,back+.31);
      }
    }
    couch(s*(x-1.124),1.229,-s*half);
    tea(near,1.628);
  } else if (type === 'dance' || type === 'gym') {
    if (type==='dance') {
      a.prop('ServiceBar',0,back+.397);
      a.prop('Decks',0,back+.397,0,1.021);
      pin('radio','开关唱机',0,back+1.756,0,1.837,back+.768);
      for (const t of [-1,1]) {
        a.prop('Speaker',t*2.948,back+.352);
        a.guest(t<0?'nika':'ben',t*2.967,-.18,-t*1.354,'dance');
      }
      for (let j=0;j<5;j++) for (let k=0;k<5;k++)
        a.glow.addBox((j-2)*.863,.014,(k-2)*.863,.845,.009,.845,[0x366387,0x96486f,0x267478][(j+k)%3]);
      pin('dance','挑战舞池节奏',0,.206,0,.624,0);
    } else {
      a.prop('Dumbbells',0,back);
      a.prop('WeightBench',0,-1.136);
      pin('exercise','卧推节奏训练',0,.792,0,1.53,-.996);
      for (const t of [-1,1]) a.prop('HeavyBag',t*3.341,back+.373);
      a.prop('Lockers',wall,-2.747,-s*half);
      a.prop('Treadmill',near,-1.852,s*half);
    }
    sideArt();
    tea(near,1.81);
  } else {
    const garden=type==='garden';
    a.prop('ServiceBar',0,back+1.619);
    a.prop(garden?'TablePlant':type==='cafe'?'Espresso':'BerryStack',.674,back+1.637,0,1.013);
    a.host(guest,-.742,back+.524);
    pin(garden?'bouquet':type==='cafe'?'coffee':'tea',garden?'制作热带花束':type==='cafe'?'调制海盐咖啡':'喝杯热茶',
      .864,back+2.916,.674,1.889,back+1.96);
    pin('talk','和馆员聊聊',-.85,back+2.906,-.742,2.157,back+.636);
    for (const t of [-1,1]) {
      a.prop(garden?'FlowerStand':type==='cafe'?'Patisserie':'TeaCanisters',t*3.184,back-.138);
      a.prop('PalmPot',t*3.813,-1.42);
      if (garden) {
        a.prop('HibiscusBorder',t*4.518,1.169,t*half,0,.518);
        if (t === -s) a.prop('PatioPalm',t*5.69,-.13,t*half,0,.925);
        a.prop('PalmDivider',t*4.472,-3.23,t*half,0,.81);
      } else {
        a.prop('CafeTable',t*4.613,.729);
        a.prop('CaneChair',t*3.598,.729,t*half);
        a.prop('CaneChair',t*5.613,.729,-t*half);
      }
    }
    couch(s*(x-2.868),z-1.484,sign);
    sideArt();
  }
  liftBay(a,p,plan,spots,floor);
  return {spots,feature,home:undefined};
}
