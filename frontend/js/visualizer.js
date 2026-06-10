/* MESHES */
const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'octahedron'];
const PALETTES = [
    [0x5599ff, 0xff5599, 0x55ffaa, 0xffaa55, 0xaa55ff],
    [0xff7755, 0xffcc33, 0x55ddff, 0xcc55ff, 0xff55cc],
    [0x00ffee, 0x00ccff, 0xff0077, 0xffee00, 0x77ff00],
    [0xffffff, 0xcccccc, 0x888888, 0x555555, 0x333333],
    [0xff3300, 0xff9900, 0xffff00, 0x00ff99, 0x0099ff],
];
const COUNTS = [1200, 2000, 3000, 5000];
let shapeIdx = 0, colorIdx = 0, countIdx = 2, meshes = [];
let formationMode = true, formBlend = 0, formTarget = 1;

const LAYERS = [
    { rFrac: 1.00, share: 0.42, jitter: 0.00 },
    { rFrac: 0.84, share: 0.18, jitter: 0.03 },
    { rFrac: 0.68, share: 0.14, jitter: 0.04 },
    { rFrac: 0.52, share: 0.11, jitter: 0.04 },
    { rFrac: 0.37, share: 0.08, jitter: 0.05 },
    { rFrac: 0.23, share: 0.05, jitter: 0.05 },
    { rFrac: 0.11, share: 0.02, jitter: 0.00 },
];

function makeGeometry(n) {
    switch (n) {
        case 'box': return new THREE.BoxGeometry(1, 1, 1);
        case 'sphere': return new THREE.SphereGeometry(0.6, 8, 6);
        case 'cylinder': return new THREE.CylinderGeometry(0.4, 0.4, 1.2, 8);
        case 'cone': return new THREE.ConeGeometry(0.5, 1.3, 8);
        case 'torus': return new THREE.TorusGeometry(0.42, 0.16, 8, 18);
        case 'octahedron': return new THREE.OctahedronGeometry(0.65);
    }
}

function volumetricPoint(i, total, baseR) {
    let cum = 0, layerIdx = 0, localI = i, layerSize = total;
    for (let l = 0; l < LAYERS.length; l++) {
        const sz = Math.round(total * LAYERS[l].share);
        if (i < cum + sz) {
            layerIdx = l;
            localI = i - cum;
            layerSize = sz;
            break;
        }
        cum += sz;
    }
    const layer = LAYERS[layerIdx];
    const r = baseR * layer.rFrac;
    const phi = Math.acos(1 - 2 * (localI + .5) / Math.max(layerSize, 1));
    const theta = Math.PI * (1 + Math.sqrt(5)) * localI;
    const jAmt = layer.jitter || 0;
    const jitter = 1.0 + Math.sin(i * 137.508) * jAmt;
    const rFinal = r * jitter;
    return {
        x: rFinal * Math.sin(phi) * Math.cos(theta),
        y: rFinal * Math.sin(phi) * Math.sin(theta),
        z: rFinal * Math.cos(phi),
        phi, theta, rFrac: layer.rFrac
    };
}

