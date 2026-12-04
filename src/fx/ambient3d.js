// 3D ambience shared by every scene: sakura petals and rising embers.
// Loaded lazily after the terminal, skipped with reduced motion or Save-Data, and paused in background tabs.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Shape, ShapeGeometry, InstancedMesh, InstancedBufferAttribute,
  ShaderMaterial, DoubleSide, AdditiveBlending, BufferGeometry, BufferAttribute, Points, Object3D,
} from 'three';
import './fx.css';

// How strongly each layer shows in each stage of the site (data-stage on <html>).
const STAGES = {
  terminal: { petals: 0, embers: .35 },
  protocols: { petals: 0, embers: .8 },
  'protocol-loading': { petals: 0, embers: 1 },
  discord: { petals: 1, embers: .65 },
  'protocol-world': { petals: 1, embers: .7 },
  cinema: { petals: 1, embers: .65 },
};
const FALLBACK = { petals: .6, embers: .5 };

function petalGeometry() {
  const s = new Shape();
  s.moveTo(0, -.5);
  s.bezierCurveTo(.42, -.32, .5, .18, .22, .48);
  s.lineTo(0, .34);
  s.lineTo(-.22, .48);
  s.bezierCurveTo(-.5, .18, -.42, -.32, 0, -.5);
  const g = new ShapeGeometry(s, 10);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i) + .5;
    pos.setZ(i, .34 * x * x + .14 * y * y - .08); // cupped and slightly curled, like a real petal
  }
  g.computeVertexNormals();
  return g;
}

const rand = (a, b) => a + Math.random() * (b - a);

