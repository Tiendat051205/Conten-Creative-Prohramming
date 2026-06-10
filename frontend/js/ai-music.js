/* AI MUSIC ENGINE */
let aiMusicCtx = null, aiScheduler = null, aiPlaying = false;
let aiNodes = [], aiGainMaster = null, aiAnalyserConnected = false;

function toggleAiPanel() {
    const p = document.getElementById('aiPanel');
    p.style.display = p.style.display === 'block' ? 'none' : 'block';
}

function setPrompt(txt) {
    document.getElementById('aiPrompt').value = txt;
}

async function generateMusic() {
    const prompt = document.getElementById('aiPrompt').value.trim();
    if (!prompt) return;
    const btn = document.getElementById('btnGenerate');
    const status = document.getElementById('aiStatus');
    btn.disabled = true;
    status.textContent = '✦ AI đang phân tích...';

    try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: 'claude-sonnet-4-20250514',
                max_tokens: 1000,
                system: `Bạn là một AI âm nhạc chuyên nghiệp. Người dùng mô tả nhạc họ muốn. 
Trả về ĐÚNG JSON (không có markdown, không giải thích), theo schema sau:
{
  "name": "tên ngắn của bản nhạc",
  "bpm": <số nguyên 50-180>,
  "key": <"C"|"D"|"E"|"F"|"G"|"A"|"B">,
  "mode": <"major"|"minor"|"dorian"|"phrygian">,
  "chords": [<mảng 4 phần tử, mỗi phần tử là mảng các số bán cung 0-24 tính từ root, tối đa 4 nốt>],
  "melody": [<mảng 16 nốt, mỗi nốt là {semi:<0-24>, dur:<0.25|0.5|1>, vel:<0.0-1.0>}>],
  "bass": [<mảng 8 nốt bán cung, ví dụ [0,0,7,0,5,5,7,0]>],
  "drums": {
    "kick":  [<mảng 16 boolean>],
    "snare": [<mảng 16 boolean>],
    "hihat": [<mảng 16 boolean>],
    "openhat":[<mảng 16 boolean>]
  },
  "timbre": {
    "bass_wave":   <"sine"|"sawtooth"|"square"|"triangle">,
    "chord_wave":  <"sine"|"sawtooth"|"square"|"triangle">,
    "melody_wave": <"sine"|"sawtooth"|"square"|"triangle">,
    "reverb": <0.0-1.0>,
    "bass_gain":   <0.0-1.0>,
    "chord_gain":  <0.0-1.0>,
    "melody_gain": <0.0-1.0>,
    "drum_gain":   <0.0-1.0>
  }
}
Chọn các tham số phù hợp với mô tả của người dùng. Trả về JSON thuần túy.`,
                messages: [{ role: 'user', content: prompt }]
            })
        });
        const data = await res.json();
        let raw = data.content.map(b => b.text || '').join('');
        raw = raw.replace(/```json|```/g, '').trim();
        const spec = JSON.parse(raw);
        status.textContent = '✦ Đang tổng hợp âm thanh...';
        await synthesizeAndPlay(spec, prompt);
        document.getElementById('aiPanel').style.display = 'none';
        document.getElementById('aiMusicName').textContent = spec.name || prompt.slice(0, 40);
        document.getElementById('aiMusicBar').style.display = 'flex';
        document.getElementById('btnAiMusic').classList.add('active-green');
        setStatus('✦ AI Music: ' + spec.name);
    } catch (e) {
        status.textContent = 'Lỗi: ' + e.message;
        console.error(e);
    }
    btn.disabled = false;
}

const ROOT_NOTES = { C: 261.63, D: 293.66, E: 329.63, F: 349.23, G: 392.00, A: 440.00, B: 493.88 };

function semiToHz(base, semi) {
    return base * Math.pow(2, semi / 12);
}

