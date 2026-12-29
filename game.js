import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.166.1/build/three.module.js';

const canvas = document.querySelector('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9c8c6');
scene.fog = new THREE.FogExp2('#a9c8c6', 0.0023);
const camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.08, 700);
scene.add(camera);
scene.add(new THREE.HemisphereLight('#e5f5ec', '#46533a', 2.15));
const sun = new THREE.DirectionalLight('#fff0cb', 3.2);
sun.position.set(-90, 150, 45); scene.add(sun);
const fill = new THREE.DirectionalLight('#b7e0da', 1.15); fill.position.set(80, 60, -120); scene.add(fill);

const WORLD = 230, GAP_DISTANCES = [76, 158, 238], GAP_LENGTH = 16;
const route = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0,0,108), new THREE.Vector3(4,0,76), new THREE.Vector3(-8,0,43),
  new THREE.Vector3(-14,0,8), new THREE.Vector3(4,0,-24), new THREE.Vector3(22,0,-56),
  new THREE.Vector3(15,0,-91), new THREE.Vector3(-9,0,-123), new THREE.Vector3(-22,0,-156),
  new THREE.Vector3(-9,0,-191), new THREE.Vector3(16,0,-222), new THREE.Vector3(7,0,-254)
], false, 'catmullrom', 0.22);
const routeLength = route.getLength();
function routeAtDistance(d) { return route.getPointAt(THREE.MathUtils.clamp(d / routeLength, 0, 1)); }
function routeTangent(d) { return route.getTangentAt(THREE.MathUtils.clamp(d / routeLength, 0, 1)).normalize(); }
function terrainBaseHeight(x, z) {
  const ridgeX = -28 + 29 * Math.sin((z + 38) * 0.009);
  let h = 3.8 + 2.5 * Math.sin(x * 0.031 + z * 0.018) + 1.55 * Math.cos(z * 0.043) + 1.2 * Math.sin(x * 0.065 - z * 0.035);
  h += 15 * Math.exp(-((x-ridgeX)*(x-ridgeX))/1550) * (0.62 + 0.38*Math.cos(z*0.017));
  const edge = Math.max(Math.abs(x), Math.abs(z + 55));
  return h - Math.max(0, edge - 158) * 0.29;
}
function terrainHeight(x, z) {
  let h = terrainBaseHeight(x,z);
  for (const d of GAP_DISTANCES) {
    const p = routeAtDistance(d), t = routeTangent(d);
    const dx=x-p.x, dz=z-p.z, along=dx*t.x+dz*t.z, across=-dx*t.z+dz*t.x;
    if (Math.abs(along) < 14 && Math.abs(across) < 27) {
      const a = Math.exp(-(along*along)/95), b = Math.exp(-(across*across)/185);
      h -= 27*a*b;
      h -= 3*Math.exp(-(along*along)/220)*Math.exp(-(across*across)/700);
    }
  }
  return h;
}
function mat(color, roughness=1, extra={}) { return new THREE.MeshStandardMaterial({ color, roughness, ...extra }); }

