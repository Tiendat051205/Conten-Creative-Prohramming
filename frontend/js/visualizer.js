/* FORMATION */
let formationMode=true,formBlend=0,formTarget=1;
function toggleFormation(){
  formationMode=!formationMode;formTarget=formationMode?1:0;
  document.getElementById('btnForm').classList.toggle('active',formationMode);
  document.getElementById('formInfo').style.display=formationMode?'block':'none';
  setStatus(formationMode?'FORMATION — hình cầu đang tập hợp':'SCATTER MODE');
}

/* CONTROLS */
function cycleShape(){shapeIdx=(shapeIdx+1)%SHAPES.length;buildMeshes();document.getElementById('btnShape').textContent=SHAPES[shapeIdx].toUpperCase();setStatus('Shape: '+SHAPES[shapeIdx]);}
function cycleColor(){colorIdx=(colorIdx+1)%PALETTES.length;buildMeshes();document.getElementById('btnColor').textContent='PALETTE '+(colorIdx+1);setStatus('Palette '+(colorIdx+1));}
function cycleCount(){countIdx=(countIdx+1)%COUNTS.length;buildMeshes();document.getElementById('btnCount').textContent=COUNTS[countIdx].toLocaleString();setStatus(COUNTS[countIdx].toLocaleString()+' hình khối');}
let statusTimer=null;
function setStatus(msg){const el=document.getElementById('status');el.textContent=msg;el.style.opacity='1';clearTimeout(statusTimer);statusTimer=setTimeout(()=>el.style.opacity='0.3',3500);}
let mouseX=0,mouseY=0;
window.addEventListener('mousemove',e=>{mouseX=(e.clientX/innerWidth-.5)*2;mouseY=-(e.clientY/innerHeight-.5)*2;});

/* FORMATION DEFORMATION — per-particle freq mapping */
function getFormTarget(ud,t){
  const baseR=20;
  const hasAudio=micActive||filePlaying;

  // Map particle theo latitude → freq band
  const myFreq  = hasAudio ? freqData[ud.freqIdx] : 0;
  const freqL   = hasAudio ? freqData[Math.max(0,ud.freqIdx-6)] : 0;
  const freqR   = hasAudio ? freqData[Math.min(511,ud.freqIdx+6)] : 0;
  const localFreq = myFreq*0.5 + freqL*0.25 + freqR*0.25;

  // rFrac: 1=ngoài cùng, ~0.18=trong cùng — hạt trong ít bị đẩy ra ngoài
  const rFrac = ud.rFrac !== undefined ? ud.rFrac : 1.0;
  const depthDamp = 0.15 + rFrac * 0.85; // hạt trong (~0.18) chỉ spike 30%, hạt ngoài (1.0) spike full

  // Spike ra ngoài theo năng lượng riêng — đây là hiệu ứng chính
  const spike = localFreq * 18 * depthDamp;

  // Sóng lan theo longitude (tạo hình gợn/crown)
  const crownWave = Math.sin(ud.theta * 6 + t*2.5) * freqData[Math.min(511,ud.freqIdx+30)] * 10
                  + Math.cos(ud.theta * 11 + t*1.8) * freqData[Math.min(511,ud.freqIdx+60)] * 6;

  // Sóng lan dọc bề mặt theo phi (latitude ripple)
  const latRipple = Math.sin(ud.phi * 9 - t*5) * mid * 8
                  + Math.cos(ud.phi * 15 + t*4) * treble * 5;

  // Global pulse — RẤT NHỎ, chỉ để cảm nhận nhịp
  const globalPulse = bass * 1.5 + beat * 1.2;

  const r = baseR + spike + crownWave + latRipple + globalPulse;

  const handSquash=camActive?1-Math.abs(motionCY)*totalMotion*0.5:1;
  const handBulge=camActive?1+Math.abs(motionCX)*totalMotion*0.4:1;
  const len=Math.sqrt(ud.sphereX**2+ud.sphereY**2+ud.sphereZ**2)||1;
  return{x:(ud.sphereX/len)*r*handBulge,y:(ud.sphereY/len)*r*handSquash,z:(ud.sphereZ/len)*r,spike:localFreq};
}

/* MAIN LOOP */
let t=0,lastNow=performance.now();
const camPos=new THREE.Vector3(0,0,65);

