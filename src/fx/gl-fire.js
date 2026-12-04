// Purple fire drawn by two small WebGL2 shaders: the gate mask and the burning scroll.
// Both stay idle (no animation frame) until there is something to draw.
import './fx.css';

const NOOP_MASK = { hover() {}, ignite() {}, reset() {} };
const NOOP_SCROLL = { update() {}, reset() {} };
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERT = `#version 300 es
in vec2 aPos;out vec2 vUv;
void main(){vUv=aPos*.5+.5;gl_Position=vec4(aPos,0.,1.);}`;

const COMMON = `#version 300 es
precision highp float;
in vec2 vUv;out vec4 o;
uniform vec2 uRes;uniform float uTime;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}
vec3 fireRamp(float t){
 t=clamp(t,0.,1.);
 vec3 c=mix(vec3(.06,.0,.14),vec3(.38,.06,.74),smoothstep(.0,.3,t));
 c=mix(c,vec3(.70,.26,1.),smoothstep(.28,.58,t));
 c=mix(c,vec3(1.,.56,.96),smoothstep(.55,.82,t));
 return mix(c,vec3(1.,.95,1.),smoothstep(.84,1.,t));
}
// A field of glowing points that rises through q-space; density = share of cells that hold a spark.
float sparks(vec2 q,float t,float density){
 float s=0.;
 for(int l=0;l<3;l++){
  float fl=float(l),sc=9.+fl*6.;
  vec2 g=q*sc;g.y-=t*(3.2+fl*1.3);g.x+=sin(g.y*.45+fl*2.1+t*.6)*.45;
  vec2 id=floor(g),f=fract(g)-.5;float h=hash(id+fl*13.7);
  if(h<density){
   vec2 c=(vec2(hash(id+2.3),hash(id+5.9))-.5)*.55;
   float tw=.55+.45*sin(t*(5.+h*30.)+h*60.);
   s+=smoothstep(.11,.0,length(f-c))*tw*(1.-fl*.22);
  }
 }
 return s;
}
`;

const MASK_FRAG = `${COMMON}
uniform sampler2D uMask;uniform vec4 uRect;uniform float uLevel,uBurst;
// Mask alpha, blurred by mip level; zero outside the image so clamped edge texels never streak.
float sil(vec2 p,float lod){vec2 m=(p-uRect.xy)/uRect.zw;
 float inside=smoothstep(-.03,0.,m.x)*smoothstep(1.03,1.,m.x)*smoothstep(-.03,0.,m.y)*smoothstep(1.03,1.,m.y);
 return textureLod(uMask,m,lod).a*inside;}
void main(){
 vec2 p=vUv;vec2 q=vec2(p.x*uRes.x/uRes.y,p.y);float t=uTime;
 float reach=uRect.w*(.08+.2*uLevel+.1*uBurst);
 float body=sil(p,0.);
 // Elongated noise that climbs: narrow in x, long in y, warped sideways so the tongues lick and curl.
 float warp=fbm(q*vec2(3.,1.5)-vec2(0.,t*1.1));
 float n=fbm(vec2(q.x*12.+warp*1.8,q.y*2.8-t*3.1));
 float fine=fbm(vec2(q.x*24.,q.y*9.-t*4.6));
 n=n*.8+fine*.25;
 // Fuel: a soft halo around the mask, lifted upwards, strongest at the edge and fading with height.
 float lift=reach*(.25+.5*warp);
 float fuel=max(sil(p-vec2(0.,lift*.4),3.6),sil(p-vec2(0.,lift),4.8)*.85);
 fuel=min(1.,fuel*(.65+.5*uLevel+.2*uBurst));
 float flame=smoothstep(.2,.92,n*1.45-(1.-fuel)*1.2)*(1.-body*.9);
 float rim=clamp(sil(p,3.)-body*.9,0.,1.)*1.1;
 float on=min(1.,uLevel*1.6);
 float sp=sparks(q,t,.16)*sil(p-vec2(0.,reach*.9),4.5)*1.6*smoothstep(.15,.8,uLevel)*(1.-body);
 float heat=(flame*(.55+.45*fuel+.15*uBurst)+rim*.45)*on+sp;
 vec3 col=fireRamp(heat);
 float a=clamp((smoothstep(0.,.55,flame)+rim*.55)*on+sp,0.,1.);
 a*=smoothstep(0.,.07,p.x)*smoothstep(1.,.93,p.x)*smoothstep(1.,.88,p.y)*smoothstep(0.,.04,p.y);
 o=vec4(col*a,a);
}`;