export function startAmbient3d({ prefs } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'ambient3d'; canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try { renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' }); }
  catch { return null; }
  document.body.append(canvas);
  const small = matchMedia('(max-width: 700px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5));
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, .1, 60);
  camera.position.set(0, 0, 6);
  const tanHalf = Math.tan((camera.fov * Math.PI / 180) / 2);
  const halfAt = z => tanHalf * (camera.position.z - z); // visible half height at depth z

  // Petals: instanced, tumbling in 3D, lit by how much they face the camera.
  const PETALS = small ? 34 : 70;
  const petalGeo = petalGeometry();
  const tint = new Float32Array(PETALS * 3);
  for (let i = 0; i < PETALS; i++) { const w = rand(.85, 1.08); tint.set([w, rand(.82, 1), rand(.9, 1.05)], i * 3); }
  petalGeo.setAttribute('aTint', new InstancedBufferAttribute(tint, 3));
  const petalMat = new ShaderMaterial({
    uniforms: { uAlpha: { value: 0 } },
    vertexShader: `attribute vec3 aTint;varying vec3 vTint;varying float vY,vFacing,vDepth;
      void main(){vec4 mv=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);
       vec3 n=normalize(mat3(viewMatrix)*mat3(modelMatrix)*mat3(instanceMatrix)*normal);
       vFacing=abs(n.z);vY=position.y;vTint=aTint;vDepth=-mv.z;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uAlpha;varying vec3 vTint;varying float vY,vFacing,vDepth;
      void main(){vec3 base=mix(vec3(1.,.58,.84),vec3(1.,.92,.97),smoothstep(-.5,.42,vY))*vTint;
       vec3 col=base*(.72+.38*vFacing)+vec3(.45,.12,.6)*(1.-vFacing);
       float a=uAlpha*(.72+.28*vFacing)*(.45+.55*smoothstep(17.,6.,vDepth));
       gl_FragColor=vec4(col*a,a);}`,
    transparent: true, depthWrite: false, side: DoubleSide, premultipliedAlpha: true,
  });
  const petals = new InstancedMesh(petalGeo, petalMat, PETALS);
  petals.frustumCulled = false;
  const petal = Array.from({ length: PETALS }, () => ({}));
  const spawnPetal = (p, anywhere) => {
    p.z = rand(-8, 1.2);
    const hh = halfAt(p.z) + .8, hw = hh * camera.aspect + .8;
    p.x = rand(-hw, hw); p.y = anywhere ? rand(-hh, hh) : hh + rand(0, 1.5); p.floor = -hh;
    p.fall = rand(.35, .85); p.drift = rand(.05, .35); p.sway = rand(.3, .9); p.swayF = rand(.4, 1.1);
    p.phase = rand(0, Math.PI * 2); p.rx = rand(0, 6.3); p.ry = rand(0, 6.3); p.rz = rand(0, 6.3);
    p.sx = rand(-1.6, 1.6); p.sy = rand(-1.2, 1.2); p.sz = rand(-.8, .8); p.scale = rand(.18, .34);
  };

  // Embers: animated entirely on the GPU.
  const EMBERS = small ? 130 : 280, BOX = 6.5;
  const emberPos = new Float32Array(EMBERS * 3), emberRand = new Float32Array(EMBERS * 4);
  for (let i = 0; i < EMBERS; i++) {
    const z = rand(-7, 2), hw = halfAt(z) * 2.2;
    emberPos.set([rand(-hw, hw), rand(-BOX, BOX), z], i * 3);
    emberRand.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  const emberGeo = new BufferGeometry();
  emberGeo.setAttribute('position', new BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('aRand', new BufferAttribute(emberRand, 4));
  const emberMat = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uPixel: { value: renderer.getPixelRatio() }, uBox: { value: BOX } },
    vertexShader: `uniform float uTime,uPixel,uBox;attribute vec4 aRand;varying float vHeat,vAlpha;
      void main(){vec3 p=position;float span=uBox*2.;
       p.y=mod(position.y+uTime*(.25+aRand.x*.6)+uBox,span)-uBox;float life=(p.y+uBox)/span;
       p.x+=sin(uTime*(.6+aRand.y)+aRand.z*6.28)*.35+sin(p.y*1.3+aRand.w*6.)*.25;
       p.z+=cos(uTime*(.5+aRand.z)+aRand.y*6.28)*.25;
       vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
       gl_PointSize=(1.6+aRand.w*3.6)*uPixel*(9./-mv.z);vHeat=aRand.y;
       vAlpha=smoothstep(0.,.12,life)*smoothstep(1.,.55,life)*(.55+.45*sin(uTime*(3.+aRand.x*6.)+aRand.z*20.));}`,
    fragmentShader: `uniform float uAlpha;varying float vHeat,vAlpha;
      void main(){float d=length(gl_PointCoord-.5);float glow=smoothstep(.5,0.,d),core=smoothstep(.17,0.,d);
       vec3 col=mix(vec3(.62,.3,1.),vec3(1.,.45,.85),vHeat);col=mix(col,vec3(1.,.95,1.),core*.8);
       float a=(glow*.8+core*1.3)*vAlpha*uAlpha;gl_FragColor=vec4(col*a,a);}`,
    transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true,
  });
  const embers = new Points(emberGeo, emberMat);
  embers.frustumCulled = false;

  scene.add(embers, petals);

  const dummy = new Object3D();
  const levels = { petals: 0, embers: 0 };
  const pointer = { x: 0, y: 0 };
  addEventListener('pointermove', e => { pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.updateProjectionMatrix();
    emberMat.uniforms.uPixel.value = renderer.getPixelRatio();
  }
  resize();
  addEventListener('resize', resize);
  petal.forEach(p => spawnPetal(p, true));

  let raf = 0, last = 0, time = 0, frames = 0, slowFrames = 0, downgraded = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const speed = Number(prefs?.speed) || 1;
    time += dt * speed;
    const want = STAGES[document.documentElement.dataset.stage] || FALLBACK;
    for (const k in levels) levels[k] += (want[k] - levels[k]) * (1 - Math.exp(-dt * 1.4));

    petalMat.uniforms.uAlpha.value = levels.petals;
    petals.visible = levels.petals > .01;
    if (petals.visible) {
      for (let i = 0; i < petals.count; i++) {
        const p = petal[i];
        p.y -= p.fall * dt * speed;
        p.x += (p.drift + Math.sin(time * p.swayF + p.phase) * p.sway) * dt * speed;
        if (p.y < p.floor - 1) spawnPetal(p, false);
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx + time * p.sx, p.ry + time * p.sy + Math.sin(time * 2 + p.phase) * .5, p.rz + time * p.sz);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        petals.setMatrixAt(i, dummy.matrix);
      }
      petals.instanceMatrix.needsUpdate = true;
    }

    emberMat.uniforms.uTime.value = time;
    emberMat.uniforms.uAlpha.value = levels.embers;
    embers.visible = levels.embers > .01;


    camera.position.x += (pointer.x * .45 - camera.position.x) * (1 - Math.exp(-dt * 2));
    camera.position.y += (-pointer.y * .3 - camera.position.y) * (1 - Math.exp(-dt * 2));
    camera.lookAt(0, 0, -2);

    // Halve the work once if the device cannot keep ~40 fps.
    frames++; if (dt > .026) slowFrames++;
    if (frames === 120) {
      if (slowFrames > 60 && !downgraded) {
        downgraded = true;
        renderer.setPixelRatio(1); resize();
        petals.count = Math.floor(PETALS / 2);
        emberGeo.setDrawRange(0, Math.floor(EMBERS / 2));
      }
      frames = slowFrames = 0;
    }
    renderer.render(scene, camera);
  }
  const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop(); canvas.remove(); });
  start();
  requestAnimationFrame(() => canvas.classList.add('is-on'));
  return { stop };
}
