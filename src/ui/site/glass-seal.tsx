"use client";
import { useEffect, useRef, useState } from "react";
import { Seal } from "@/ui/kit/seal";
import { cn } from "@/ui/lib/format";

/**
 * The seal as a real object: a thick glass coin, engraved like a banknote and cut in two along a wavy line.
 * Drawn by one fragment shader, so the page needs no 3D library. Without WebGL2 the flat seal is shown.
 */
export type SealLook = "idle" | "joined" | "waiting" | "held" | "stolen";

/** gap between the halves, light in each half, and how red or green the glass is */
const LOOK: Record<SealLook, [gap: number, left: number, right: number, red: number, green: number]> = {
  idle: [0.1, 1, 0.85, 0, 0], joined: [0, 1, 1, 0, 0], waiting: [0.13, 1, 0.12, 0, 0], held: [0.24, 0.55, 0.08, 0, 1], stolen: [0, 1, 1, 1, 0],
};

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes, uTilt; uniform float uTime, uGap, uL, uR, uRed, uGreen;
out vec4 o;
const float H = .12;
mat3 rx(float a){ float c=cos(a), s=sin(a); return mat3(1.,0.,0., 0.,c,-s, 0.,s,c); }
mat3 ry(float a){ float c=cos(a), s=sin(a); return mat3(c,0.,s, 0.,1.,0., -s,0.,c); }
mat3 rz(float a){ float c=cos(a), s=sin(a); return mat3(c,-s,0., s,c,0., 0.,0.,1.); }
float coin(vec3 p){ vec2 d = abs(vec2(length(p.xy), p.z)) - vec2(1.-.045, H-.045); return min(max(d.x,d.y),0.) + length(max(d,0.)) - .045; }
float cut(vec3 p){ return p.x + .1*sin(p.y*6.2 + .4); }
vec3 toL(vec3 p){ return rz(uGap*.22) * (p + vec3(uGap, -uGap*.25, -uGap*.35)); }
vec3 toR(vec3 p){ return rz(-uGap*.22) * (p - vec3(uGap, -uGap*.25, -uGap*.35)); }
float smax(float a, float b, float k){ float h = max(k-abs(a-b),0.)/k; return max(a,b) + h*h*k*.25; }
vec2 map(vec3 p){
  vec3 l = toL(p), r = toR(p);
  float a = smax(coin(l), cut(l)*.82+.006, .03), b = smax(coin(r), -cut(r)*.82+.006, .03);
  return a < b ? vec2(a, 0.) : vec2(b, 1.);
}
vec3 nor(vec3 p){ vec2 e = vec2(.0025,-.0025); return normalize(e.xyy*map(p+e.xyy).x + e.yyx*map(p+e.yyx).x + e.yxy*map(p+e.yxy).x + e.xxx*map(p+e.xxx).x); }
float ln(float w, float px){ float f = abs(fract(w)-.5), k = px*1.4; return (1.-smoothstep(.035, .075+k, f)) * clamp(1.3-k*1.6, .25, 1.); }
/* Woven rings, the way banknotes are engraved. px is the width of a pixel on the coin. */
float weave(vec2 p, float px){
  float r = length(p), a = atan(p.y, p.x), v = 0.;
  float outer = smoothstep(.605,.615,r)*(1.-smoothstep(.915,.925,r)), inner = smoothstep(.335,.345,r)*(1.-smoothstep(.565,.575,r));
  float s = .75*sin(a*22.), t = 1.15*sin(a*14.);
  v += outer * max(ln(r*21.+s, px*30.), ln(r*21.-s, px*30.));
  v += inner * max(ln(r*19.+t, px*30.), ln(r*19.-t, px*30.));
  v += outer * .35 * ln(a*11.459 + r*6., px*14./max(r,.2));
  for (int i=0;i<4;i++){ float q = i==0?.59: i==1?.94: i==2?.32:.355; v += (1.-smoothstep(.004,.007+px*1.2,abs(r-q)))*.9; }
  return min(v, 1.);
}
float seg(vec2 p, vec2 a, vec2 b){ vec2 q=p-a, d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
float tick(vec2 p){ return min(seg(p, vec2(-.14,-.005), vec2(-.035,-.115)), seg(p, vec2(-.035,-.115), vec2(.155,.12))); }
/* The room around it: two soft boxes and a floor glow. */
vec3 room(vec3 d){
  float key = smoothstep(.55,.95, d.y*.75+d.x*-.35+d.z*.25), strip = smoothstep(.06,.0, abs(d.x-.45-.25*d.y))*smoothstep(-.4,.5,d.y);
  return vec3(.95,.98,1.)*key*1.1 + vec3(.55,.75,1.)*strip*1.3 + vec3(.05,.08,.14)*(.6-.4*d.y);
}
/* One color for each party: the mailbox half is blue, the phone half is teal. */
const vec3 BLUE = vec3(.46,.62,1.), TEAL = vec3(.24,.86,.70);
vec3 foil(float t){ return .56 + .44*cos(6.2832*(vec3(.02,.30,.58)+t)); }
void main(){
  vec2 uv = (gl_FragCoord.xy*2.-uRes)/min(uRes.x,uRes.y);
  mat3 R = rx(-.42 + uTilt.y + .05*sin(uTime*.5)) * ry(.38 + uTilt.x + .09*sin(uTime*.37));
  vec3 ro = R*vec3(0.,0.,4.6), rd = R*normalize(vec3(uv*.292, -1.));
  float t = 3.2, near = 9.; vec2 m = vec2(1.,0.); bool hit = false;
  for (int i=0;i<56;i++){ m = map(ro+rd*t); near = min(near, m.x); if (m.x < .0012){ hit = true; break; } t += m.x*.9; if (t > 6.4) break; }
  vec3 tint = mix(mix(vec3(1.), vec3(1.,.36,.24), uRed), vec3(.35,1.,.72), uGreen*.75);
  float px = 4.6*.292*2./min(uRes.x,uRes.y);
  vec3 col = vec3(0.); float al = 0.;
  if (hit) {
    vec3 p = ro+rd*t, n = nor(p); bool left = m.y < .5;
    vec3 q = left ? toL(p) : toR(p), ln3 = left ? rz(uGap*.22)*n : rz(-uGap*.22)*n, ld = left ? rz(uGap*.22)*rd : rz(-uGap*.22)*rd;
    float lit = left ? uL : uR, fr = pow(1.-max(dot(-rd,n),0.), 4.);
    float face = smoothstep(.8,.97,abs(ln3.z));
    /* Look through the glass at the engraving on the far side, a little apart for each color. */
    vec3 back = vec3(0.);
    for (int k=0;k<3;k++){ vec3 g = refract(ld, ln3, 1./(1.44+.035*float(k))); float s = (H*sign(g.z)-q.z)/g.z; vec2 b = q.xy+g.xy*s; back[k] = weave(mat2(.996,.09,-.09,.996)*b, px) * step(length(b), .97); }
    float front = weave(q.xy, px)*face;
    vec3 fo = foil(length(q.xy)*.55 + atan(q.y,q.x)*.159 + dot(reflect(rd,n), vec3(.35,.5,.2)) + uTime*.025);
    fo = mix(left ? BLUE : TEAL, fo, .2 + .3*fr);
    fo = mix(fo, tint, max(uRed, uGreen*.7));
    vec3 env = room(reflect(rd,n));
    col  = (vec3(.018,.026,.045) + (left ? BLUE : TEAL)*.035*lit)*(1.+.6*env.y);
    col += fo*back*(.05+.17*lit)*(.35+.65*face);
    col += fo*front*(.10+.62*lit)*(.55+.9*smoothstep(-.9,.9,q.y-q.x*.5));
    col += fo*(1.-face)*(.07+.42*lit)*(.5+.5*env.y);
    col += env*(.16+.95*fr) + fo*fr*.7*(.3+lit);
    /* A wide band of light slides over the face as it turns. */
    float band = dot(q.xy, vec2(.8,.6)) - .55*sin(uTime*.23) - uTilt.x*1.6;
    col += vec3(.8,.9,1.)*face*(.13*exp(-band*band*9.) + .07*exp(-pow(band+.42,2.)*160.))*(.35+.65*lit);
    float tk = tick(q.xy);
    col += mix(vec3(1.), tint, .4)*face*(1.-smoothstep(.024,.024+px*1.5,tk))*(.2+1.0*lit);
    col += fo*face*exp(-tk*16.)*.22*lit;
    /* The cut face carries the light of its half. */
    float seam = 1.-smoothstep(0.,.05, abs(cut(q)));
    col += mix(fo, vec3(1.), .35)*seam*(.12+.5*lit);
    al = clamp(.42 + .45*max(front, fr) + .2*(1.-face), 0., 1.);
  } else {
    float g = exp(-max(near,0.)*9.)*.1 + exp(-max(near,0.)*2.4)*.07;
    vec3 fo = mix(mix(BLUE, TEAL, smoothstep(-.7,.7,uv.x)), tint, max(uRed,uGreen*.7));
    col = fo*g*(.25+.4*(uL+uR)); al = 0.;
    float edge = 1.-smoothstep(.8, 1., length(uv)); col *= edge;
  }
  col = 1.-exp(-col*1.35);
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  o = vec4(max(col,0.), al);
}`;

function build(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "The shader did not compile");
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "The shader did not link");
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return (name: string) => gl.getUniformLocation(program, name);
}

/** Slower than this on average means the device needs fewer pixels. Phones that save power draw every 33 ms, and that is fine. */
const SLOW_MS = 40;
const LOWEST = 0.6;
/** After this many quick frames the sharpness comes back, twice at most, so it never swings to and fro. */
const CALM_FRAMES = 240;

export function GlassSeal({ look, className }: { look: SealLook; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const goal = useRef(LOOK[look]);
  const wake = useRef<() => void>(() => {});
  const [flat, setFlat] = useState(false);
  useEffect(() => { goal.current = LOOK[look]; wake.current(); }, [look]);

  useEffect(() => {
    const el = canvas.current!;
    const gl = el.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    let at: (name: string) => WebGLUniformLocation | null;
    try { if (!gl) throw new Error("no WebGL2"); at = build(gl); }
    catch (e) { console.info("[seal] showing the flat seal:", e); const t = setTimeout(() => setFlat(true), 0); return () => clearTimeout(t); }
    const u = { res: at("uRes"), tilt: at("uTilt"), time: at("uTime"), gap: at("uGap"), l: at("uL"), r: at("uR"), red: at("uRed"), green: at("uGreen") };
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // It opens apart and comes together, which is the whole idea in one move.
    const now = still ? [...goal.current] : [0.5, 0, 0, 0, 0];
    const tilt = [0, 0], want = [0, 0];
    let frame = 0, seen = false, last = 0, slow = 0, scale = 1, clock = 0, calm = 0, returns = 2;

    const size = () => {
      // At least 1.5, so the rim stays smooth on ordinary screens.
      const d = Math.min(2, Math.max(1.5, devicePixelRatio)) * scale, w = Math.round(el.clientWidth * d), h = Math.round(el.clientHeight * d);
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    };
    const draw = (t: number) => {
      frame = 0;
      const dt = last ? Math.min(100, t - last) : 16; last = t; clock += dt / 1000;
      slow = slow * 0.94 + dt * 0.06;
      if (slow > SLOW_MS && scale > LOWEST) { scale = Math.max(LOWEST, scale * 0.8); slow = 14; calm = 0; }
      else if (scale < 1 && slow < 20 && returns && ++calm > CALM_FRAMES) { scale = 1; calm = 0; returns--; }
      const k = still ? 1 : 1 - Math.exp(-dt / 260);
      goal.current.forEach((g, i) => { now[i] += (g - now[i]) * k; });
      want.forEach((g, i) => { tilt[i] += (g - tilt[i]) * k; });
      size();
      gl.viewport(0, 0, el.width, el.height);
      gl.uniform2f(u.res, el.width, el.height); gl.uniform2f(u.tilt, tilt[0], tilt[1]); gl.uniform1f(u.time, still ? 2 : clock);
      gl.uniform1f(u.gap, now[0]); gl.uniform1f(u.l, now[1]); gl.uniform1f(u.r, now[2]); gl.uniform1f(u.red, now[3]); gl.uniform1f(u.green, now[4]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still) next();
    };
    const next = () => { if (!frame && seen && !document.hidden) frame = requestAnimationFrame(draw); };
    const go = () => { last = 0; next(); };
    wake.current = go;
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; go(); });
    const grow = new ResizeObserver(go);
    const point = (e: PointerEvent) => { const b = el.getBoundingClientRect(); want[0] = Math.max(-0.5, Math.min(0.5, (e.clientX - b.left - b.width / 2) / innerWidth)) * 0.7; want[1] = Math.max(-0.5, Math.min(0.5, (e.clientY - b.top - b.height / 2) / innerHeight)) * 0.45; };
    const lost = () => { cancelAnimationFrame(frame); setFlat(true); };
    watch.observe(el); grow.observe(el);
    el.addEventListener("webglcontextlost", lost);
    if (!still) window.addEventListener("pointermove", point, { passive: true });
    document.addEventListener("visibilitychange", go);
    return () => { cancelAnimationFrame(frame); el.removeEventListener("webglcontextlost", lost); watch.disconnect(); grow.disconnect(); window.removeEventListener("pointermove", point); document.removeEventListener("visibilitychange", go); wake.current = () => {}; };
  }, []);

  const [, left, right, red] = LOOK[look];
  return (
    <div aria-hidden className={cn("relative aspect-square", className)}>
      {flat ? <Seal size={320} tone={red ? "risk" : "ok"} halves={[left > 0.3 ? (red ? "text-risk" : "text-mailbox") : null, right > 0.3 ? (red ? "text-risk" : "text-phone") : null]} className="absolute inset-0 m-auto" /> : <canvas ref={canvas} className="absolute inset-0 size-full" />}
    </div>
  );
}