const terrainGeometry = new THREE.PlaneGeometry(WORLD*2, WORLD*2, 200, 200);
terrainGeometry.rotateX(-Math.PI/2);
const positions = terrainGeometry.attributes.position, colors=[];
const meadow = new THREE.Color('#718d55'), high = new THREE.Color('#9c9b72'), low = new THREE.Color('#496e4e');
for (let i=0;i<positions.count;i++) {
  const x=positions.getX(i), z=positions.getZ(i), h=terrainHeight(x,z);
  positions.setY(i,h);
  const n=Math.sin(x*.17+z*.13)*.045+Math.cos(z*.27-x*.08)*.025;
  let c=meadow.clone().lerp(high,THREE.MathUtils.clamp((h-13)/20,0,.7));
  c.lerp(low,THREE.MathUtils.clamp((-h-2)/18,0,.65)); c.offsetHSL(0,n,0);
  colors.push(c.r,c.g,c.b);
}
terrainGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
terrainGeometry.computeVertexNormals();
const terrain = new THREE.Mesh(terrainGeometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
terrain.position.y=0; terrain.receiveShadow=true; scene.add(terrain);

// The winding singletrack is a raised, softly edged strip over the open terrain.
const trackMat=mat('#806348',1,{side:THREE.DoubleSide}), trackEdge=mat('#a5835c',1), trackSamples=600;
function makeTrailStrip(start,end,width,colorMat,yOffset=.24) {
  const verts=[],idx=[];
  for(let i=0;i<=trackSamples;i++) {
    const d=start+(end-start)*i/trackSamples, p=routeAtDistance(d), t=routeTangent(d), side=new THREE.Vector3(-t.z,0,t.x);
    const y=terrainBaseHeight(p.x,p.z)+yOffset;
    verts.push(p.x+side.x*width/2,y,p.z+side.z*width/2,p.x-side.x*width/2,y,p.z-side.z*width/2);
    if(i<trackSamples){const n=i*2;idx.push(n,n+1,n+2,n+1,n+3,n+2);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();
  const m=new THREE.Mesh(g,colorMat);m.receiveShadow=true;scene.add(m);
}
let trailStart=0;
for(const gd of GAP_DISTANCES){makeTrailStrip(trailStart,gd-GAP_LENGTH/2,5.1,trackMat);trailStart=gd+GAP_LENGTH/2;}
makeTrailStrip(trailStart,routeLength,5.1,trackMat);

// Jump lips and landing tables stand proud of the cut ravines.
const rampMat=mat('#9a7148'), rampSide=mat('#654e38');
function createRamp(distance, direction) {
  const p=routeAtDistance(distance), t=routeTangent(distance), s=new THREE.Vector3(-t.z,0,t.x);
  const len=6.5, w=6.1, base=terrainBaseHeight(p.x,p.z)+.35, rise=direction>0?2.45:1.55;
  const center=distance;
  const verts=[],ix=[];
  for(let j=0;j<2;j++) for(let i=0;i<2;i++) {
    const along=(j===0?-len/2:len/2), side=(i===0?-w/2:w/2);
    const q=routeAtDistance(center+along); const tangent=routeTangent(center+along);const sideV=new THREE.Vector3(-tangent.z,0,tangent.x);
    const x=q.x+sideV.x*side,z=q.z+sideV.z*side;
    verts.push(x,terrainBaseHeight(x,z)+.35+((direction>0?j===1:j===0)?rise:0),z);
  }
  ix.push(0,1,2,1,3,2);
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setIndex(ix);geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,rampMat);mesh.material.side=THREE.DoubleSide;scene.add(mesh);
  const railGeo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(verts[0],verts[1]+.03,verts[2]),new THREE.Vector3(verts[6],verts[7]+.03,verts[8])]);
  // Subtle plank grain across each takeoff edge.
  for(let r=1;r<5;r++){
    const d=center-len/2+len*r/5, q=routeAtDistance(d), tan=routeTangent(d), side=new THREE.Vector3(-tan.z,0,tan.x), y=terrainHeight(q.x,q.z)+.36+rise*r/5;
    const plank=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(q.x+side.x*w/2,y,q.z+side.z*w/2),new THREE.Vector3(q.x-side.x*w/2,y,q.z-side.z*w/2)]);
    scene.add(new THREE.Line(plank,new THREE.LineBasicMaterial({color:'#cfaa78',transparent:true,opacity:.46})));
  }
  mesh.castShadow=true;
}
GAP_DISTANCES.forEach(d=>{createRamp(d-GAP_LENGTH/2-2.2,1);createRamp(d+GAP_LENGTH/2+2.2,-1);});

