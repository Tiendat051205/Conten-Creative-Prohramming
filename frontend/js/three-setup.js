/* THREE.JS */
const canvas = document.getElementById('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 1);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0.009);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 400);
camera.position.set(0, 0, 65);
scene.add(new THREE.AmbientLight(0xffffff, 0.22));
const lights = [
    { color: 0x4488ff, intensity: 3, dist: 160, pos: [40, 30, 40] },
    { color: 0xff4488, intensity: 2, dist: 130, pos: [-40, -20, 30] },
    { color: 0x44ffaa, intensity: 1.5, dist: 110, pos: [0, 40, -20] },
    { color: 0xffaa44, intensity: 1, dist: 90, pos: [-20, -40, 10] },
].map(l => { const pl = new THREE.PointLight(l.color, l.intensity, l.dist); pl.position.set(...l.pos); scene.add(pl); return pl; });

const camPos = new THREE.Vector3(0, 0, 65);