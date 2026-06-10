/* WEBCAM */
let camStream = null, camActive = false;
const vidHidden = document.getElementById('vidHidden');
const motW = 80, motH = 60;
const motCvs = document.createElement('canvas');
motCvs.width = motW;
motCvs.height = motH;
const motCtx2 = motCvs.getContext('2d');
let prevPx = null, motionGrid = new Float32Array(motW * motH);
let totalMotion = 0, motionCX = 0, motionCY = 0, motVelX = 0, motVelY = 0, lastMCX = 0, lastMCY = 0, frameCount = 0;
let currentZoom = 1.0, targetZoom = 1.0;
let smoothArea = 0;
const CAM_Z_BASE = 62;
const ZOOM_MIN = 1.0, ZOOM_MAX = 3.2;
const AREA_THRESH = 0.028;
const AREA_FULL = 0.20;

async function toggleCam() {
    if (camActive) {
        camStream && camStream.getTracks().forEach(t => t.stop());
        camActive = false;
        document.getElementById('preview').style.display = 'none';
        document.getElementById('panIndicator').style.display = 'none';
        document.getElementById('volIndicator').style.display = 'none';
        document.getElementById('zoomIndicator').style.display = 'none';
        document.getElementById('btnCam').textContent = 'CAM OFF';
        document.getElementById('btnCam').classList.remove('active');
        totalMotion = 0;
        targetPan = 0;
        targetVol = 0.70;
        targetZoom = 1.0;
        smoothArea = 0;
        setStatus('Webcam off');
        return;
    }
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false });
        camStream = stream;
        vidHidden.srcObject = stream;
        document.getElementById('vidPreview').srcObject = stream;
        await vidHidden.play();
        camActive = true;
        document.getElementById('preview').style.display = 'block';
        document.getElementById('btnCam').textContent = 'CAM ON';
        document.getElementById('btnCam').classList.add('active');
        setStatus('Cam on — Di chuyển bàn tay trái/phải để điều khiển Stereo Pan!');
    } catch (e) {
        setStatus('Lỗi cam: ' + e.message);
    }
}

function analyzeMotion() {
    if (!camActive || vidHidden.readyState < 2) return;
    frameCount++;
    if (frameCount % 2 !== 0) return;
    motCtx2.drawImage(vidHidden, 0, 0, motW, motH);
    const raw = motCtx2.getImageData(0, 0, motW, motH).data;
    if (!prevPx) {
        prevPx = new Uint8ClampedArray(raw);
        return;
    }

    let sumM = 0;
    for (let y = 0; y < motH; y++) {
        for (let x = 0; x < motW; x++) {
            const i = (y * motW + x) * 4;
            const diff = Math.abs(raw[i] - prevPx[i]) + Math.abs(raw[i + 1] - prevPx[i + 1]) + Math.abs(raw[i + 2] - prevPx[i + 2]);
            const mv = Math.min(diff / 3, 255) / 255;
            motionGrid[y * motW + x] = mv;
            sumM += mv;
        }
    }
    totalMotion = sumM / (motW * motH);

    let motPixCount = 0;
    const pixThresh = 0.08;
    for (let k = 0; k < motW * motH; k++) {
        if (motionGrid[k] > pixThresh) motPixCount++;
    }
    const rawArea = motPixCount / (motW * motH);
    smoothArea += (rawArea - smoothArea) * 0.18;

    if (smoothArea > AREA_THRESH) {
        const t2 = Math.min((smoothArea - AREA_THRESH) / (AREA_FULL - AREA_THRESH), 1.0);
        targetZoom = ZOOM_MIN + (ZOOM_MAX - ZOOM_MIN) * (t2 * t2 * (3 - 2 * t2));
    } else {
        targetZoom = ZOOM_MIN;
    }

    if (totalMotion > 0.012) {
        const colSum = new Float32Array(motW);
        for (let y = 0; y < motH; y++) {
            for (let x = 0; x < motW; x++) {
                colSum[x] += motionGrid[y * motW + x];
            }
        }

        let bestX = 0, bestScoreX = 0;
        const winX = 8;
        for (let x = 0; x <= motW - winX; x++) {
            let s = 0;
            for (let k = 0; k < winX; k++) s += colSum[x + k];
            if (s > bestScoreX) {
                bestScoreX = s;
                bestX = x + winX / 2;
            }
        }
        const rawPosX = (bestX / motW) * 2 - 1;
        const handPosX = -rawPosX;

        motionCX += (handPosX - motionCX) * 0.35;
        motVelX = handPosX - lastMCX;
        lastMCX = motionCX;

        let leftSum = 0, rightSum = 0;
        for (let x = 0; x < motW / 2; x++) leftSum += colSum[x];
        for (let x = Math.floor(motW / 2); x < motW; x++) rightSum += colSum[x];
        const dominantPos = (rightSum - leftSum) / (rightSum + leftSum + 0.001);
        const finalPan = -dominantPos * 0.6 + motionCX * 0.4;
        updatePan(-finalPan);

        const rowSum = new Float32Array(motH);
        for (let y = 0; y < motH; y++) {
            for (let x = 0; x < motW; x++) {
                rowSum[y] += motionGrid[y * motW + x];
            }
        }

        let bestY = 0, bestScoreY = 0;
        const winY = 6;
        for (let y = 0; y <= motH - winY; y++) {
            let s = 0;
            for (let k = 0; k < winY; k++) s += rowSum[y + k];
            if (s > bestScoreY) {
                bestScoreY = s;
                bestY = y + winY / 2;
            }
        }
        const handPosY = 1 - (bestY / motH) * 2;
        motionCY += (handPosY - motionCY) * 0.25;
        motVelY = handPosY - lastMCY;
        lastMCY = motionCY;

        updateVolume(motionCY);
    }
    prevPx.set(raw);
    document.getElementById('fMotion').style.width = Math.min(Math.round(totalMotion * 2000), 100) + '%';
}

function applyZoom() {
    currentZoom += (targetZoom - currentZoom) * 0.055;
    camPos.z = CAM_Z_BASE / currentZoom;
    if (camActive) {
        document.getElementById('zoomIndicator').style.display = 'flex';
        const pct = Math.round(((currentZoom - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN)) * 100);
        document.getElementById('zoomFill').style.height = Math.max(2, pct) + '%';
        document.getElementById('zoomValue').textContent = currentZoom.toFixed(1) + '×';
        const col = pct < 35 ? '#f59e0b' : pct < 70 ? '#fb923c' : '#f87171';
        document.getElementById('zoomFill').style.background = col;
        document.getElementById('zoomFill').style.boxShadow = `0 0 8px ${col}`;
        document.getElementById('zoomValue').style.color = col;
    }
}