// A world of tree lines, boulders, and distant alpine peaks; the trail remains yours to leave.
const rand=(()=>{let s=8721;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};})();
const treeTrunkGeo=new THREE.CylinderGeometry(.13,.25,2.1,5), treeLeafGeo=new THREE.ConeGeometry(1.25,4.2,5);
const trunkMat=mat('#554735'), leafMats=['#34553b','#416447','#2f4d38','#526d46'].map(c=>mat(c));
const trunkInst=new THREE.InstancedMesh(treeTrunkGeo,trunkMat,420), leafInst=leafMats.map(m=>new THREE.InstancedMesh(treeLeafGeo,m,110));
const dummy=new THREE.Object3D(), counts=[0,0,0,0];let treeCount=0;
function routeProximity(x,z){let best=1e9;for(let i=0;i<=100;i++){const p=routeAtDistance(routeLength*i/100);best=Math.min(best,Math.hypot(p.x-x,p.z-z));}return best;}
for(let tries=0;tries<1200&&treeCount<420;tries++){
  const x=(rand()*2-1)*195,z=(rand()*2-1)*245-30;
  if(routeProximity(x,z)<11||Math.abs(x)<4&&z>65)continue;
  const y=terrainHeight(x,z);if(y< -4)continue;
  const scale=.75+rand()*.85, height=2.3*scale;
  dummy.position.set(x,y+height*.48,z);dummy.scale.set(scale,scale,scale);dummy.rotation.y=rand()*Math.PI*2;dummy.updateMatrix();trunkInst.setMatrixAt(treeCount,dummy.matrix);
  const k=Math.floor(rand()*leafInst.length);dummy.position.y=y+height+1.05*scale;dummy.scale.set(scale,scale,scale);dummy.updateMatrix();leafInst[k].setMatrixAt(counts[k]++,dummy.matrix);treeCount++;
}
trunkInst.count=treeCount;trunkInst.instanceMatrix.needsUpdate=true;scene.add(trunkInst);
leafInst.forEach((m,i)=>{m.count=counts[i];m.instanceMatrix.needsUpdate=true;scene.add(m);});
const rockGeo=new THREE.DodecahedronGeometry(1,0), rockMats=['#777867','#8b8b77','#626b5d'].map(c=>mat(c));
for(let i=0;i<130;i++){
  const x=(rand()*2-1)*205,z=(rand()*2-1)*245-30;if(routeProximity(x,z)<8)continue;
  const y=terrainHeight(x,z),sc=.4+rand()*1.7;if(y<-3)continue;
  const rock=new THREE.Mesh(rockGeo,rockMats[i%3]);rock.position.set(x,y+sc*.36,z);rock.scale.set(sc*1.25,sc*.68,sc);rock.rotation.set(rand(),rand()*3,rand());scene.add(rock);
}
// Soft distant peaks frame the valley.
for(let i=0;i<18;i++){
  const angle=i/18*Math.PI*2, radius=255+rand()*45, h=30+rand()*45;
  const peak=new THREE.Mesh(new THREE.ConeGeometry(h*.62,h,7),mat(i%2?'#728c83':'#82948b'));
  peak.position.set(Math.cos(angle)*radius,h*.27-4,Math.sin(angle)*radius-35);peak.scale.set(1,.72,1);scene.add(peak);
}
// Gap beacons: ride through the hoops and take the jump.
GAP_DISTANCES.forEach((d,i)=>{
  const p=routeAtDistance(d),t=routeTangent(d),yaw=Math.atan2(t.x,t.z);
  const hoop=new THREE.Mesh(new THREE.TorusGeometry(2.55,.105,8,36),mat(i===0?'#d8ef69':'#eea46b',.5,{emissive:i===0?'#64752a':'#693214',emissiveIntensity:.35}));
  hoop.position.set(p.x,terrainHeight(p.x,p.z)+3.35,p.z);hoop.rotation.y=yaw;scene.add(hoop);
  const postMat=mat('#344437');
  for(const side of [-1,1]){
    const offset=new THREE.Vector3(-t.z,0,t.x).multiplyScalar(side*3.25);
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.09,.14,3,6),postMat);post.position.set(p.x+offset.x,terrainHeight(p.x+offset.x,p.z+offset.z)+1.4,p.z+offset.z);scene.add(post);
  }
  const beacon=new THREE.PointLight(i===0?'#c7fa67':'#fa995b',1.8,14);beacon.position.set(p.x,terrainHeight(p.x,p.z)+4,p.z);scene.add(beacon);
});

