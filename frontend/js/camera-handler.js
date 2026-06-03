/* STEREO PAN */
let currentPan=0,targetPan=0,panLocked=false,panLockTimer=null;

function updatePan(hx){
  // Camera bị mirror nên -hx để tay người dùng di PHẢI → âm thanh sang PHẢI
  targetPan=Math.max(-1,Math.min(1,-hx));
  panLocked=true;
  clearTimeout(panLockTimer);
  panLockTimer=setTimeout(()=>{panLocked=false;},300);
}

function applyPan(){
  const speed=panLocked?0.20:0.04;
  currentPan+=(targetPan-currentPan)*speed;
  if(!panLocked&&Math.abs(targetPan)<0.05)targetPan*=0.92;
  if(pannerNode&&(micActive||filePlaying))
    pannerNode.pan.setTargetAtTime(currentPan,audioCtx.currentTime,0.015);
  if(camActive){
    document.getElementById('panIndicator').style.display='block';
    const pct=((currentPan+1)/2*100).toFixed(0);
    document.getElementById('panDot').style.left=pct+'%';
    const v=document.getElementById('panValue');
    const abs=Math.abs(currentPan);
    if(abs<0.08){v.textContent='● CENTER';v.style.color='#a78bfa';}
    else if(currentPan<=-0.65){v.textContent='◀◀◀ LEFT';v.style.color='#60a5fa';}
    else if(currentPan<0){v.textContent='◀ LEFT';v.style.color='#93c5fd';}
    else if(currentPan>=0.65){v.textContent='RIGHT ▶▶▶';v.style.color='#f87171';}
    else{v.textContent='RIGHT ▶';v.style.color='#fca5a5';}
  }
}

/* WEBCAM */
let camStream=null,camActive=false;
const vidHidden=document.getElementById('vidHidden');
const motW=80,motH=60;
const motCvs=document.createElement('canvas');motCvs.width=motW;motCvs.height=motH;
const motCtx2=motCvs.getContext('2d');
let prevPx=null,motionGrid=new Float32Array(motW*motH);
let totalMotion=0,motionCX=0,motionCY=0,motVelX=0,motVelY=0,lastMCX=0,lastMCY=0,frameCount=0;

async function toggleCam(){
  if(camActive){
    camStream&&camStream.getTracks().forEach(t=>t.stop());
    camActive=false;
    document.getElementById('preview').style.display='none';
    document.getElementById('panIndicator').style.display='none';
    document.getElementById('btnCam').textContent='CAM OFF';
    document.getElementById('btnCam').classList.remove('active');
    totalMotion=0;targetPan=0;setStatus('Webcam off');return;
  }
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{width:320,height:240,facingMode:'user'},audio:false});
    camStream=stream;vidHidden.srcObject=stream;
    document.getElementById('vidPreview').srcObject=stream;
    await vidHidden.play();camActive=true;
    document.getElementById('preview').style.display='block';
    document.getElementById('btnCam').textContent='CAM ON';
    document.getElementById('btnCam').classList.add('active');
    setStatus('Cam on — Di chuyển bàn tay trái/phải để điều khiển Stereo Pan!');
  }catch(e){setStatus('Lỗi cam: '+e.message);}
}

function analyzeMotion(){
  if(!camActive||vidHidden.readyState<2)return;
  frameCount++;if(frameCount%2!==0)return;
  motCtx2.drawImage(vidHidden,0,0,motW,motH);
  const raw=motCtx2.getImageData(0,0,motW,motH).data;
  if(!prevPx){prevPx=new Uint8ClampedArray(raw);return;}

  // Tính motion map
  let sumM=0;
  for(let y=0;y<motH;y++)for(let x=0;x<motW;x++){
    const i=(y*motW+x)*4;
    const diff=Math.abs(raw[i]-prevPx[i])+Math.abs(raw[i+1]-prevPx[i+1])+Math.abs(raw[i+2]-prevPx[i+2]);
    const mv=Math.min(diff/3,255)/255;
    motionGrid[y*motW+x]=mv;sumM+=mv;
  }
  totalMotion=sumM/(motW*motH);

  // Chỉ cập nhật pan khi có chuyển động đủ mạnh (lọc nhiễu nền)
  if(totalMotion>0.012){
    // Tìm cột X có tổng motion lớn nhất — đây là vị trí tay thực sự
    const colSum=new Float32Array(motW);
    for(let y=0;y<motH;y++)for(let x=0;x<motW;x++) colSum[x]+=motionGrid[y*motW+x];

    // Tìm vùng liên tiếp có motion cao nhất (tránh nhiễu rải rác)
    let bestX=0,bestScore=0;
    const win=8; // cửa sổ 8 cột
    for(let x=0;x<=motW-win;x++){
      let s=0;for(let k=0;k<win;k++)s+=colSum[x+k];
      if(s>bestScore){bestScore=s;bestX=x+win/2;}
    }

    // bestX: 0=trái màn hình, motW=phải màn hình
    // Camera mirror: tay người dùng di PHẢI → bestX nhỏ (trái màn hình) → cần đảo
    const rawPos=(bestX/motW)*2-1; // -1..+1, trái=-1
    const handPos=-rawPos;          // đảo mirror: tay phải người dùng → +1

    // Cập nhật vị trí (smoothed nhẹ để tránh giật)
    motionCX+=(handPos-motionCX)*0.35;
    motVelX=handPos-lastMCX;
    lastMCX=motionCX;

    // Tính tổng cột bên trái vs phải để xác định hướng rõ hơn
    let leftSum=0,rightSum=0;
    for(let x=0;x<motW/2;x++)leftSum+=colSum[x];
    for(let x=Math.floor(motW/2);x<motW;x++)rightSum+=colSum[x];
    // leftSum cao → tay người dùng đang ở phải (mirror), rightSum cao → tay ở trái
    const dominantPos=(rightSum-leftSum)/(rightSum+leftSum+0.001);
    const finalPan=-dominantPos*0.6 + motionCX*0.4; // blend vị trí + dominance

    updatePan(-finalPan); // updatePan nhận giá trị trước khi đảo mirror
    motionCY=0; // không dùng Y cho pan
  }
  prevPx.set(raw);
  document.getElementById('fMotion').style.width=Math.min(Math.round(totalMotion*2000),100)+'%';
}