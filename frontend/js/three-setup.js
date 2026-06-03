/* THREE.JS */
const canvas=document.getElementById('canvas');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
renderer.setSize(innerWidth,innerHeight);
renderer.setClearColor(0x000000,1);
const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(0x000000,0.009);
const camera=new THREE.PerspectiveCamera(65,innerWidth/innerHeight,0.1,400);
camera.position.set(0,0,65);
scene.add(new THREE.AmbientLight(0xffffff,0.22));
const lights=[
  {color:0x4488ff,intensity:3,dist:160,pos:[40,30,40]},
  {color:0xff4488,intensity:2,dist:130,pos:[-40,-20,30]},
  {color:0x44ffaa,intensity:1.5,dist:110,pos:[0,40,-20]},
  {color:0xffaa44,intensity:1,dist:90,pos:[-20,-40,10]},
].map(l=>{const pl=new THREE.PointLight(l.color,l.intensity,l.dist);pl.position.set(...l.pos);scene.add(pl);return pl;});

/* MESHES */
const SHAPES=['box','sphere','cylinder','cone','torus','octahedron'];
const PALETTES=[
  [0x5599ff,0xff5599,0x55ffaa,0xffaa55,0xaa55ff],
  [0xff7755,0xffcc33,0x55ddff,0xcc55ff,0xff55cc],
  [0x00ffee,0x00ccff,0xff0077,0xffee00,0x77ff00],
  [0xffffff,0xcccccc,0x888888,0x555555,0x333333],
  [0xff3300,0xff9900,0xffff00,0x00ff99,0x0099ff],
];
const COUNTS=[1200,2000,3000,5000];
let shapeIdx=0,colorIdx=0,countIdx=2,meshes=[];

function makeGeometry(n){
  switch(n){
    case'box':return new THREE.BoxGeometry(1,1,1);
    case'sphere':return new THREE.SphereGeometry(0.6,8,6);
    case'cylinder':return new THREE.CylinderGeometry(0.4,0.4,1.2,8);
    case'cone':return new THREE.ConeGeometry(0.5,1.3,8);
    case'torus':return new THREE.TorusGeometry(0.42,0.16,8,18);
    case'octahedron':return new THREE.OctahedronGeometry(0.65);
  }
}

function spherePoint(i,total,r){
  const phi=Math.acos(1-2*(i+.5)/total);
  const theta=Math.PI*(1+Math.sqrt(5))*i;
  return{x:r*Math.sin(phi)*Math.cos(theta),y:r*Math.sin(phi)*Math.sin(theta),z:r*Math.cos(phi)};
}

// Volumetric: lớp ngoài phủ kín bề mặt, các lớp trong lấp đầy lõi
// Lớp ngoài (rFrac=1.0) nhận 42% hạt — đủ để phủ kín bề mặt
// Jitter=0 ở lớp ngoài để hạt nằm đúng trên bề mặt, không hở
const LAYERS=[
  {rFrac:1.00, share:0.42, jitter:0.00}, // bề mặt — phủ kín, không jitter
  {rFrac:0.84, share:0.18, jitter:0.03}, // lớp 2
  {rFrac:0.68, share:0.14, jitter:0.04}, // lớp 3
  {rFrac:0.52, share:0.11, jitter:0.04}, // lớp 4
  {rFrac:0.37, share:0.08, jitter:0.05}, // lớp 5
  {rFrac:0.23, share:0.05, jitter:0.05}, // lớp 6
  {rFrac:0.11, share:0.02, jitter:0.00}, // lõi
];

function volumetricPoint(i, total, baseR){
  let cum=0, layerIdx=0, localI=i, layerSize=total;
  for(let l=0;l<LAYERS.length;l++){
    const sz=Math.round(total*LAYERS[l].share);
    if(i < cum+sz){layerIdx=l; localI=i-cum; layerSize=sz; break;}
    cum+=sz;
  }
  const layer=LAYERS[layerIdx];
  const r=baseR*layer.rFrac;
  // Fibonacci sphere — phân bổ đều tuyệt đối trên mặt cầu
  const phi=Math.acos(1-2*(localI+.5)/Math.max(layerSize,1));
  const theta=Math.PI*(1+Math.sqrt(5))*localI;
  // Lớp ngoài: không jitter để hạt nằm chính xác trên bề mặt
  const jAmt=layer.jitter||0;
  const jitter=1.0+Math.sin(i*137.508)*jAmt;
  const rFinal=r*jitter;
  return{
    x:rFinal*Math.sin(phi)*Math.cos(theta),
    y:rFinal*Math.sin(phi)*Math.sin(theta),
    z:rFinal*Math.cos(phi),
    phi, theta, rFrac:layer.rFrac
  };
}

function buildMeshes(){
  meshes.forEach(m=>{scene.remove(m);m.geometry.dispose();m.material.dispose();});
  meshes=[];
  const count=COUNTS[countIdx],palette=PALETTES[colorIdx];
  const grid=Math.ceil(Math.sqrt(count));
  const geo=makeGeometry(SHAPES[shapeIdx]);
  for(let i=0;i<count;i++){
    const col=palette[i%palette.length];
    const mat=new THREE.MeshStandardMaterial({color:col,metalness:0.7,roughness:0.3,emissive:new THREE.Color(col),emissiveIntensity:0.15});
    const m=new THREE.Mesh(geo,mat);
    m.scale.setScalar(0.19); // đủ to để hạt lớp ngoài phủ kín bề mặt
    const row=Math.floor(i/grid),c=i%grid;
    const bx=(c/grid-0.5)*2,by=(row/grid-0.5)*2;
    m.position.set(bx*(grid*1.35)+(Math.random()-.5)*1.2,by*(grid*1.35)+(Math.random()-.5)*1.2,(Math.random()-.5)*22);
    const sp=volumetricPoint(i,count,22);
    // Store spherical coords and map this particle to a frequency band
    const phi2=sp.phi;
    const theta2=sp.theta;
    const freqIdx=Math.floor((phi2/Math.PI)*511);
    m.userData={bx,by,baseX:m.position.x,baseY:m.position.y,baseZ:m.position.z,sphereX:sp.x,sphereY:sp.y,sphereZ:sp.z,phi:phi2,theta:theta2,freqIdx,rFrac:sp.rFrac,phase:Math.random()*Math.PI*2,speed:0.5+Math.random()*1.2,amp:0.4+Math.random()*1.0,col,idx:i};
    scene.add(m);meshes.push(m);
  }
}
buildMeshes();