// Exposed rock walls make the ravines read as real gaps instead of flat decals.
for(const gd of GAP_DISTANCES){
  const p=routeAtDistance(gd),t=routeTangent(gd),side=new THREE.Vector3(-t.z,0,t.x);
  for(const sideSign of [-1,1]) for(let r=0;r<9;r++){
    const along=(r-4)*3.0, pos=p.clone().add(t.clone().multiplyScalar(along)).add(side.clone().multiplyScalar(sideSign*(7.2+(r%3)*1.15)));
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.75+((r*7)%5)*.11,0),mat(r%2?'#5d6558':'#6f765f',.82));
    rock.position.set(pos.x,terrainHeight(pos.x,pos.z)-2.4,pos.z);rock.scale.set(1.6,1.15,.9);rock.rotation.set(r*.31,r*.53,r*.17);scene.add(rock);
  }
}

// First-person cockpit: bars, brake levers, stem and a slice of the front wheel.
const cockpit=new THREE.Group();camera.add(cockpit);
const carbon=mat('#202723',.55), rubber=mat('#131815'), metal=mat('#9ca99b',.38,{metalness:.65}), lime=mat('#cce95a',.62);
function tubeBetween(parent,a,b,radius,material,segments=8){const va=new THREE.Vector3(...a),vb=new THREE.Vector3(...b),dir=vb.clone().sub(va);const m=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,dir.length(),segments),material);m.position.copy(va.add(vb).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());parent.add(m);return m;}
tubeBetween(cockpit,[-.09,-.61,-.77],[.09,-.61,-.77],.065,carbon);
tubeBetween(cockpit,[-.78,-.57,-.77],[.78,-.57,-.77],.036,carbon,12);
for(const side of [-1,1]){
  tubeBetween(cockpit,[side*.77,-.57,-.77],[side*.98,-.58,-.77],.055,rubber,10);
  tubeBetween(cockpit,[side*.48,-.55,-.77],[side*.61,-.42,-.8],.018,metal,6);
  tubeBetween(cockpit,[side*.1,-.62,-.77],[side*.1,-.86,-.8],.04,carbon);
  const lever=new THREE.Mesh(new THREE.BoxGeometry(.24,.025,.045),metal);lever.position.set(side*.55,-.48,-.8);lever.rotation.z=side*-.13;cockpit.add(lever);
}
// Wheel is deliberately low in frame, like looking over a real trail bike's bars.
const wheel=new THREE.Mesh(new THREE.TorusGeometry(.44,.033,9,36),rubber);wheel.position.set(0,-1.23,-1.03);cockpit.add(wheel);
const rim=new THREE.Mesh(new THREE.TorusGeometry(.405,.009,5,36),metal);rim.position.copy(wheel.position);cockpit.add(rim);
for(let i=0;i<12;i++){
  const a=i/12*Math.PI*2;const spoke=tubeBetween(cockpit,[0,-1.23,-1.045],[Math.cos(a)*.405,-1.23+Math.sin(a)*.405,-1.045],.004,metal,4);spoke.material=metal;
}