function animate(){
  requestAnimationFrame(animate);
  const now=performance.now(),dt=Math.min((now-lastNow)/1000,.05);
  lastNow=now;t+=dt;
  readAudio();analyzeMotion();applyPan();

  formBlend+=(formTarget-formBlend)*0.06;
  formBlend=Math.max(0,Math.min(1,formBlend));

  if(formationMode||formBlend>0.01){
    document.getElementById('fiBlend').textContent=Math.round(formBlend*100)+'%';
    document.getElementById('fiDeform').textContent=(bass*1.8+beat*0.9).toFixed(2);
    document.getElementById('fiRadius').textContent=(22*(1+bass*1.8)).toFixed(1);
    document.getElementById('fiMode').textContent=formBlend>.5?'SPHERE':'SCATTER';
  }

  const camX=mouseX*8+(camActive?motionCX*5:0);
  const camY=mouseY*6+(camActive?motionCY*3:0);
  camPos.x+=(camX-camPos.x)*.04;camPos.y+=(camY-camPos.y)*.04;
  camPos.z=62; // cố định hoàn toàn, không zoom
  camera.position.copy(camPos);camera.lookAt(0,0,0);

  lights[0].intensity=3+bass*8;lights[1].intensity=2+treble*5;lights[2].intensity=1.5+mid*4;
  lights[0].position.set(Math.sin(t*.6)*45,Math.cos(t*.4)*35,40);
  lights[1].position.set(Math.cos(t*.5)*40,Math.sin(t*.35)*30,25);

  for(let i=0;i<meshes.length;i++){
    const m=meshes[i],ud=m.userData;
    const hasAudio=micActive||filePlaying;
    const idleZ=Math.sin(t*ud.speed+ud.phase+ud.bx*4)*ud.amp+Math.cos(t*ud.speed*.7+ud.phase+ud.by*3)*ud.amp*.6;

    // Scatter mode: gentle float
    const sX=ud.baseX+Math.sin(t*ud.speed*.5+ud.phase)*.3;
    const sY=ud.baseY+Math.sin(t*ud.speed*.5+ud.phase)*.3;
    const sZ=ud.baseZ+idleZ;

    const def=getFormTarget(ud,t);

    let mpX=0,mpY=0,mpZ=0;
    if(camActive&&totalMotion>.003&&formBlend>.1){
      const dx=ud.bx-motionCX,dy=ud.by-motionCY;
      const dist=Math.sqrt(dx*dx+dy*dy);
      const infl=Math.max(0,1-dist*1.5)*Math.min(totalMotion*15,1);
      mpX=motVelX*infl*8;mpY=motVelY*infl*8;mpZ=infl*4;
    }
    m.position.x=sX*(1-formBlend)+(def.x+mpX)*formBlend;
    m.position.y=sY*(1-formBlend)+(def.y+mpY)*formBlend;
    m.position.z=sZ*(1-formBlend)+(def.z+mpZ)*formBlend;

    // Scale: hạt nhỏ khi yên lặng, spike ra khi freq cao; hạt trong nhỏ hơn để tạo depth
    const rFrac=ud.rFrac!==undefined?ud.rFrac:1.0;
    // Hạt ngoài cùng (rFrac=1.0) to hơn để phủ kín bề mặt — hạt trong nhỏ hơn
    const depthScale=0.45+rFrac*0.55;
    const spikeScale=formBlend>.5
      ? (0.10 + def.spike*0.85 + beat*0.3*Math.abs(Math.sin(ud.phase*2+t*6)))*depthScale
      : 0.22+Math.abs(idleZ)*.04;
    const motS=camActive?Math.max(0,1-(Math.sqrt((ud.bx-motionCX)**2+(ud.by-motionCY)**2)*1.5))*totalMotion*.4:0;
    m.scale.setScalar(spikeScale+motS);

    m.rotation.x+=dt*(0.3+def.spike*3)*ud.speed*.9;
    m.rotation.y+=dt*(0.3+def.spike*3)*ud.speed*.7;
    m.rotation.z+=dt*(0.3+def.spike*3)*ud.speed*.4;

    // Color shift: hot frequency bands glow bright/warm, silent ones cool/dim
    if(formBlend>.5&&hasAudio){
      const h=0.55 - def.spike*0.55; // blue(calm)→red(loud)
      const newCol=new THREE.Color().setHSL(Math.max(0,h),1,0.35+def.spike*0.45);
      m.material.color.lerp(newCol,0.15);
      m.material.emissive.lerp(newCol,0.15);
      m.material.emissiveIntensity=Math.min(0.05+def.spike*1.5+beat*.6,1.5);
    } else {
      m.material.emissiveIntensity=Math.min(0.04+Math.abs(idleZ)*.015+beat*.5,1.0);
    }
  }

  scene.rotation.z+=beat*.006;scene.rotation.z*=.97;
  if(formBlend>.5)scene.rotation.y+=dt*(0.12+mid*.08);

  renderer.render(scene,camera);
}

window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
animate();