function buildMeshes() {
    meshes.forEach(m => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
    meshes = [];
    const count = COUNTS[countIdx], palette = PALETTES[colorIdx];
    const grid = Math.ceil(Math.sqrt(count));
    const geo = makeGeometry(SHAPES[shapeIdx]);
    for (let i = 0; i < count; i++) {
        const col = palette[i % palette.length];
        const mat = new THREE.MeshStandardMaterial({ color: col, metalness: 0.7, roughness: 0.3, emissive: new THREE.Color(col), emissiveIntensity: 0.15 });
        const m = new THREE.Mesh(geo, mat);
        m.scale.setScalar(0.19);
        const row = Math.floor(i / grid), c = i % grid;
        const bx = (c / grid - 0.5) * 2, by = (row / grid - 0.5) * 2;
        m.position.set(bx * (grid * 1.35) + (Math.random() - .5) * 1.2, by * (grid * 1.35) + (Math.random() - .5) * 1.2, (Math.random() - .5) * 22);
        const sp = volumetricPoint(i, count, 22);
        const freqIdx = Math.floor((sp.phi / Math.PI) * 511);
        m.userData = { bx, by, baseX: m.position.x, baseY: m.position.y, baseZ: m.position.z, sphereX: sp.x, sphereY: sp.y, sphereZ: sp.z, phi: sp.phi, theta: sp.theta, freqIdx, rFrac: sp.rFrac, phase: Math.random() * Math.PI * 2, speed: 0.5 + Math.random() * 1.2, amp: 0.4 + Math.random() * 1.0, col, idx: i };
        scene.add(m);
        meshes.push(m);
    }
}

function toggleFormation() {
    formationMode = !formationMode;
    formTarget = formationMode ? 1 : 0;
    document.getElementById('btnForm').classList.toggle('active', formationMode);
    document.getElementById('formInfo').style.display = formationMode ? 'block' : 'none';
    setStatus(formationMode ? 'FORMATION — hình cầu đang tập hợp' : 'SCATTER MODE');
}

function getFormTarget(ud, t) {
    const baseR = 20;
    const hasAudio = micActive || filePlaying;
    const myFreq = hasAudio ? freqData[ud.freqIdx] : 0;
    const freqL = hasAudio ? freqData[Math.max(0, ud.freqIdx - 6)] : 0;
    const freqR = hasAudio ? freqData[Math.min(511, ud.freqIdx + 6)] : 0;
    const localFreq = myFreq * 0.5 + freqL * 0.25 + freqR * 0.25;
    const rFrac = ud.rFrac !== undefined ? ud.rFrac : 1.0;
    const depthDamp = 0.15 + rFrac * 0.85;
    const spike = localFreq * 18 * depthDamp;
    const crownWave = Math.sin(ud.theta * 6 + t * 2.5) * freqData[Math.min(511, ud.freqIdx + 30)] * 10
        + Math.cos(ud.theta * 11 + t * 1.8) * freqData[Math.min(511, ud.freqIdx + 60)] * 6;
    const latRipple = Math.sin(ud.phi * 9 - t * 5) * mid * 8
        + Math.cos(ud.phi * 15 + t * 4) * treble * 5;
    const globalPulse = bass * 1.5 + beat * 1.2;
    const r = baseR + spike + crownWave + latRipple + globalPulse;
    const handSquash = camActive ? 1 - Math.abs(motionCY) * totalMotion * 0.5 : 1;
    const handBulge = camActive ? 1 + Math.abs(motionCX) * totalMotion * 0.4 : 1;
    const len = Math.sqrt(ud.sphereX ** 2 + ud.sphereY ** 2 + ud.sphereZ ** 2) || 1;
    return { x: (ud.sphereX / len) * r * handBulge, y: (ud.sphereY / len) * r * handSquash, z: (ud.sphereZ / len) * r, spike: localFreq };
}

function cycleShape() {
    shapeIdx = (shapeIdx + 1) % SHAPES.length;
    buildMeshes();
    document.getElementById('btnShape').textContent = SHAPES[shapeIdx].toUpperCase();
    setStatus('Shape: ' + SHAPES[shapeIdx]);
}

function cycleColor() {
    colorIdx = (colorIdx + 1) % PALETTES.length;
    buildMeshes();
    document.getElementById('btnColor').textContent = 'PALETTE ' + (colorIdx + 1);
    setStatus('Palette ' + (colorIdx + 1));
}

function cycleCount() {
    countIdx = (countIdx + 1) % COUNTS.length;
    buildMeshes();
    document.getElementById('btnCount').textContent = COUNTS[countIdx].toLocaleString();
    setStatus(COUNTS[countIdx].toLocaleString() + ' hình khối');
}