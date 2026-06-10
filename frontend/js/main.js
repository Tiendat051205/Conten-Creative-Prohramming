/* CONTROLS & MAIN LOOP */
let statusTimer = null;
let mouseX = 0, mouseY = 0;

function setStatus(msg) {
    const el = document.getElementById('status');
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => el.style.opacity = '0.3', 3500);
}

window.addEventListener('mousemove', e => {
    mouseX = (e.clientX / innerWidth - .5) * 2;
    mouseY = -(e.clientY / innerHeight - .5) * 2;
});

let t = 0, lastNow = performance.now();

function animate() {
    requestAnimationFrame(animate);
    const now = performance.now(), dt = Math.min((now - lastNow) / 1000, .05);
    lastNow = now;
    t += dt;
    readAudio();
    analyzeMotion();
    applyPan();
    applyVolume();

    formBlend += (formTarget - formBlend) * 0.06;
    formBlend = Math.max(0, Math.min(1, formBlend));

    if (formationMode || formBlend > 0.01) {
        document.getElementById('fiBlend').textContent = Math.round(formBlend * 100) + '%';
        document.getElementById('fiDeform').textContent = (bass * 1.8 + beat * 0.9).toFixed(2);
        document.getElementById('fiRadius').textContent = (22 * (1 + bass * 1.8)).toFixed(1);
        document.getElementById('fiMode').textContent = formBlend > .5 ? 'SPHERE' : 'SCATTER';
    }

    const camX = mouseX * 8 + (camActive ? motionCX * 5 : 0);
    const camY = mouseY * 6 + (camActive ? motionCY * 3 : 0);
    camPos.x += (camX - camPos.x) * .04;
    camPos.y += (camY - camPos.y) * .04;
    applyZoom();
    camera.position.copy(camPos);
    camera.lookAt(0, 0, 0);

    lights[0].intensity = 3 + bass * 8;
    lights[1].intensity = 2 + treble * 5;
    lights[2].intensity = 1.5 + mid * 4;
    lights[0].position.set(Math.sin(t * .6) * 45, Math.cos(t * .4) * 35, 40);
    lights[1].position.set(Math.cos(t * .5) * 40, Math.sin(t * .35) * 30, 25);

    for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i], ud = m.userData;
        const hasAudio = micActive || filePlaying;
        const idleZ = Math.sin(t * ud.speed + ud.phase + ud.bx * 4) * ud.amp + Math.cos(t * ud.speed * .7 + ud.phase + ud.by * 3) * ud.amp * .6;

        const sX = ud.baseX + Math.sin(t * ud.speed * .5 + ud.phase) * .3;
        const sY = ud.baseY + Math.sin(t * ud.speed * .5 + ud.phase) * .3;
        const sZ = ud.baseZ + idleZ;

        const def = getFormTarget(ud, t);

        let mpX = 0, mpY = 0, mpZ = 0;
        if (camActive && totalMotion > .003 && formBlend > .1) {
            const dx = ud.bx - motionCX, dy = ud.by - motionCY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const infl = Math.max(0, 1 - dist * 1.5) * Math.min(totalMotion * 15, 1);
            mpX = motVelX * infl * 8;
            mpY = motVelY * infl * 8;
            mpZ = infl * 4;
        }
        m.position.x = sX * (1 - formBlend) + (def.x + mpX) * formBlend;
        m.position.y = sY * (1 - formBlend) + (def.y + mpY) * formBlend;
        m.position.z = sZ * (1 - formBlend) + (def.z + mpZ) * formBlend;

        const rFrac = ud.rFrac !== undefined ? ud.rFrac : 1.0;
        const depthScale = 0.45 + rFrac * 0.55;
        const spikeScale = formBlend > .5
            ? (0.10 + def.spike * 0.85 + beat * 0.3 * Math.abs(Math.sin(ud.phase * 2 + t * 6))) * depthScale
            : 0.22 + Math.abs(idleZ) * .04;
        const motS = camActive ? Math.max(0, 1 - (Math.sqrt((ud.bx - motionCX) ** 2 + (ud.by - motionCY) ** 2) * 1.5)) * totalMotion * .4 : 0;
        m.scale.setScalar(spikeScale + motS);

        m.rotation.x += dt * (0.3 + def.spike * 3) * ud.speed * .9;
        m.rotation.y += dt * (0.3 + def.spike * 3) * ud.speed * .7;
        m.rotation.z += dt * (0.3 + def.spike * 3) * ud.speed * .4;

        if (formBlend > .5 && hasAudio) {
            const h = 0.55 - def.spike * 0.55;
            const newCol = new THREE.Color().setHSL(Math.max(0, h), 1, 0.35 + def.spike * 0.45);
            m.material.color.lerp(newCol, 0.15);
            m.material.emissive.lerp(newCol, 0.15);
            m.material.emissiveIntensity = Math.min(0.05 + def.spike * 1.5 + beat * .6, 1.5);
        } else {
            m.material.emissiveIntensity = Math.min(0.04 + Math.abs(idleZ) * .015 + beat * .5, 1.0);
        }
    }

    scene.rotation.z += beat * .006;
    scene.rotation.z *= .97;
    if (formBlend > .5) scene.rotation.y += dt * (0.12 + mid * .08);

    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
});

buildMeshes();
animate();