async function synthesizeAndPlay(spec, promptTxt) {
    stopAiMusic();
    initAudio();
    if (audioCtx.state === 'suspended') await audioCtx.resume();

    aiMusicCtx = audioCtx;
    aiGainMaster = aiMusicCtx.createGain();
    aiGainMaster.gain.value = 0.72;

    const reverbNode = await makeReverb(aiMusicCtx, spec.timbre.reverb || 0.3);
    const dryGain = aiMusicCtx.createGain();
    dryGain.gain.value = 1 - spec.timbre.reverb * 0.6;
    const wetGain = aiMusicCtx.createGain();
    wetGain.gain.value = spec.timbre.reverb * 0.6;
    reverbNode.connect(wetGain);
    dryGain.connect(aiGainMaster);
    wetGain.connect(aiGainMaster);

    if (!aiAnalyserConnected) {
        aiGainMaster.connect(analyser);
        aiAnalyserConnected = true;
    }
    aiGainMaster.connect(aiMusicCtx.destination);
    aiNodes = [aiGainMaster, reverbNode, dryGain, wetGain];
    aiPlaying = true;

    const root = ROOT_NOTES[spec.key] || 261.63;
    const secPerBeat = 60 / spec.bpm;
    const secPer16 = secPerBeat / 4;
    const loopLen = secPerBeat * 16;
    let startTime = aiMusicCtx.currentTime + 0.1;

    function scheduleLoop(loopStart) {
        if (!aiPlaying) return;

        const dk = spec.drums.kick, ds = spec.drums.snare, dh = spec.drums.hihat, do_ = spec.drums.openhat;
        const dg = spec.timbre.drum_gain || 0.7;
        for (let i = 0; i < 16; i++) {
            const t = loopStart + i * secPer16;
            if (dk[i]) scheduleDrum(t, 'kick', dg);
            if (ds[i]) scheduleDrum(t, 'snare', dg);
            if (dh[i]) scheduleDrum(t, 'hihat', dg * 0.5);
            if (do_[i]) scheduleDrum(t, 'openhat', dg * 0.6);
        }

        const bg = spec.timbre.bass_gain || 0.55;
        for (let i = 0; i < 8; i++) {
            const t = loopStart + i * secPer16 * 2;
            const hz = semiToHz(root / 2, spec.bass[i] || 0);
            scheduleOsc(t, secPer16 * 1.7, hz, spec.timbre.bass_wave || 'sawtooth', bg, dryGain, reverbNode);
        }

        const cg = spec.timbre.chord_gain || 0.18;
        for (let ci = 0; ci < 4; ci++) {
            const t = loopStart + ci * secPerBeat * 4;
            const chord = spec.chords[ci] || spec.chords[0];
            for (const semi of chord) {
                const hz = semiToHz(root, semi);
                scheduleOsc(t, secPerBeat * 3.7, hz, spec.timbre.chord_wave || 'triangle', cg, dryGain, reverbNode);
            }
        }

        const mg = spec.timbre.melody_gain || 0.35;
        let mt = loopStart;
        for (const note of spec.melody) {
            if (note.vel > 0.05) {
                const hz = semiToHz(root, note.semi);
                scheduleOsc(mt, secPer16 * 4 * (note.dur || 0.5) * 0.88, hz, spec.timbre.melody_wave || 'sine', mg * note.vel, dryGain, reverbNode);
            }
            mt += secPer16 * 4 * (note.dur || 0.5);
        }

        const nextLoop = loopStart + loopLen;
        const delay = (nextLoop - aiMusicCtx.currentTime) * 1000 - 200;
        aiScheduler = setTimeout(() => scheduleLoop(nextLoop), Math.max(delay, 50));
    }

    scheduleLoop(startTime);
}

function scheduleOsc(t, dur, freq, type, gain, dryOut, reverbIn) {
    if (!aiMusicCtx) return;
    const osc = aiMusicCtx.createOscillator();
    const g = aiMusicCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.setValueAtTime(gain, t + dur - 0.08);
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(g);
    g.connect(dryOut);
    g.connect(reverbIn);
    osc.start(t);
    osc.stop(t + dur + 0.01);
    aiNodes.push(osc, g);
}

function scheduleDrum(t, type, gain) {
    if (!aiMusicCtx) return;
    const g = aiMusicCtx.createGain();
    g.connect(aiGainMaster);
    if (type === 'kick') {
        const o = aiMusicCtx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
        g.gain.setValueAtTime(gain * 1.1, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        o.connect(g);
        o.start(t);
        o.stop(t + 0.25);
        aiNodes.push(o, g);
    } else if (type === 'snare') {
        const buf = aiMusicCtx.createBuffer(1, aiMusicCtx.sampleRate * 0.18, aiMusicCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.3));
        const src = aiMusicCtx.createBufferSource();
        src.buffer = buf;
        const f = aiMusicCtx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 2200;
        f.Q.value = 0.8;
        g.gain.setValueAtTime(gain * 0.65, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        src.connect(f);
        f.connect(g);
        src.start(t);
        aiNodes.push(src, f, g);
    } else if (type === 'hihat' || type === 'openhat') {
        const buf = aiMusicCtx.createBuffer(1, aiMusicCtx.sampleRate * 0.06, aiMusicCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * (type === 'openhat' ? 0.6 : 0.15)));
        const src = aiMusicCtx.createBufferSource();
        src.buffer = buf;
        const f = aiMusicCtx.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = 7000;
        g.gain.setValueAtTime(gain * 0.4, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + (type === 'openhat' ? 0.12 : 0.04));
        src.connect(f);
        f.connect(g);
        src.start(t);
        aiNodes.push(src, f, g);
    }
}

async function makeReverb(ctx, amount) {
    const len = ctx.sampleRate * (0.5 + amount * 2.5);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5 + amount * 2);
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    return conv;
}

function stopAiMusic() {
    aiPlaying = false;
    clearTimeout(aiScheduler);
    aiAnalyserConnected = false;
    try { aiNodes.forEach(n => { try { n.disconnect(); } catch (e) { } }); } catch (e) { }
    aiNodes = [];
    if (aiGainMaster) { try { aiGainMaster.disconnect(); } catch (e) { } aiGainMaster = null; }
    document.getElementById('aiMusicBar').style.display = 'none';
    document.getElementById('btnAiMusic').classList.remove('active-green');
}