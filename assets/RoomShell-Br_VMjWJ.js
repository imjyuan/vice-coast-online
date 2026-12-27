import{J as e,N as t,U as n,at as r,ft as i,ht as a,it as o,m as s,s as c,v as l,yt as u,z as d}from"./index-Bd6FB3k1.js";import{t as f}from"./RoomArt-CxGRktZX.js";function p(i,o,c,d,f,p){let m=i.ctx.game,h=m.graphicsQuality===`high`,g=m.graphicsQuality===`performance`,_=g?512:h?1280:896,v=!g&&(m.renderer.extensions.has(`EXT_color_buffer_float`)||m.renderer.extensions.has(`EXT_color_buffer_half_float`)),y=new u(_,Math.round(_*.625),{type:v?t:a}),b=new e(99,1.6,.13,s.render.far),x=o.source===`bay`?-Math.PI/2:o.doorHeading,S=Math.sin(x),C=Math.cos(x),w=o.roof?.center,T=o.door.y+(c-1)*s.world.floorHeight+1.68;o.source===`bay`&&w&&o.roof?b.position.set(w.x-o.roof.hx-1.84,T,w.z):b.position.set(o.door.x+S*1.44,T,o.door.z+C*1.44),b.lookAt(b.position.x+S,T,b.position.z+C);let E=i.own(new r({side:1,uniforms:{view:{value:y.texture},signX:{value:d}},vertexShader:`
      varying vec3 ray;
      void main() {
        vec4 at = modelMatrix * vec4(position,1.);
        ray = at.xyz-cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,fragmentShader:`
      varying vec3 ray;
      uniform sampler2D view;
      uniform float signX;
      void main() {
        vec2 uv = vec2(signX * ray.z,ray.y) / max(.001, ray.x*signX) * vec2(.267,.427);
        // Compress grazing rays at the very edge of the pane.
        vec2 q = abs(uv);
        uv = sign(uv) * (min(q,vec2(.373)) + .124*(1.-exp(-max(q-.373,vec2(0.))*8.06)));
        gl_FragColor = vec4(texture2D(view,uv+vec2(.5,.46)).rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`})),D=new n(i.own(new l(4.6,12,p+11)),E);D.position.set(f+d*2.64,2.3,0),D.name=`Outlook `+o.id+` `+c+`F`,i.group.add(D),i.onDispose.push(()=>y.dispose());let O=!0,k=-20,A=-20;D.onBeforeRender=()=>{O=!0},i.windows.push(()=>{let{world:e,renderer:t,time:n}=m,r=e.dayNight,i=e.city;if(!O||Math.abs(n.hour-k)<.48&&Math.abs(r.sunElevation-A)<.067)return;k=n.hour,A=r.sunElevation,O=!1;let a=t.getRenderTarget(),o=m.worldRoot.visible,s=m.interiorRoot.visible,c=m.actorsRoot.visible,l=i.water.reflection.enabled,u=b.position;try{m.interiorRoot.visible=!1,m.actorsRoot.visible=!1,m.worldRoot.visible=!0,r.update(0,u,!0),i.fronts.update(u,u,e.night01,0),i.props.updateView(u),i.villa.update(u,e.night01),i.gardens.update(u,n.elapsed,e.night01),i.harbour.update(u,e.night01),i.beacon.update(u,n.elapsed,e.night01),i.fleet.update(u,n.realElapsed,e.night01),i.gulls.submit(u,n.elapsed,e.night01),i.water.reflection.enabled=h,i.water.update(n.realElapsed,r.horizonColor,r.sunDirection,r.sun.color,e.night01),t.setRenderTarget(y),t.render(m.scene,b)}finally{t.setRenderTarget(a),i.water.reflection.enabled=l,m.worldRoot.visible=o,m.interiorRoot.visible=s,m.actorsRoot.visible=c,r.update(0,m.player.position)}})}function m(e){let{x:t,z:n}=e.door;return e.venue===`pier`?`boardwalk`:e.source===`bay`||t<610?`gulf`:e.venue===`marina`||n>223&&t>756?`wharf`:e.venue===`rescue`?Math.abs(n)<103?`jetty`:`regatta`:t>715&&n>-25&&n<137?`pearl`:t>765?e.venue===`hotel`?n<-110?`regatta`:`jetty`:`boulevard`:`city`}var h=new i;function g(e,t,i,a,s,u){let f=m(t),p,g=f===`boardwalk`||f===`jetty`||f===`regatta`||f===`gulf`,_={panorama:{value:null},side:{value:u},elevation:{value:1},seconds:{value:0},wet:{value:Number(g)},offset:{value:(t.seed%43-21)*.0066},loaded:{value:0}},v=e.own(new r({side:1,uniforms:_,vertexShader:`
      varying vec3 ray;
      varying vec3 local;
      void main() {
        local = position;
        vec4 at = modelMatrix * vec4(position, 1.);
        ray = at.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,fragmentShader:`
      uniform sampler2D panorama;
      uniform float side, elevation, seconds, offset, wet, loaded;
      varying vec3 ray;
      varying vec3 local;
      const float PI = 3.14159265;
      vec3 sampleView(vec2 uv, float layer) {
        vec3 color = texture2D(panorama, vec2(uv.x, (uv.y + layer) / 3.)).rgb;
        // The capture already went through filmic compression. Recover some
        // highlight range before the game's output pass applies it again.
        return color / (1.32 - color * .88);
      }
      void main() {
        vec3 dir = normalize(ray);
        // Finite depth offsets against the frame as the player walks past.
        vec3 eye = local - ray;
        dir = normalize(dir + vec3(0., eye.y + .64, eye.z) * .015);
        float yaw = atan(side * dir.z, max(.001, side * dir.x)) + offset;
        float pitch = asin(clamp(dir.y, -.99999, .99999));
        vec2 uv = vec2(.5 + yaw / PI, .5 + pitch / PI + .1 * sin(2. * pitch));
        // Small wave shimmer below the horizon, confined to open water.
        float sea = wet * smoothstep(.006, .035, -pitch) * (1. - smoothstep(.06,.121,-pitch))
          * (1. - smoothstep(.33, .59, abs(yaw)));
        uv.y += .00084 * sea * sin(uv.x * 141. + uv.y * 512. + seconds * 2.3);
        uv = clamp(uv, .001, .999);
        float day = smoothstep(.059, .37, elevation);
        float night = 1. - smoothstep(-.21, .057, elevation);
        vec3 view = mix(vec3(.025, .047, .108), vec3(.53, .81, .92), smoothstep(-.17, .29, elevation));
        if (loaded > 0.) {
          vec3 albedo = sampleView(uv, 1.) * (1. - day - night);
          albedo += sampleView(uv, 2.) * day;
          albedo += sampleView(uv, 0.) * night;
          view = mix(view, albedo, loaded);
        }
        gl_FragColor = vec4(view, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`})),y=new n(e.own(new l(4.6,12,s+11)),v);y.position.set(i+u*2.64,2.3,a),y.name=`Window • `+f,y.onBeforeRender=()=>{p||(p=e.own(h.load(c(`./models/atelier/view-`+f+`.webp`))),p.generateMipmaps=!1,p.minFilter=d,p.colorSpace=o);let{time:t,world:n}=e.ctx.game;_.seconds.value=t.elapsed,_.elevation.value=n.dayNight.sunElevation,p.image&&(_.panorama.value=p,_.loaded.value=Math.min(1,_.loaded.value+t.realDt*8))},e.group.add(y);let[,b,x,,S]=e.palette,C=i+1.97*u;e.wall(i+u,-.11,a,2.15,.22,s+2,x),e.wall(C,.21,a,.24,.42,s+2,b),e.wall(C,1.07,a,.117,.098,s+2,S);for(let t=-7;t<=7;t++)e.wall(C,.73,a+t*(s+1.9)/14,.045,.66,.045,x);let w=s/2;for(let n of[-1,1]){let r=n===1==!!(t.seed&4)?`PatioPalm`:`PalmPot`,o=e.prop(r,i+1.37*u,a+n*(w-.22),.7*n,0,s>5?1.08:.81,!1);o&&(o.castShadow=!1)}if(t.venue===`florist`||!g&&t.seed%3==0){e.wall(i+.751*u,.676,a,.726,.45,s-.34,x);let t=e.prop(`HibiscusBorder`,i+.751*u,a,u*Math.PI*.5,.788,(s-.54)/5.6,!1);t&&(t.castShadow=!1)}}function _(e){if(e.venue===`rescue`||e.venue===`watch`)return{x:3.45,z:4,wing:0,side:1,compact:!0};if(e.venue===`pier`)return{x:4.61,z:4.31,wing:0,side:-1,compact:!0};let t=[`hotel`,`apartment`,`clinic`,`gallery`,`station`,`gym`,`office`,`club`,`fashion`,`books`].includes(e.venue);return{x:6.65+(e.seed>>9&3)*.38,z:6.36+(e.seed>>4&3)*.42,wing:t?7.8:0,side:e.seed&2?1:-1,compact:!1}}function v(e,t,n,r,i,a,o=1){let[s,c,l,,u]=e.palette;o>1?p(e,t,o,a,n,i):g(e,t,n,r,i,a);for(let t of[.88,3.74])e.wall(n-a*.115,t,r,.56,.16,i+.47,s);for(let t=-2;t<=2;t++)e.wall(n,2.3,r+t*i/4,.25,2.91,.103,l),e.wall(n-a*.126,2.31,r+t*i/4,.021,2.71,.035,u);for(let t of[1.22,3.1])e.wall(n,t,r,.156,.071,i,l);for(let t of[-1,1]){e.wall(n-a*.22,2.32,r+t*(i/2+.125),.16,.29,.124,u);for(let o=0;o<6;o++)e.wall(n-a*(.18+o%2*.08),2.345,r+t*(i/2-.2+.129*o),.199,3.064,.133,o%2?c:l)}for(let t=0;t<5;t++)e.wall(n-a*.16,3.742-t*.101,r,.15,.054,i,u)}function y(e,t,n,r){let{x:i,z:a,wing:o,side:s,compact:c}=n,[l,u,d,p,m]=e.palette,h=i*2+o,g=s*o*.5,_=r?!!(r.seed&8):[`apartment`,`books`,`records`,`watch`,`pier`,`cafe`].includes(t.venue);e.floor(0,i*2,a*2,_),o&&e.floor(s*(i+o*.5),o,a*2,!_),e.wall(g,f+.125,0,h+.6,.25,a*2+.6,16774109,!0);let y=[`records`,`club`,`arcade`].includes(t.venue)?d:u;for(let n of[-1,1]){e.wall(g,f/2,n*(a+.151),h+.6,f,.3,n===-1?y:l,!0),e.wall(g,.56,a*n,h,1.12,.124,n===-1?d:u);for(let[t,r,i]of[[.13,.26,d],[1.11,.083,m],[f-.316,.22,d],[f-.06,.21,u]])e.wall(g,t,a*n,h+.02,r,.321,i);e.glow.addBox(g,f-.179,a*n,h,.044,.324,16767121);let p=n*(i+(n===s?o:0));if(e.solid(p+n*.15,f/2,0,.3,f,a*2),n===-s){let i=c?3.47:r?8.28:5.98,o=a-i/2;e.wall(p+.15*n,.425,0,.3,.85,a*2,u),e.wall(p+.15*n,4.195,0,.3,.96,a*2,l);for(let t of[-1,1])e.wall(p+.15*n,2.32,t*(a-o/2),.3,2.94,o,l);v(e,t,p,0,i,n,r?.number)}else e.wall(p+n*.15,f/2,0,.3,f,a*2,l),e.wall(p,.58,0,.12,1.16,a*2,u),e.wall(p,1.161,0,.213,.082,a*2,m);if(e.wall(p,.122,0,.28,.244,a*2,d),e.wall(p,f-.195,0,.32,.39,a*2,u),e.glow.addBox(p,f-.244,0,.327,.044,a*2,16766865),o){let t=1.83,r=a-t,o=s*i;e.wall(o,2.34,n*(a-r/2),.39,4.68,r,l,!0),e.wall(o,.53,n*(a-r/2),.44,1.06,r,u),e.wall(o,1.061,n*(a-r/2),.48,.073,r,m),e.wall(o,2.31,n*t,.576,f,.242,d),e.wall(o,2.31,n*1.707,.522,f,.043,m),e.wall(o,3.93,0,.51,1.48,3.74,d),e.wall(o,3.21,0,.56,.063,3.68,m)}}let b=t.seed%2?`Pendant`:`PaperGlobe`;for(let t of c?[0]:[-.54,0,.54]){e.wall(t*i,f-.071,0,.23,.144,2*a,d);for(let n of[-1,1])e.prop(b,t*i,n*a*.49,0,f-1.03)}o&&(e.prop(`PaperGlobe`,s*(i+o/2),0,0,f-1.07,1.12),e.lamp(s*(i+o/2),3.52,0,16768175,19,11));let x=t.venue===`club`||t.venue===`arcade`;e.lamp(0,3.48,-a*.46,x?16734363:16766113,c?9:26,12),e.lamp(-s*i*.52,3.22,a*.35,x?7069695:16772574,c?6:16,10),e.lamp(s*i*.52,2.62,a*.14,p,c?3:9,9),e.wall(0,1.434,a-.106,2.79,2.868,.211,d);for(let t of[-1,1])e.prop(`ShopDoor`,t*.595,a-.252,Math.PI,.028,1,!1);for(let t of[-1,0,1])e.wall(t*1.226,1.32,a-.335,.05,2.62,.049,m);e.label(0,2.909,a-.257,2.79,`出口   EXIT`,Math.PI),e.wall(0,.011,a-.97,2.957,.021,1.42,u);for(let t of[-1,1])e.wall(0,.026,a-.97+t*.544,2.778,.014,.044,m);r&&r.type!==`cinema`?e.label(0,3.838,-a+.178,3.881,r.number+`F   `+r.name):!r&&t.venue!==`apartment`&&e.label(0,c?3.19:3.096,-a+.217,c?3.73:4.38,t.name,0,t.address)}export{y as n,v as r,_ as t};