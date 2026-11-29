import * as THREE from 'three';

// Actual transparent Roblox portrait, with spring-driven particles sampled from
// its pixels. Undisturbed areas stay a full-resolution image, not a point cloud.
export function mountAvatar(container, options = {}) {
  const mobile = matchMedia('(max-width: 760px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let dispose;
  const render = () => {
    dispose?.();
    dispose = mountAvatarView(container, { ...options, staticPortrait: mobile.matches });
  };
  render();
  mobile.addEventListener('change', render);
  reduced.addEventListener('change', render);
  return () => { mobile.removeEventListener('change', render); reduced.removeEventListener('change', render); dispose?.(); };
}

function mountAvatarView(container, { onReady, staticPortrait = false } = {}) {
  const src = `${import.meta.env.BASE_URL}assets/avatar/portrait.png`;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const events = new AbortController();
  const shell = document.createElement('div');
  shell.className = `portrait-avatar${staticPortrait ? ' portrait-avatar--static' : ''}`;
  shell.dataset.effect = staticPortrait || reduced ? 'original-portrait' : 'portrait-particles';
  shell.innerHTML = `<div class="portrait-surface"><img class="portrait-fallback" src="${src}" alt="DaederTot's Roblox avatar: white hair, black cat hat, and floating puppet hands" draggable="false"></div>${staticPortrait ? '' : `<div class="portrait-bottom"><span class="portrait-hint">${reduced ? 'DAEDERTOTT / ROBLOX' : 'MOVE OVER ME'}</span></div>`}`;
  const style = document.createElement('style');
  style.textContent = `.portrait-avatar{position:relative;width:100%;height:100%;min-height:360px;isolation:isolate}.portrait-surface{position:absolute;inset:0 0 32px;touch-action:pan-y}.portrait-fallback{display:block;width:100%;height:100%;object-fit:contain;user-select:none;pointer-events:none;transition:opacity .15s}.portrait-surface canvas{position:absolute;inset:0;display:block;width:100%;height:100%;cursor:crosshair;touch-action:pan-y}.portrait-bottom{position:absolute;bottom:10px;left:50%;transform:translateX(-50%);white-space:nowrap}.portrait-hint{font-size:10px;letter-spacing:2px;color:#a9a1b6}.portrait-hint:before{content:'';display:inline-block;width:17px;height:1px;vertical-align:middle;background:#b99aff;margin-right:10px}`;
  shell.append(style); container.append(shell);
  const surface = shell.querySelector('.portrait-surface');
  const fallback = shell.querySelector('.portrait-fallback');
  let alive = true, frame = 0, ro, io, renderer, resources = [];
  const cleanup = () => { alive = false; events.abort(); cancelAnimationFrame(frame); ro?.disconnect(); io?.disconnect(); resources.forEach(r => r.dispose()); renderer?.dispose(); shell.remove(); };
  if (reduced || staticPortrait) { onReady?.({ type: 'original-portrait', reducedMotion: reduced }); return cleanup; }
  const img = new Image();
  img.onload = () => {
    if (!alive) return;
    try { setup(img); }
    catch (error) {
      console.warn('Portrait effect unavailable; showing original avatar.', error);
      renderer?.domElement.remove(); fallback.style.opacity = '1';
      shell.querySelector('.portrait-hint').textContent = 'DAEDERTOTT / ROBLOX';
      onReady?.({ type: 'original-portrait' });
    }
  };
  img.onerror = () => { if (alive) shell.querySelector('.portrait-hint').textContent = 'DAEDERTOTT / ROBLOX'; };
  img.src = src;

  function setup(image) {
    const imageWidth = image.naturalWidth, imageHeight = image.naturalHeight, step = 3;
    const gridW = Math.ceil(imageWidth / step), gridH = Math.ceil(imageHeight / step);
    const sampling = document.createElement('canvas'); sampling.width = imageWidth; sampling.height = imageHeight;
    const ctx = sampling.getContext('2d', { willReadFrequently: true }); ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, imageWidth, imageHeight).data;
    const bases = [], colors = [], alphas = [], cells = [], seeds = [];
    const linear = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
    for (let gy = 0; gy < gridH; gy++) for (let gx = 0; gx < gridW; gx++) {
      const x = Math.min(imageWidth - 1, gx * step + step / 2), y = Math.min(imageHeight - 1, gy * step + step / 2);
      const p = (Math.floor(y) * imageWidth + Math.floor(x)) * 4;
      if (pixels[p + 3] < 24) continue;
      bases.push(x - imageWidth / 2, imageHeight / 2 - y, 1);
      colors.push(linear(pixels[p]), linear(pixels[p + 1]), linear(pixels[p + 2]));
      alphas.push(pixels[p + 3] / 255); cells.push((gridH - 1 - gy) * gridW + gx);
      seeds.push(Math.random() * Math.PI * 2, .65 + Math.random() * .7);
    }
    const count = cells.length; shell.dataset.particles = String(count);
    const base = new Float32Array(bases), position = new Float32Array(bases);
    const velocity = new Float32Array(count * 2), energy = new Float32Array(count), pointAlpha = new Float32Array(count);
    const flow = new Float32Array(count * 2);
    const maskBytes = new Uint8Array(gridW * gridH);
    const mask = new THREE.DataTexture(maskBytes, gridW, gridH, THREE.RedFormat, THREE.UnsignedByteType);
    mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.generateMipmaps = false; mask.needsUpdate = true;
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace; texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.generateMipmaps = false; texture.needsUpdate = true;
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.setClearColor(0, 0); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute('aria-hidden', 'true'); surface.append(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-360, 360, 360, -360, .1, 20); camera.position.z = 10;
    const planeGeometry = new THREE.PlaneGeometry(imageWidth, imageHeight);
    const planeMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPortrait: { value: texture }, uMask: { value: mask } },
      vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D uPortrait;uniform sampler2D uMask;varying vec2 vUv;void main(){vec4 c=texture2D(uPortrait,vUv);float m=texture2D(uMask,vUv).r;gl_FragColor=vec4(c.rgb,c.a*(1.-smoothstep(.02,.8,m)));\n#include <colorspace_fragment>\n}`,
    });
    scene.add(new THREE.Mesh(planeGeometry, planeMaterial));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aOpacity', new THREE.BufferAttribute(pointAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aFlow', new THREE.BufferAttribute(flow, 2).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds.filter((_, i) => i % 2 === 0), 1));
    const material = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, vertexColors: true, uniforms: { uSize: { value: 3 }, uTime: { value: 0 } },
      vertexShader: `attribute float aOpacity;attribute vec2 aFlow;attribute float aSeed;uniform float uSize;varying vec3 vColor;varying float vOpacity;varying vec2 vFlow;varying float vSpeed;varying float vSeed;void main(){vColor=color;vOpacity=aOpacity;vSpeed=min(length(aFlow)*.15,1.);vFlow=length(aFlow)>.01?normalize(aFlow):vec2(1.,0.);vSeed=aSeed;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=uSize*(1.+vSpeed*2.1);}`,
      fragmentShader: `uniform float uTime;varying vec3 vColor;varying float vOpacity;varying vec2 vFlow;varying float vSpeed;varying float vSeed;void main(){if(vOpacity<.005)discard;vec2 p=gl_PointCoord-.5;vec2 axis=vec2(vFlow.x,-vFlow.y);float along=dot(p,axis);float across=dot(p,vec2(-axis.y,axis.x));float width=mix(.46,.105,vSpeed);float shape=length(vec2(along/.48,across/width));if(shape>1.)discard;float edge=1.-smoothstep(.35,1.,shape);float rare=step(5.95,vSeed);float glint=pow(max(0.,sin(uTime*4.2+vSeed*7.)),8.)*vSpeed;vec3 accent=mix(vec3(.55,.36,.88),vec3(.69,1.,.21),rare);vec3 c=mix(vColor,accent,.07+glint*.42)+vec3(glint*.16);gl_FragColor=vec4(c,edge*min(1.,vOpacity));\n#include <colorspace_fragment>\n}`,
    });
    const cloud = new THREE.Points(geometry, material); cloud.frustumCulled = false; cloud.renderOrder = 2; scene.add(cloud);
    // A sparse second layer leaves short, tapered ribbons behind the actual
    // portrait fragments. It shares their motion rather than adding a new loop.
    const trailStride = 6, trailCount = Math.ceil(count / trailStride);
    const trailPositions = new Float32Array(trailCount * 12);
    const trailOpacity = new Float32Array(trailCount * 4);
    const trailColors = new Float32Array(trailCount * 12);
    const trailHistory = new Float32Array(trailCount * 4);
    for (let t = 0; t < trailCount; t++) {
      const i = t * trailStride, p = i * 3, h = t * 4;
      trailHistory[h] = trailHistory[h + 2] = base[p];
      trailHistory[h + 1] = trailHistory[h + 3] = base[p + 1];
      const accent = seeds[i * 2] > 5.95 ? [.69, 1, .21] : [.55, .36, .88];
      for (let vertex = 0; vertex < 4; vertex++) for (let c = 0; c < 3; c++) {
        trailColors[t * 12 + vertex * 3 + c] = colors[p + c] * .35 + accent[c] * .65;
      }
    }
    const trailGeometry = new THREE.BufferGeometry();
    trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeometry.setAttribute('aOpacity', new THREE.BufferAttribute(trailOpacity, 1).setUsage(THREE.DynamicDrawUsage));
    trailGeometry.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));
    const trailMaterial = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aOpacity;varying float vOpacity;varying vec3 vColor;void main(){vOpacity=aOpacity;vColor=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying float vOpacity;varying vec3 vColor;void main(){if(vOpacity<.003)discard;gl_FragColor=vec4(vColor,vOpacity);\n#include <colorspace_fragment>\n}`,
    });
    const trails = new THREE.LineSegments(trailGeometry, trailMaterial);
    trails.frustumCulled = false; trails.renderOrder = 1; scene.add(trails);
    resources = [texture, mask, planeGeometry, planeMaterial, geometry, material, trailGeometry, trailMaterial];
    let cssScale = 1, visible = true, lastTime = 0, touchUntil = 0;
    const pointer = { x: 9000, y: 9000, active: false, vx: 0, vy: 0, touch: false, spin: 1 };
    // Demand-driven rendering sleeps once the image has reformed.
    function wake() { if (alive && visible && !document.hidden && !frame) frame = requestAnimationFrame(animate); }
    const resize = () => {
      const w = surface.clientWidth, h = surface.clientHeight; if (!w || !h) return;
      cssScale = Math.min(w / imageWidth, h / imageHeight) * .98;
      renderer.setSize(w, h, false);
      camera.left = -w / cssScale / 2; camera.right = w / cssScale / 2; camera.top = h / cssScale / 2; camera.bottom = -h / cssScale / 2;
      camera.updateProjectionMatrix(); material.uniforms.uSize.value = step * cssScale * renderer.getPixelRatio() * 1.1;
      renderer.render(scene, camera); wake();
    };
    ro = new ResizeObserver(resize); ro.observe(surface); resize();
    io = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; lastTime = 0; if (visible) wake(); }); io.observe(shell);
    document.addEventListener('visibilitychange', () => { lastTime = 0; if (!document.hidden) wake(); }, { signal: events.signal });
    const move = event => {
      const rect = surface.getBoundingClientRect();
      const x = (event.clientX - rect.left - rect.width / 2) / cssScale, y = -(event.clientY - rect.top - rect.height / 2) / cssScale;
      pointer.vx = pointer.active ? THREE.MathUtils.clamp(x - pointer.x, -25, 25) : 0;
      pointer.vy = pointer.active ? THREE.MathUtils.clamp(y - pointer.y, -25, 25) : 0;
      pointer.x = x; pointer.y = y; pointer.active = true; pointer.touch = event.pointerType === 'touch';
      if (Math.abs(pointer.vx) > 1.5) pointer.spin += (Math.sign(pointer.vx) - pointer.spin) * .3;
      if (event.pointerType === 'touch') touchUntil = performance.now() + 380;
      wake();
    };
    surface.addEventListener('pointermove', move, { signal: events.signal, passive: true });
    surface.addEventListener('pointerdown', move, { signal: events.signal, passive: true });
    surface.addEventListener('pointerleave', () => { pointer.active = false; wake(); }, { signal: events.signal });
    surface.addEventListener('pointerup', event => { if (event.pointerType !== 'mouse') touchUntil = performance.now() + 240; }, { signal: events.signal });
    surface.addEventListener('pointercancel', () => { pointer.active = false; touchUntil = 0; wake(); }, { signal: events.signal });
    // Scroll parallax changes the portrait's screen position without a pointer move.
    // Re-form the brush until the pointer moves again instead of leaving it behind.
    window.addEventListener('scroll', () => {
      if (!pointer.active) return;
      pointer.active = false; pointer.vx = pointer.vy = 0; touchUntil = 0; wake();
    }, { signal: events.signal, passive: true });
    function animate(time) {
      frame = 0;
      if (!alive) return;
      if (!visible || document.hidden) { lastTime = 0; return; }
      const dt = lastTime ? Math.min((time - lastTime) / 16.667, 2) : 1; lastTime = time;
      if (touchUntil && time > touchUntil) { pointer.active = false; touchUntil = 0; }
      const radius = pointer.touch ? 41 : 36, r2 = radius * radius, drag = Math.pow(.86, dt);
      let maxEnergy = 0, affected = 0, moving = false;
      for (let i = 0; i < count; i++) {
        const p = i * 3, v = i * 2, bx = base[p], by = base[p + 1];
        let x = position[p], y = position[p + 1], vx = velocity[v], vy = velocity[v + 1];
        let brushed = false;
        if (pointer.active) {
          // Gate by the source pixel, so the vortex never recruits pixels beyond
          // the precise little brush area as scattered fragments move outward.
          const sourceX = bx - pointer.x, sourceY = by - pointer.y;
          const sourceD2 = sourceX * sourceX + sourceY * sourceY;
          if (sourceD2 < r2) {
            affected++; brushed = true;
            const dx = x - pointer.x, dy = y - pointer.y, d = Math.hypot(dx, dy);
            const nx = d > .1 ? dx / d : Math.cos(seeds[v]);
            const ny = d > .1 ? dy / d : Math.sin(seeds[v]);
            const envelope = Math.pow(1 - sourceD2 / r2, 1.5);
            const wave = Math.sin(time * .0035 + sourceX * .075 - sourceY * .055);
            const radial = 1.65 + wave * .4;
            const curl = (2.6 + .65 * Math.cos(time * .0028 + Math.sqrt(sourceD2) * .14)) * pointer.spin;
            vx += (nx * radial - ny * curl + pointer.vx * .12) * envelope * dt;
            vy += (ny * radial + nx * curl + pointer.vy * .12 + wave * .45) * envelope * dt;
          }
        }
        const spring = brushed ? .019 : .03;
        vx += (bx - x) * spring * dt; vy += (by - y) * spring * dt; vx *= drag; vy *= drag; x += vx * dt; y += vy * dt;
        if (Math.abs(bx - x) + Math.abs(by - y) + Math.abs(vx) + Math.abs(vy) < .025) { x = bx; y = by; vx = vy = 0; }
        const nextEnergy = Math.min(1, Math.hypot(x - bx, y - by) / 13);
        energy[i] += (nextEnergy - energy[i]) * Math.min(1, .36 * dt); if (energy[i] < .002) energy[i] = 0;
        maxEnergy = Math.max(maxEnergy, energy[i]);
        if (x !== bx || y !== by || energy[i] > 0) moving = true;
        position[p] = x; position[p + 1] = y; velocity[v] = vx; velocity[v + 1] = vy;
        flow[v] = vx; flow[v + 1] = vy;
        pointAlpha[i] = Math.min(1, energy[i] * 1.55) * alphas[i]; maskBytes[cells[i]] = Math.round(energy[i] * 255);
      }
      const follow = 1 - Math.pow(.55, dt), tail = 1 - Math.pow(.76, dt);
      for (let t = 0; t < trailCount; t++) {
        const i = t * trailStride, p = i * 3, h = t * 4, o = t * 12;
        const x = position[p], y = position[p + 1];
        trailHistory[h] += (x - trailHistory[h]) * follow;
        trailHistory[h + 1] += (y - trailHistory[h + 1]) * follow;
        trailHistory[h + 2] += (trailHistory[h] - trailHistory[h + 2]) * tail;
        trailHistory[h + 3] += (trailHistory[h + 1] - trailHistory[h + 3]) * tail;
        trailPositions[o] = x; trailPositions[o + 1] = y; trailPositions[o + 2] = 1;
        trailPositions[o + 3] = trailPositions[o + 6] = trailHistory[h];
        trailPositions[o + 4] = trailPositions[o + 7] = trailHistory[h + 1];
        trailPositions[o + 5] = trailPositions[o + 8] = 1;
        trailPositions[o + 9] = trailHistory[h + 2]; trailPositions[o + 10] = trailHistory[h + 3]; trailPositions[o + 11] = 1;
        const strength = energy[i] * alphas[i] * Math.min(1, Math.hypot(flow[i * 2], flow[i * 2 + 1]) * .4);
        trailOpacity[h] = strength * .7;
        trailOpacity[h + 1] = trailOpacity[h + 2] = strength * .26;
        trailOpacity[h + 3] = 0;
      }
      pointer.vx *= .8; pointer.vy *= .8;
      shell.dataset.state = maxEnergy > .02 ? 'scattering' : 'settled';
      geometry.attributes.position.needsUpdate = true; geometry.attributes.aOpacity.needsUpdate = true; geometry.attributes.aFlow.needsUpdate = true; mask.needsUpdate = true;
      trailGeometry.attributes.position.needsUpdate = true; trailGeometry.attributes.aOpacity.needsUpdate = true;
      material.uniforms.uTime.value = time * .001;
      renderer.render(scene, camera);
      if (affected || moving) wake(); else lastTime = 0;
    }
    renderer.render(scene, camera); wake(); fallback.style.opacity = '0'; shell.dataset.state = 'settled';
    onReady?.({ type: 'portrait-particles', particleCount: count });
  }
  return cleanup;
}
