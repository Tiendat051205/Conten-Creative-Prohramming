/* AUDIO ENGINE */
let audioCtx = null, analyser = null, dataArray = null, pannerNode = null, gainNode = null;
let micStream = null, micActive = false, fileBuffer = null, fileSource = null, filePlaying = false;
let bass = 0, mid = 0, treble = 0, beat = 0, audioLevel = 0, lastBass = 0, beatDecay = 0;
let freqData = new Float32Array(512);
let currentPan = 0, targetPan = 0, panLocked = false, panLockTimer = null;
let currentVol = 0.70, targetVol = 0.70, volLocked = false, volLockTimer = null;

function initAudio() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.75;
    dataArray = new Uint8Array(analyser.frequencyBinCount);
    pannerNode = audioCtx.createStereoPanner();
    pannerNode.pan.value = 0;
    gainNode = audioCtx.createGain();
    gainNode.gain.value = 1.0;
    analyser.connect(pannerNode);
    pannerNode.connect(gainNode);
    gainNode.connect(audioCtx.destination);
}

async function toggleMic() {
    initAudio();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    if (micActive) {
        micStream && micStream.getTracks().forEach(t => t.stop());
        micActive = false;
        document.getElementById('btnMic').textContent = 'MIC OFF';
        document.getElementById('btnMic').classList.remove('active');
        setStatus('Microphone off');
        return;
    }
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        micStream = stream;
        audioCtx.createMediaStreamSource(stream).connect(analyser);
        micActive = true;
        document.getElementById('btnMic').textContent = 'MIC ON';
        document.getElementById('btnMic').classList.add('active');
        setStatus('Microphone on — Bật nhạc hoặc nói chuyện!');
    } catch (e) {
        setStatus('Lỗi mic: ' + e.message);
    }
}

document.getElementById('fileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    initAudio();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    const buf = await file.arrayBuffer();
    try {
        fileBuffer = await audioCtx.decodeAudioData(buf);
        document.getElementById('btnPlay').style.display = 'inline-block';
        document.getElementById('btnPlay').textContent = '▶ PLAY';
        filePlaying = false;
        const toast = document.getElementById('uploadToast');
        toast.textContent = '✓ ' + file.name;
        toast.style.display = 'block';
        setTimeout(() => toast.style.display = 'none', 3000);
        setStatus('Loaded: ' + file.name + ' — Nhấn PLAY');
    } catch (er) {
        setStatus('Lỗi decode: ' + er.message);
    }
    e.target.value = '';
});

function togglePlay() {
    if (!fileBuffer) return;
    initAudio();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (filePlaying) {
        if (fileSource) {
            try { fileSource.stop(); } catch (e) { }
        }
        filePlaying = false;
        document.getElementById('btnPlay').textContent = '▶ PLAY';
        document.getElementById('btnPlay').classList.remove('active-green');
    } else {
        if (fileSource) {
            try { fileSource.stop(); } catch (e) { }
            fileSource.disconnect();
        }
        fileSource = audioCtx.createBufferSource();
        fileSource.buffer = fileBuffer;
        fileSource.loop = true;
        fileSource.connect(analyser);
        fileSource.start(0);
        filePlaying = true;
        document.getElementById('btnPlay').textContent = '⏹ STOP';
        document.getElementById('btnPlay').classList.add('active-green');
        setStatus('Playing — ' + fileBuffer.duration.toFixed(1) + 's loop');
    }
}

function readAudio() {
    if (!analyser) return;
    analyser.getByteFrequencyData(dataArray);
    const len = dataArray.length, nyq = audioCtx ? audioCtx.sampleRate / 2 : 22050, bHz = nyq / len;
    const bEnd = Math.floor(250 / bHz), mEnd = Math.floor(2000 / bHz);
    let b = 0, m2 = 0, h = 0;
    for (let i = 0; i < bEnd; i++) b += dataArray[i];
    for (let i = bEnd; i < mEnd; i++) m2 += dataArray[i];
    for (let i = mEnd; i < len; i++) h += dataArray[i];
    bass = (b / bEnd) / 255;
    mid = (m2 / (mEnd - bEnd)) / 255;
    treble = (h / (len - mEnd)) / 255;
    audioLevel = (bass + mid + treble) / 3;
    const flux = Math.max(0, bass - lastBass);
    lastBass = bass;
    if (flux > 0.10) beatDecay = 1.0;
    beatDecay *= 0.87;
    beat = beatDecay;
    for (let i = 0; i < 512; i++) {
        const idx = Math.floor(i / 512 * dataArray.length);
        freqData[i] = dataArray[idx] / 255;
    }
    document.getElementById('fBass').style.width = Math.round(bass * 100) + '%';
    document.getElementById('fMid').style.width = Math.round(mid * 100) + '%';
    document.getElementById('fHigh').style.width = Math.round(treble * 100) + '%';
    document.getElementById('fBeat').style.width = Math.round(beat * 100) + '%';
}

function updatePan(hx) {
    targetPan = Math.max(-1, Math.min(1, -hx));
    panLocked = true;
    clearTimeout(panLockTimer);
    panLockTimer = setTimeout(() => { panLocked = false; }, 300);
}

function applyPan() {
    const speed = panLocked ? 0.20 : 0.04;
    currentPan += (targetPan - currentPan) * speed;
    if (!panLocked && Math.abs(targetPan) < 0.05) targetPan *= 0.92;
    if (pannerNode && (micActive || filePlaying))
        pannerNode.pan.setTargetAtTime(currentPan, audioCtx.currentTime, 0.015);
    if (camActive) {
        document.getElementById('panIndicator').style.display = 'block';
        document.getElementById('volIndicator').style.display = 'flex';
        const pct = ((currentPan + 1) / 2 * 100).toFixed(0);
        document.getElementById('panDot').style.left = pct + '%';
        const v = document.getElementById('panValue');
        const abs = Math.abs(currentPan);
        if (abs < 0.08) { v.textContent = '● CENTER'; v.style.color = '#a78bfa'; }
        else if (currentPan <= -0.65) { v.textContent = '◀◀◀ LEFT'; v.style.color = '#60a5fa'; }
        else if (currentPan < 0) { v.textContent = '◀ LEFT'; v.style.color = '#93c5fd'; }
        else if (currentPan >= 0.65) { v.textContent = 'RIGHT ▶▶▶'; v.style.color = '#f87171'; }
        else { v.textContent = 'RIGHT ▶'; v.style.color = '#fca5a5'; }
    }
}

function updateVolume(vy) {
    targetVol = Math.max(0, Math.min(1, (vy + 1) / 2));
    volLocked = true;
    clearTimeout(volLockTimer);
    volLockTimer = setTimeout(() => { volLocked = false; }, 400);
}

function applyVolume() {
    const speed = volLocked ? 0.12 : 0.03;
    currentVol += (targetVol - currentVol) * speed;
    if (gainNode && (micActive || filePlaying || (typeof aiPlaying !== 'undefined' && aiPlaying)))
        gainNode.gain.setTargetAtTime(currentVol, audioCtx.currentTime, 0.05);
    if (camActive) {
        const pct = Math.round(currentVol * 100);
        document.getElementById('volFill').style.height = pct + '%';
        document.getElementById('volValue').textContent = pct + '%';
        const hue = pct < 50 ? 142 : pct < 80 ? 48 : 0;
        const col = `hsl(${hue},85%,55%)`;
        document.getElementById('volFill').style.background = col;
        document.getElementById('volFill').style.boxShadow = `0 0 8px ${col}`;
        document.getElementById('volValue').style.color = col;
    }
}