// A quiet alpine lake catches the sky beyond the rolling island.
const lakeSheen=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({color:'#d0dfd7',roughness:.025,metalness:.68,transparent:true,opacity:.24,depthWrite:false}));lakeSheen.rotation.x=-Math.PI/2;lakeSheen.position.set(-72,-8.48,-170);scene.add(lakeSheen);
const water=new THREE.Mesh(new THREE.PlaneGeometry(1600,1600),new THREE.MeshStandardMaterial({color:'#86aaa6',roughness:.18,metalness:.28,transparent:true,opacity:.82}));water.rotation.x=-Math.PI/2;water.position.y=-8.5;scene.add(water);

const ui={speed:document.querySelector('#speed'),speedBar:document.querySelector('#speed-bar'),distance:document.querySelector('#distance'),score:document.querySelector('#score'),state:document.querySelector('#ride-state'),prompt:document.querySelector('#prompt-text'),toast:document.querySelector('#toast'),compass:document.querySelector('#compass-needle'),map:document.querySelector('#minimap'),start:document.querySelector('#start-screen'),crash:document.querySelector('#crash-screen'),loading:document.querySelector('#loading'),help:document.querySelector('#help-panel')};
const mapCtx=ui.map.getContext('2d');
const player={x:routeAtDistance(5).x,z:routeAtDistance(5).z,y:0,yaw:Math.atan2(-routeTangent(5).x,-routeTangent(5).z),pitch:0,speed:0,air:0,vy:0,grounded:true,steer:0,steerTouch:0,closest:5,score:0,travel:0,airTime:0,hopHeld:false,trickHeld:false,crashed:false,active:false,gapStarted:null,shake:0,roll:0,pitchBike:0,combo:0,trickName:''};
player.y=terrainBaseHeight(player.x,player.z);
camera.position.set(player.x,player.y+1.53,player.z);camera.rotation.order='YXZ';camera.rotation.y=player.yaw;
const keys=new Set(), touch={left:false,right:false,pedal:false,brake:false};let lastTime=performance.now(), toastTimer=0, soundOn=false, audioCtx=null;
const forward=new THREE.Vector3(), right=new THREE.Vector3();
function routeNearest(x,z,seed){let bestD=seed,best=Infinity;for(let d=Math.max(0,seed-34);d<=Math.min(routeLength,seed+34);d+=.65){const p=routeAtDistance(d),dist=(x-p.x)**2+(z-p.z)**2;if(dist<best){best=dist;bestD=d;}}return {d:bestD,dist:Math.sqrt(best)};}
function showToast(text,points){ui.toast.innerHTML=`${text} <b>+${points}</b>`;ui.toast.classList.add('show');toastTimer=1.65;}
function beep(freq=520,duration=.09){if(!soundOn)return;try{audioCtx??=new AudioContext();const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.frequency.value=freq;o.type='sine';g.gain.setValueAtTime(.055,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+duration);}catch{}}
function setActive(){player.active=true;player.crashed=false;player.speed=0;ui.start.style.display='none';ui.crash.classList.remove('show');ui.loading.classList.add('done');if(innerWidth>750)canvas.requestPointerLock?.();}
function respawn(){const p=routeAtDistance(5);player.x=p.x;player.z=p.z;player.y=terrainBaseHeight(p.x,p.z);player.yaw=Math.atan2(-routeTangent(5).x,-routeTangent(5).z);player.speed=0;player.air=0;player.vy=0;player.grounded=true;player.crashed=false;player.active=true;ui.crash.classList.remove('show');}
document.querySelector('#start-button').addEventListener('click',setActive);
document.querySelector('#respawn-button').addEventListener('click',respawn);
document.querySelector('#sound-button').addEventListener('click',e=>{soundOn=!soundOn;e.currentTarget.style.color=soundOn?'#d1f15c':'';if(soundOn)beep(660);});
document.querySelector('#help-toggle').addEventListener('click',()=>ui.help.classList.toggle('open'));
document.querySelector('#help-close').addEventListener('click',()=>ui.help.classList.remove('open'));
window.addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys.add(k);if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();if(k==='h')ui.help.classList.toggle('open');if(k==='escape'&&player.active)document.exitPointerLock?.();if(k===' '&&!player.hopHeld){player.hopHeld=true;triggerHop();}});
window.addEventListener('keyup',e=>{const k=e.key.toLowerCase();keys.delete(k);if(k===' ')player.hopHeld=false;});
window.addEventListener('blur',()=>{keys.clear();for(const k in touch)touch[k]=false;});
window.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas&&player.active){player.yaw-=e.movementX*.0022;player.pitch=THREE.MathUtils.clamp(player.pitch-e.movementY*.0017,-.42,.34);}});
canvas.addEventListener('click',()=>{if(player.active&&innerWidth>750&&!document.pointerLockElement)canvas.requestPointerLock?.();});
const steerZone=document.querySelector('#touch-steer-zone'), steerDot=document.querySelector('#touch-steer-dot');
if(steerZone){
  let steerStartX=0, steerActive=false;
  const updateSteer=e=>{e.preventDefault();const r=steerZone.getBoundingClientRect();const dead=.055;const dx=(e.clientX-steerStartX)/Math.max(58,r.width*.58);const raw=THREE.MathUtils.clamp(dx,-1,1);const softened=Math.sign(raw)*Math.pow(Math.abs(raw),.78);player.steerTouch=Math.abs(raw)<dead?0:softened;const dot=THREE.MathUtils.clamp(50+raw*42,8,92);if(steerDot)steerDot.style.left=`${dot}%`;};
  steerZone.addEventListener('pointerdown',e=>{e.preventDefault();steerActive=true;steerStartX=e.clientX;if (steerZone.setPointerCapture && e.pointerId != null) { try { steerZone.setPointerCapture(e.pointerId); } catch (_) {} }
    player.steerTouch=0;if(steerDot)steerDot.style.left='50%';});
  steerZone.addEventListener('pointermove',e=>{if(steerZone.hasPointerCapture(e.pointerId))updateSteer(e);});
  const clearSteer=e=>{steerActive=false;player.steerTouch=0;if(steerDot)steerDot.style.left='50%';};
  steerZone.addEventListener('pointerup',clearSteer);steerZone.addEventListener('pointercancel',clearSteer);steerZone.addEventListener('pointerleave',e=>{if(!steerZone.hasPointerCapture(e.pointerId))clearSteer(e);});
}
for(const button of document.querySelectorAll('[data-touch]')){
  const name=button.dataset.touch;const down=e=>{e.preventDefault();touch[name]=true;if(name==='hop')triggerHop();if(name==='trick')triggerTrick();};const up=e=>{e.preventDefault();touch[name]=false;};
  button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('pointerleave',up);
}
function triggerHop(){if(player.active&&player.grounded&&player.speed>2.3){player.vy=6.4+player.speed*.14;player.grounded=false;player.air=0;player.gapStarted=null;beep(410);}}
function triggerTrick(){if(!player.active)return;if(player.grounded){triggerHop();player.roll=Math.PI*2;player.trickName='TABLETOP';player.combo=1;}else if(player.air>.12){player.roll+=Math.PI*2;player.combo++;player.trickName=player.combo>1?'DOUBLE WHIP':'BACKFLIP';beep(620,.12);}}