const SCROLL_FRAG = `${COMMON}
uniform vec4 uRect;uniform float uP,uLevel;
// Same uneven edge as burnClip() in core/burn.js, in paper space with y pointing up.
float edgeY(float x){
 float fi=clamp((1.-x)/.0625,0.,16.),i0=floor(fi),fr=fi-i0,amp=1.8*sin(3.14159265*uP);
 float a=(sin(i0*2.3)+1.)*amp*.5,b=(sin((i0+1.)*2.3)+1.)*amp*.5;
 return min(1.,uP+mix(a,b,fr)/100.);
}
void main(){
 vec2 p=vUv;vec2 q=vec2(p.x*uRes.x/uRes.y,p.y);float t=uTime;
 vec2 pp=(p-uRect.xy)/uRect.zw;
 float h=(pp.y-edgeY(clamp(pp.x,0.,1.)))*uRect.w;
 float inX=smoothstep(-.03,.06,pp.x)*smoothstep(1.03,.94,pp.x);
 // Tall, narrow tongues climbing from the burning edge over the paper that is still left.
 float warp=fbm(q*vec2(4.,2.)-vec2(0.,t*1.3));
 float n=fbm(vec2(q.x*15.+warp*2.,q.y*3.4-t*3.4))*.8+fbm(vec2(q.x*30.,q.y*10.-t*5.))*.25;
 float fh=uRect.w*(.2+.2*warp);
 float rise=clamp(h/fh,0.,2.);
 float flame=smoothstep(.15,.85,n*1.45-rise*1.05)*smoothstep(-.014,.001,h)*inX;
 float core=exp(-abs(h)/.006)*inX*(.6+.4*n);
 // Embers thrown upwards (two sizes) and ash drifting down from the edge.
 float lane=smoothstep(-.35,.05,pp.x)*smoothstep(1.35,.95,pp.x)*smoothstep(-.01,.012,h);
 float spk=(sparks(q*1.25,t*1.15,.42)*smoothstep(uRect.w*1.05,0.,h)+sparks(q*2.3+3.,t*1.5,.38)*.8*smoothstep(uRect.w*.6,0.,h))*lane*1.2;
 float ash=sparks(vec2(q.x,-q.y)*1.1+7.,t*.35,.14)*smoothstep(0.,-.015,h)*smoothstep(-uRect.w*.6,-.02,h)*inX;
 float paper=step(0.,pp.x)*step(pp.x,1.)*step(pp.y,1.);
 float charBand=smoothstep(uRect.w*.09,0.,h)*step(0.,h)*paper;
 float heat=(flame*(.5+.55*(1.-rise*.5))+core*1.1+spk*1.5)*uLevel;
 vec3 col=fireRamp(heat);
 float a=clamp((smoothstep(0.,.5,flame)+core+spk*1.4)*uLevel,0.,1.);
 float charA=charBand*.72*uLevel*(1.-a);
 float ashA=clamp(ash,0.,1.)*.75*uLevel;
 o=vec4(col*a+vec3(.05,.015,.03)*charA+vec3(.62,.32,.7)*ashA,clamp(a+charA+ashA,0.,1.));
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[fire] shader', gl.getShaderInfoLog(shader));
    return null;
  }
  return shader;
}

function createSurface(canvas, fragment, maxDpr) {
  let gl;
  try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); }
  catch { return null; }
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT), fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('[fire] link', gl.getProgramInfoLog(program)); return null; }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const cache = {}, u = name => (name in cache ? cache[name] : (cache[name] = gl.getUniformLocation(program, name)));
  return {
    gl, u,
    resize() {
      const dpr = Math.min(devicePixelRatio || 1, maxDpr);
      const w = Math.max(1, Math.round(canvas.offsetWidth * dpr)), h = Math.max(1, Math.round(canvas.offsetHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    },
    draw(time, set) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program); gl.bindVertexArray(vao);
      gl.uniform2f(u('uRes'), canvas.width, canvas.height); gl.uniform1f(u('uTime'), time);
      set(gl, u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    clear() { gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
  };
}

// Runs step(dt) every frame until it returns false.
function animator(step) {
  let raf = 0, last = 0;
  const tick = now => {
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    last = now;
    if (step(dt) === false) { raf = 0; last = 0; return; }
    raf = requestAnimationFrame(tick);
  };
  return { kick() { if (!raf) raf = requestAnimationFrame(tick); } };
}

const approach = (value, target, dt, up, down) => value + (target - value) * (1 - Math.exp(-dt * (target > value ? up : down)));

// Rect of `inner` inside `outer`, as uv in outer with y pointing up: [x, y, width, height].
function rectIn(outer, inner) {
  const w = outer.offsetWidth || 1, h = outer.offsetHeight || 1;
  const x = (inner.offsetLeft - outer.offsetLeft) / w, top = (inner.offsetTop - outer.offsetTop) / h, ih = inner.offsetHeight / h;
  return [x, 1 - top - ih, inner.offsetWidth / w, ih];
}

export function createMaskFire(wrap, src) {
  if (reducedMotion()) return NOOP_MASK;
  const img = wrap.querySelector('img');
  const canvas = document.createElement('canvas');
  canvas.className = 'mask-fire'; canvas.setAttribute('aria-hidden', 'true');
  wrap.prepend(canvas);
  const surface = createSurface(canvas, MASK_FRAG, 1.25);
  if (!surface || !img) { canvas.remove(); return NOOP_MASK; }
  const { gl } = surface;
  let ready = false, level = 0, target = 0, burst = 0, time = 0, rect = [0, 0, 1, 1];
  const texture = gl.createTexture();
  const source = new Image(); source.src = src;
  source.decode().then(() => {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    ready = true; loop.kick();
  }).catch(() => {});
  const measure = () => { surface.resize(); rect = rectIn(canvas, img); };
  new ResizeObserver(measure).observe(wrap);
  const loop = animator(dt => {
    if (!ready) return false;
    time += dt;
    level = approach(level, target, dt, 6, 2.4);
    burst *= Math.exp(-dt * 2.2);
    if (target === 0 && level < .004) { surface.clear(); level = 0; return false; }
    measure();
    surface.draw(time, (g, u) => {
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, texture); g.uniform1i(u('uMask'), 0);
      g.uniform4f(u('uRect'), ...rect); g.uniform1f(u('uLevel'), level); g.uniform1f(u('uBurst'), burst);
    });
  });
  return {
    hover(on) { target = on ? .6 : 0; loop.kick(); },
    ignite() { target = .95; burst = .6; loop.kick(); },
    reset() { target = 0; level = 0; burst = 0; surface.clear(); },
  };
}

export function createScrollFire(scroll) {
  if (reducedMotion()) return NOOP_SCROLL;
  const paper = scroll.querySelector('.scroll-paper');
  const canvas = document.createElement('canvas');
  canvas.className = 'scroll-fire'; canvas.setAttribute('aria-hidden', 'true');
  paper.after(canvas);
  const surface = createSurface(canvas, SCROLL_FRAG, 1.25);
  if (!surface) { canvas.remove(); return NOOP_SCROLL; }
  let level = 0, target = 0, progress = 0, time = 0, rect = [0, 0, 1, 1];
  const measure = () => { surface.resize(); rect = rectIn(canvas, paper); };
  new ResizeObserver(measure).observe(scroll);
  const loop = animator(dt => {
    time += dt;
    level = approach(level, target, dt, 5, 2);
    if (target === 0 && level < .004) { surface.clear(); level = 0; return false; }
    measure();
    surface.draw(time, (g, u) => {
      g.uniform4f(u('uRect'), ...rect); g.uniform1f(u('uP'), progress); g.uniform1f(u('uLevel'), level);
    });
  });
  return {
    update(p, burning) { progress = p; target = burning ? 1 : 0; if (burning || level) loop.kick(); },
    reset() { target = 0; level = 0; progress = 0; surface.clear(); },
  };
}