function drawMap(){
  const w=ui.map.width,h=ui.map.height;mapCtx.clearRect(0,0,w,h);mapCtx.fillStyle='#324a3a';mapCtx.fillRect(0,0,w,h);
  // Topographic contour rings.
  mapCtx.strokeStyle='rgba(203,219,168,.10)';mapCtx.lineWidth=1;
  for(let r=25;r<120;r+=24){mapCtx.beginPath();mapCtx.ellipse(w*.5,h*.5,r*1.35,r,0,0,Math.PI*2);mapCtx.stroke();}
  const xy=p=>[(p.x+100)/200*w,(125-p.z)/410*h];
  mapCtx.beginPath();for(let i=0;i<=300;i++){const p=routeAtDistance(routeLength*i/300),q=xy(p);i?mapCtx.lineTo(q[0],q[1]):mapCtx.moveTo(q[0],q[1]);}
  mapCtx.strokeStyle='#c9d99b';mapCtx.lineWidth=2.2;mapCtx.setLineDash([]);mapCtx.stroke();
  for(const d of GAP_DISTANCES){const q=xy(routeAtDistance(d));mapCtx.beginPath();mapCtx.arc(q[0],q[1],3.2,0,Math.PI*2);mapCtx.fillStyle='#f29b67';mapCtx.fill();}
  const pos=xy(player);mapCtx.beginPath();mapCtx.arc(pos[0],pos[1],4.5,0,Math.PI*2);mapCtx.fillStyle='#dcf878';mapCtx.shadowColor='#ddff8b';mapCtx.shadowBlur=10;mapCtx.fill();mapCtx.shadowBlur=0;
  mapCtx.save();mapCtx.translate(pos[0],pos[1]);mapCtx.rotate(player.yaw);mapCtx.beginPath();mapCtx.moveTo(0,-8);mapCtx.lineTo(-4,3);mapCtx.lineTo(4,3);mapCtx.closePath();mapCtx.fillStyle='#efffae';mapCtx.fill();mapCtx.restore();
}
function update(dt,time){
  if(!player.active||player.crashed)return;
  const forwardInput=keys.has('w')||keys.has('arrowup')||touch.pedal;
  const brakeInput=keys.has('s')||keys.has('arrowdown')||keys.has('shift')||touch.brake;
  let steer=(keys.has('d')||keys.has('arrowright')||touch.right?1:0)-(keys.has('a')||keys.has('arrowleft')||touch.left?1:0)+player.steerTouch;
  if(forwardInput)player.speed=Math.min(25,player.speed+10.2*dt);
  else player.speed=Math.max(0,player.speed-1.25*dt);
  if(brakeInput)player.speed=Math.max(0,player.speed-23*dt);
  player.steer=THREE.MathUtils.damp(player.steer,steer,7,dt);
  player.yaw-=player.steer*(.42+Math.min(player.speed,19)*.064)*dt;
  forward.set(-Math.sin(player.yaw),0,-Math.cos(player.yaw));right.set(-forward.z,0,forward.x);
  const oldX=player.x,oldZ=player.z,oldY=player.y;
  player.x+=forward.x*player.speed*dt;player.z+=forward.z*player.speed*dt;
  player.x+=right.x*player.steer*player.speed*.13*dt;player.z+=right.z*player.steer*player.speed*.13*dt;
  player.x=THREE.MathUtils.clamp(player.x,-218,218);player.z=THREE.MathUtils.clamp(player.z,-285,190);
  player.travel+=Math.hypot(player.x-oldX,player.z-oldZ);
  const nearest=routeNearest(player.x,player.z,player.closest);player.closest=nearest.d;
  const pdir=routeTangent(nearest.d),alignment=forward.x*pdir.x+forward.z*pdir.z;
  const onTrail=nearest.dist<5.4&&alignment>.48;
  // A fast approach on the signed trail catches the raised takeoff lip automatically.
  GAP_DISTANCES.forEach((gd,i)=>{
    const launch=gd-GAP_LENGTH/2-2.2;
    if(player.grounded&&onTrail&&player.speed>8&&Math.abs(nearest.d-launch)<Math.max(1.15,player.speed*dt*1.4)){
      player.vy=8.2+player.speed*.12;player.grounded=false;player.air=0;player.gapStarted=i;player.shake=.12;beep(360);
    }
  });
  if(!player.grounded){
    player.air+=dt;player.vy-=17.5*dt;player.y+=player.vy*dt;
    player.roll*=Math.pow(.08,dt);player.pitchBike=THREE.MathUtils.damp(player.pitchBike,.12*Math.sin(player.air*2.2),3,dt);
    if(player.gapStarted!==null&&nearest.d>GAP_DISTANCES[player.gapStarted]+GAP_LENGTH/2+5&&player.y>terrainBaseHeight(player.x,player.z)-.8){
      const idx=player.gapStarted;const trickPoints=player.combo?player.combo*150:0;const points=250+trickPoints;player.score+=points;showToast(player.trickName|| (idx===0?'GAP CLEARED':'BIG AIR'),points);player.gapStarted=null;player.combo=0;player.trickName='';beep(720,.13);
    }
    const ground=terrainHeight(player.x,player.z);
    if(player.y<=ground+.15&&player.vy<0){player.y=ground;player.vy=0;player.grounded=true;if(player.air>.22){player.shake=.2;}}
  }else{
    player.y=terrainHeight(player.x,player.z);
    // Crossing a ravine off the lip is a soft reset rather than a frustrating walk of shame.
    if(player.y < -9){player.grounded=false;player.vy=-1;}
  }
  if(player.y < -12){player.crashed=true;player.active=false;ui.crash.classList.add('show');document.exitPointerLock?.();ui.state.textContent='WIPEOUT';beep(130,.2);}
  const speedKmh=Math.round(player.speed*3.6);
  ui.speed.textContent=String(speedKmh).padStart(2,'0');ui.speedBar.style.width=`${Math.min(100,speedKmh/90*100)}%`;
  ui.distance.textContent=(player.travel/1000).toFixed(1);ui.score.textContent=String(player.score).padStart(4,'0');
  ui.state.textContent=!player.grounded?'AIRBORNE':speedKmh>12?'RIPPING':speedKmh>0?'ROLLING':'READY TO RIDE';
  const target=onTrail?'FOLLOW THE RIDGE':nearest.dist<18?'FIND YOUR LINE':'FREE RIDE';ui.prompt.textContent=target;
  ui.compass.style.transform=`translateX(-50%) rotate(${-player.yaw}rad)`;
  if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)ui.toast.classList.remove('show');}
  lakeSheen.material.opacity=.21+Math.sin(time*.31)*.025;
  lakeSheen.rotation.z=Math.sin(time*.07)*.012;

  player.shake=Math.max(0,player.shake-dt);
  const bob=Math.sin(time*9)*Math.min(player.speed*.002,.035)+(player.grounded?0:Math.sin(time*7)*.035);
  const speedLift=THREE.MathUtils.clamp(player.speed/25,0,1)*.08;
  camera.position.set(player.x,player.y+1.62+speedLift+bob,player.z);
  const ahead=terrainHeight(player.x+forward.x*2,player.z+forward.z*2),here=terrainHeight(player.x,player.z);
  const slope=Math.atan2(ahead-here,2);
  camera.rotation.order='YXZ';camera.rotation.set(-slope*.38+player.pitch+(player.grounded?0:Math.max(-.11,Math.min(.14,-player.vy*.012))),player.yaw,player.steer*-.035);
  cockpit.rotation.z=THREE.MathUtils.damp(cockpit.rotation.z,-player.steer*.11,5,dt);
  cockpit.position.y=-.04+Math.sin(time*10)*Math.min(player.speed*.001,.025);
  cockpit.rotation.x=(player.grounded?0:THREE.MathUtils.clamp(-player.vy*.012,-.12,.12))+player.pitchBike;
  cockpit.rotation.z+=player.roll*.012;
  drawMap();
}
function frame(now){requestAnimationFrame(frame);const dt=Math.min(.04,(now-lastTime)/1000);lastTime=now;update(dt,now/1000);renderer.render(scene,camera);}
requestAnimationFrame(frame);
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.setSize(innerWidth,innerHeight);});
setTimeout(()=>ui.loading.classList.add('done'),1200);
