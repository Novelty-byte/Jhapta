import * as THREE from 'three'
import type { Rect } from './mapdata'

// Shared GLSL: noise, anti-aliased bands and the baked ground light map.
const COMMON = /* glsl */ `
uniform sampler2D tLight;
uniform sampler2D tNight; // street lamp pools and shop spill, over the same rectangle
uniform float uNight; // 0 by day, 1 at night
uniform vec4 uLightRect; // x0, z0, 1/width, 1/height
varying vec3 vWPos;
varying vec3 vWNrm;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.03 + 7.1) * 0.3 + vnoise(p * 4.1 + 3.3) * 0.15; }
// 1 inside [a, b], with edges smoothed over w (one pixel).
float band(float x, float a, float b, float w) { return clamp(min(x - a, b - x) / w + 0.5, 0.0, 1.0); }
vec4 groundLight(vec2 xz) { return textureLod(tLight, (xz - uLightRect.xy) * uLightRect.zw, 0.0); }
vec3 lampLight(vec3 p, vec3 n) {
  vec3 c = textureLod(tNight, (p.xz + n.xz * 1.2 - uLightRect.xy) * uLightRect.zw, 0.0).rgb;
  return c * (1.0 - smoothstep(1.0, 8.5, p.y)) * (0.35 + 0.65 * max(n.y, 0.0) + 0.5 * (1.0 - abs(n.y)));
}
`

const VERT_HEAD = /* glsl */ `
attribute vec3 aWall;
attribute vec4 aInfo;
uniform float uTime;
uniform float uSway;
varying vec3 vWall;
varying vec4 vInfo;
varying vec3 vWPos;
varying vec3 vWNrm;
`
// Painted props (style 7) carry a sway weight in aInfo.w (0 for rigid ones): laundry, banners and hanging
// wires move in the wind (plan section 12; off on Low). Walls use aInfo.w for their length, so it's gated.
const VERT_SWAY = /* glsl */ `
float swayW = aInfo.w * step(6.5, aInfo.y) * step(aInfo.y, 7.5) * uSway;
#ifdef USE_INSTANCING
vec3 swP = position + instanceMatrix[3].xyz; // instanced grass: each clump on its own beat
#else
vec3 swP = position; // merged tiles are already in world space
#endif
transformed.x += swayW * sin(uTime * 1.9 + swP.x * 0.7 + swP.z * 0.4);
transformed.z += swayW * 0.7 * sin(uTime * 1.4 + swP.z * 0.7 + swP.x * 0.3 + 1.7);
transformed.y += swayW * 0.25 * sin(uTime * 2.3 + swP.x + swP.z);
`
const VERT_BODY = /* glsl */ `
#ifdef USE_INSTANCING
vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normalize(mat3(modelMatrix) * objectNormal);
#endif
vWall = aWall;
vInfo = aInfo;
`
// Shared by every world material: the clock for the wind, and the sway on (1) or off (0, Low quality).
export const worldTime = { value: 0 }
export const worldSway = { value: 1 }
// Interior mapping (Low quality turns some off): 1 rooms behind windows and shop insides, 0.5 shop insides only, 0 neither.
export const worldRooms = { value: 1 }

const FRAG_HEAD = /* glsl */ `
uniform highp sampler2DArray tArr;
uniform vec3 uSkyRefl;
uniform float uRooms;
varying vec3 vWall;
varying vec4 vInfo;
${COMMON}
// metres covered by one repeat of each layer
float layerScale(float l) {
  return l < 0.5 ? 3.5 : l < 1.5 ? 3.0 : l < 4.5 ? 2.6 : l < 5.5 ? 2.2 : l < 6.5 ? 1.6 : l < 7.5 ? 4.0 : l < 8.5 ? 2.0 : l < 9.5 ? 1.3 : 2.5;
}
vec3 palette(float h) {
  return h < 0.2 ? vec3(0.34, 0.42, 0.5) : h < 0.4 ? vec3(0.32, 0.44, 0.33) : h < 0.55 ? vec3(0.55, 0.22, 0.18)
       : h < 0.7 ? vec3(0.62, 0.6, 0.55) : h < 0.85 ? vec3(0.7, 0.55, 0.3) : vec3(0.45, 0.4, 0.5);
}
// --- Interiors seen through openings ("interior mapping"): each opening ray-traces a box room behind
// the wall, so shelves, floors and ceilings shift with the view like real rooms.
const vec3 SHOP_LIGHT = vec3(0.48, 0.45, 0.38);
const vec3 ROOM_LIGHT = vec3(0.17, 0.16, 0.14);
// The view ray in wall space: x along the wall (u), y up, z out of the wall.
vec3 wallRay() {
  vec3 n = normalize(vWNrm);
  vec3 v = vWPos - cameraPosition;
  vec3 r = normalize(vec3(dot(v.xz, vec2(-n.z, n.x)), v.y, dot(v.xz, n.xz)));
  r.x = abs(r.x) < 1e-4 ? 1e-4 : r.x;
  r.y = abs(r.y) < 1e-4 ? 1e-4 : r.y;
  r.z = min(r.z, -1e-3);
  return r;
}
// Where a ray from p leaves the room rx × ry × [-depth, 0]: xyz the point, w the face
// (0 back wall, 1 side wall, 2 floor, 3 ceiling).
vec4 roomExit(vec3 p, vec3 r, vec2 rx, vec2 ry, float depth) {
  float tb = (-depth - p.z) / r.z;
  float ts = ((r.x > 0.0 ? rx.y : rx.x) - p.x) / r.x;
  float tf = ((r.y > 0.0 ? ry.y : ry.x) - p.y) / r.y;
  float t = min(tb, min(ts, tf));
  return vec4(p + r * t, t == tb ? 0.0 : t == ts ? 1.0 : r.y > 0.0 ? 3.0 : 2.0);
}
// Distance along r into the box b0..b1, or -1 if the ray misses it; n is the face it enters.
float boxEntry(vec3 p, vec3 r, vec3 b0, vec3 b1, out vec3 n) {
  vec3 t0 = (b0 - p) / r, t1 = (b1 - p) / r;
  vec3 tn = min(t0, t1), tx = max(t0, t1);
  float a = max(max(tn.x, tn.y), tn.z), b = min(min(tx.x, tx.y), tx.z);
  n = a == tn.x ? vec3(-sign(r.x), 0.0, 0.0) : a == tn.y ? vec3(0.0, -sign(r.y), 0.0) : vec3(0.0, 0.0, -sign(r.z));
  return a < b && a > 0.0 ? a : -1.0;
}
// Stock on shelves (q: metres along the wall and up). kind: below 0.4 a grocer's packets and tins,
// below 0.65 bolts of cloth, below 0.85 steel pots and pans, otherwise shoe boxes.
vec3 shelves(vec2 q, float seed, float kind) {
  vec3 back = vec3(0.36, 0.33, 0.29);
  bool cloth = kind > 0.4 && kind < 0.65;
  float rowH = cloth ? 0.6 : 0.45;
  float sy = q.y - 0.35;
  if (sy < 0.0) return vec3(0.3, 0.24, 0.18); // plinth under the bottom shelf
  float row = floor(sy / rowH);
  float fy = sy - row * rowH;
  if (row > (cloth ? 3.0 : 4.0)) return back * 1.2;
  if (fy < 0.035) return vec3(0.55, 0.45, 0.33); // shelf edge
  float cw = kind < 0.4 ? 0.11 : cloth ? 0.24 : kind < 0.85 ? 0.2 : 0.3;
  float sx = q.x / cw + row * 0.37;
  float cell = floor(sx);
  float fx = sx - cell;
  float h = hash12(vec2(cell, row) + seed * 37.0);
  float ih = cloth ? rowH - 0.06 : (0.14 + 0.24 * h) * (kind >= 0.85 ? 0.7 : 1.0);
  float iy = (fy - 0.035) / ih;
  if (h < 0.1 || iy > 1.0 || fx < 0.05 || fx > 0.95) return back * 0.5;
  vec3 c = palette(fract(h * 7.7));
  if (cloth) c = mix(c, vec3(0.8, 0.2, 0.25) * (0.5 + h), 0.4) * (0.85 + 0.15 * sin(iy * 40.0 * h));
  else if (kind < 0.4) c = mix(c * 1.3, vec3(0.92, 0.88, 0.8), 0.55 * step(0.35, iy) * step(iy, 0.6));
  else if (kind < 0.85) c = mix(vec3(0.62, 0.63, 0.65), c, 0.15) * (0.7 + 0.6 * pow(abs(sin(fx * 3.14159)), 4.0));
  else c = mix(vec3(0.72, 0.64, 0.5), c, 0.3);
  return c * (0.7 + 0.35 * sin(fx * 3.14159));
}
// The inside of an open shop behind a bay (bay-local x from 0 to bw): the light that comes out of it.
vec3 shopInside(vec3 p, vec3 r, float bw, float hb, float seed) {
  float depth = 3.4 + 2.2 * fract(hb * 5.3);
  vec2 rx = vec2(0.3, bw - 0.3), ry = vec2(0.12, 3.3);
  vec4 hit = roomExit(p, r, rx, ry, depth);
  float kind = fract(hb * 17.3);
  // a counter across part of the front, glass-fronted with stock inside
  float cw = (bw - 0.6) * (0.4 + 0.3 * fract(hb * 3.1));
  bool left = fract(hb * 11.0) < 0.5;
  vec3 b0 = vec3(left ? rx.x : rx.y - cw, ry.x, -1.45), b1 = vec3(left ? rx.x + cw : rx.y, 1.0, -0.9);
  vec3 cn;
  float tc = boxEntry(p, r, b0, b1, cn);
  vec3 q = hit.xyz;
  vec3 c = vec3(0.0);
  // a grocer hangs strings of snack packets across the top of the opening
  vec3 hp = p + r * ((-0.25 - p.z) / r.z);
  float col = floor(hp.x / 0.1);
  float hs = hash12(vec2(col, seed * 13.0 + hb));
  float n = 2.0 + floor(hs * 4.0);
  bool hanging = kind < 0.4 && hs > 0.3 && hp.x > rx.x && hp.x < rx.y && hp.y < 2.85 && hp.y > 2.85 - n * 0.13 && abs(fract(hp.x / 0.1) - 0.5) < 0.4;
  float k = floor((2.85 - hp.y) / 0.13);
  vec3 hang = palette(fract(hs * 5.0 + k * 0.37)) * 1.5 * (0.8 + 0.4 * band(fract((2.85 - hp.y) / 0.13), 0.2, 0.45, 0.05));
  if (tc > 0.0 && tc < distance(hit.xyz, p)) {
    q = p + r * tc;
    if (cn.y > 0.5) c = vec3(0.36, 0.3, 0.25);
    else if (cn.z > 0.5) c = shelves(vec2(q.x * 1.6, q.y * 1.6 + 0.2), seed + 3.0, kind) * 0.6 + vec3(0.04);
    else c = vec3(0.3, 0.23, 0.17);
  } else if (hit.w < 0.5) c = shelves(q.xy, seed, kind);
  else if (hit.w < 1.5) c = shelves(vec2(-q.z + (q.x > bw * 0.5 ? 5.0 : 0.0), q.y), seed, kind);
  else if (hit.w < 2.5) {
    vec2 t = floor(q.xz / 0.4);
    c = mix(vec3(0.42, 0.4, 0.36), vec3(0.3, 0.28, 0.26), mod(t.x + t.y, 2.0)) * (0.75 + 0.25 * hash12(t + seed)) * (0.8 + 0.2 * vnoise(q.xz * 3.0));
  } else {
    c = vec3(0.55, 0.53, 0.5);
    float tube = band(q.x, bw * 0.5 - 0.035, bw * 0.5 + 0.035, 0.01) * band(-q.z, depth * 0.3, depth * 0.3 + 1.2, 0.01);
    c = mix(c, vec3(6.0, 5.8, 5.2), tube);
  }
  // lit from the front and the tube light: the back and the corners fall into shade; some shops are dimmer
  float edge = min(min(q.x - rx.x, rx.y - q.x), min(q.y - ry.x, ry.y - q.y));
  float dim = 0.65 + 0.55 * fract(hb * 29.0);
  vec3 inside = c * (1.0 - 0.5 * clamp(-q.z / depth, 0.0, 1.0)) * (0.55 + 0.45 * smoothstep(0.0, 0.5, edge)) * dim;
  return hanging ? hang * dim : inside;
}
// A room behind a window (p on the glass: window-local x, storey-local y): its colour.
vec3 roomInside(vec3 p, vec3 r, vec2 rx, float hw) {
  vec4 hit = roomExit(p, r, rx, vec2(0.0, 3.0), 3.8);
  vec3 q = hit.xyz;
  vec3 paint = mix(vec3(0.78, 0.76, 0.7), palette(fract(hw * 23.0)) * 1.3, 0.45);
  vec3 c;
  if (hit.w < 0.5) {
    c = paint;
    float cx = mix(rx.x, rx.y, fract(hw * 31.0)); // a wardrobe against the back wall
    c = mix(c, vec3(0.32, 0.24, 0.18), band(q.x, cx - 0.5, cx + 0.5, 0.01) * band(q.y, 0.0, 2.0, 0.01) * step(0.5, fract(hw * 13.0)));
  } else if (hit.w < 1.5) c = paint * 0.85;
  else if (hit.w < 2.5) c = vec3(0.42, 0.38, 0.34);
  else {
    c = vec3(0.86, 0.85, 0.82);
    vec2 f = vec2(q.x - (rx.x + rx.y) * 0.5, q.z + 1.9); // ceiling fan
    float a = atan(f.y, f.x), d = length(f);
    c = mix(c, vec3(0.25), clamp(step(d, 0.65) * step(0.08, d) * step(0.75, cos(3.0 * a)) + step(d, 0.1), 0.0, 1.0));
  }
  float edge = min(min(q.x - rx.x, rx.y - q.x), min(q.y, 3.0 - q.y));
  return c * (0.6 + 0.4 * smoothstep(0.0, 0.6, edge)) * (1.0 - 0.35 * clamp(-q.z / 3.8, 0.0, 1.0));
}
`

// The surface function: writes albedo, extra light (glass, lit shop interiors), sun shadow and ambient occlusion.
const FRAG_SURFACE = /* glsl */ `
float layer = vInfo.x;
float style = vInfo.y;
float seed = vInfo.z;
float wlen = vInfo.w;
float u = vWall.x;
float y = vWall.y;
float top = vWall.z;
vec2 dWx = dFdx(vWall.xy), dWy = dFdy(vWall.xy);
vec2 dPx = dFdx(vWPos.xz), dPy = dFdy(vWPos.xz);
float fw = max(length(vec2(dWx.x, dWy.x)), length(vec2(dWx.y, dWy.y))) + 1e-4;
float fwP = length(vec2(length(dPx), length(dPy))) + 1e-4;
bool planar = style < 1.5;
vec2 tuv = planar ? vWPos.xz : vWall.xy;
float ls = 1.0 / layerScale(layer);
vec3 tex = textureGrad(tArr, vec3(tuv * ls, layer), (planar ? dPx : dWx) * ls, (planar ? dPy : dWy) * ls).rgb;
vec3 albedo = tex * vColor.rgb;
vec3 glow = vec3(0.0);
float shadow = 1.0;
float ao = 1.0;
vec4 gl = groundLight(vWPos.xz + vWNrm.xz * 0.7);

if (style < 0.5) {
  // ground: break up tiling with a second, rotated sample and broad patches
  vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * vWPos.xz * 0.37;
  vec3 tex2 = textureGrad(tArr, vec3(q * ls, layer), mat2(0.8, 0.6, -0.6, 0.8) * dPx * 0.37 * ls, mat2(0.8, 0.6, -0.6, 0.8) * dPy * 0.37 * ls).rgb;
  float m = fbm(vWPos.xz * 0.05);
  albedo = mix(tex, tex2, smoothstep(0.35, 0.65, m)) * vColor.rgb;
  albedo *= 0.9 + 0.16 * fbm(vWPos.xz * 0.11 + 4.0);
  albedo = mix(albedo, vec3(0.66, 0.6, 0.52) * vColor.rgb, 0.18 * smoothstep(0.6, 0.85, fbm(vWPos.xz * 0.07)));
  if (layer > 5.5 && layer < 6.5) albedo = mix(albedo, vColor.rgb * 0.5, 0.45); // calmer footpath slabs
  if (layer > 9.5) {
    // grass: drier patches and worn bare earth
    vec3 dirt = textureGrad(tArr, vec3(vWPos.xz * 0.25, 7.0), dPx * 0.25, dPy * 0.25).rgb * vec3(0.86, 0.8, 0.7);
    albedo = mix(albedo, albedo * vec3(1.18, 1.06, 0.72), 0.55 * smoothstep(0.4, 0.7, fbm(vWPos.xz * 0.12 + 2.0)));
    albedo = mix(albedo, dirt, smoothstep(0.58, 0.76, fbm(vWPos.xz * 0.045 + 7.0)));
  }
  shadow = gl.r;
  ao = mix(0.45, 1.0, gl.g);
} else if (style < 1.5) {
  // roof: concrete with water stains
  albedo *= 0.75 + 0.35 * fbm(vWPos.xz * 0.4);
  albedo *= 1.0 - 0.25 * smoothstep(0.6, 0.8, fbm(vWPos.xz * 0.9 + seed * 50.0));
} else if (style < 5.5) {
  // walls: calm the photo texture contrast so paint colour reads first (peeling plaster most)
  tex = mix(vec3(0.68), tex, layer > 2.5 && layer < 3.5 ? 0.4 : layer > 4.5 ? 0.9 : 0.7);
  albedo = tex * vColor.rgb;
  float paint = fbm(vec2(u, y) * 0.18 + seed * 40.0);
  albedo = mix(albedo, tex * vec3(0.86, 0.83, 0.78), 0.45 * smoothstep(0.45, 0.8, paint));
  float streak = vnoise(vec2(u * 1.7 + seed * 9.0, y * 0.05));
  albedo *= 1.0 - 0.22 * smoothstep(0.55, 0.9, streak) * smoothstep(top - 7.0, top - 0.5, y);
  albedo *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 1.1, y)) * (0.6 + 0.4 * vnoise(vec2(u * 2.0, 1.0)));
  float coping = band(y, top - 0.18, top + 1.0, fw);
  albedo = mix(albedo, vec3(0.62, 0.6, 0.56), coping * 0.8);
  albedo *= 1.0 - 0.3 * band(y, top - 0.7, top - 0.18, fw) * vnoise(vec2(u * 3.0, 2.0));
  float detail = 1.0 - smoothstep(0.12, 0.4, fw);
  vec3 wallCol = albedo;

  if (style > 2.5 && style < 4.5 && wlen > 2.4) {
    // upper floors: recessed windows in bays, with rooms behind them
    float wp = 2.7 + fract(seed * 7.3) * 1.3;
    float nw = floor(wlen / wp);
    float lu = u - (wlen - nw * wp) * 0.5;
    float wi = floor(lu / wp);
    float wx = lu - wi * wp;
    float inRow = step(0.0, lu) * step(wi, nw - 1.0) * step(4.05, y) * step(y, top - 1.0);
    float fy0 = y - 4.0;
    float fi = floor(fy0 / 3.2);
    float fy = fy0 - fi * 3.2;
    float ww = clamp(wp * 0.48, 0.9, 1.6);
    float wx0 = (wp - ww) * 0.5;
    float inX = band(wx, wx0, wx0 + ww, fw);
    float win = inX * band(fy, 0.85, 2.3, fw) * inRow;
    float frame = band(wx, wx0 - 0.08, wx0 + ww + 0.08, fw) * band(fy, 0.77, 2.38, fw) * inRow - win;
    float hw = hash12(vec2(seed * 31.0 + wi, fi * 7.0 + seed * 3.0));
    vec3 wc = vec3(0.05, 0.05, 0.055);
    vec3 wg = vec3(0.0);
    if (win > 0.0 && detail > 0.0 && uRooms < 0.75) {
      // Low quality: plain glass and the tube lights of a few rooms (more at night), no room traced behind it
      float lit = step(0.9 - 0.42 * uNight, fract(hw * 41.0));
      wc = vec3(0.02);
      wg = vec3(0.55, 0.53, 0.48) * ROOM_LIGHT * (1.0 + 2.5 * lit) + uSkyRefl * 0.12;
    } else if (win > 0.0 && detail > 0.0) {
      vec3 r = wallRay();
      float fres = pow(1.0 - max(dot(normalize(cameraPosition - vWPos), normalize(vWNrm)), 0.0), 3.0);
      vec3 p = vec3(wx, fy, 0.0);
      // iron grille just inside the opening on some windows
      vec2 gq = p.xy + r.xy * (-0.03 / r.z);
      float bars = hw < 0.45 ? max(band(fract((gq.x - wx0) / 0.12), 0.0, 0.16, 0.03), max(band(gq.y, 1.3, 1.34, 0.004), band(gq.y, 1.8, 1.84, 0.004))) : 0.0;
      // the reveal (sides, sill and head of the opening), 0.14 m deep
      vec4 rv = roomExit(p, r, vec2(wx0, wx0 + ww), vec2(0.85, 2.3), 0.14);
      if (rv.w > 0.5) {
        wc = wallCol * (rv.w > 2.5 ? 0.5 : rv.w > 1.5 ? 1.05 : 0.72);
      } else {
        vec2 g = rv.xy;
        float gx = (g.x - wx0) / ww, gy = (g.y - 0.85) / 1.45;
        // the frame: outer frame, where the two casements meet, and the fanlight bar
        float fr = 1.0 - band(gx, 0.035, 0.965, 0.01) * band(gy, 0.04, 0.96, 0.01);
        fr = max(fr, max(band(gx, 0.49, 0.51, 0.005), band(gy, 0.72, 0.75, 0.005)));
        vec3 frameCol = hw < 0.6 ? vec3(0.62, 0.6, 0.55) : vec3(0.36, 0.26, 0.18);
        vec2 rx = vec2(wx0 - 0.9, wx0 + ww + 0.9);
        if (hw > 0.6 && hw < 0.78) {
          // closed wooden shutters with louvres
          wc = palette(fract(hw * 7.0)) * (0.55 + 0.25 * band(fract(g.y / 0.08), 0.1, 0.6, 0.05));
        } else if (hw > 0.45 && hw <= 0.6) {
          // a curtain drawn across part of the glass
          float cover = step(gx, 0.25 + 0.6 * fract(hw * 9.0));
          vec3 cur = palette(fract(hw * 13.0)) * (0.75 + 0.25 * sin(gx * 60.0));
          vec3 room = roomInside(vec3(g, -0.14), r, rx, hw);
          wc = mix(vec3(0.02), cur * 0.6, cover);
          wg = mix(room * ROOM_LIGHT + uSkyRefl * (0.03 + 0.25 * fres), cur * 0.12, cover);
        } else {
          vec3 room = roomInside(vec3(g, -0.14), r, rx, hw);
          float lit = step(0.9 - 0.42 * uNight, fract(hw * 41.0)); // a few rooms with the tube light on (more at night)
          wc = vec3(0.02);
          wg = room * ROOM_LIGHT * (1.0 + 2.5 * lit) + uSkyRefl * (0.05 + 0.35 * fres);
        }
        wc = mix(wc, frameCol, fr);
        wg *= 1.0 - fr;
      }
      wc = mix(wc, vec3(0.08, 0.075, 0.07), bars);
      wg *= 1.0 - bars;
    }
    float shade = band(wx, wx0 - 0.25, wx0 + ww + 0.25, fw) * band(fy, 2.38, 2.55, fw) * inRow;
    float under = band(wx, wx0 - 0.25, wx0 + ww + 0.25, fw) * smoothstep(1.95, 2.38, fy) * step(fy, 2.38) * inRow;
    float below = 0.85 - fy;
    float stain = inX * inRow * step(0.0, below) * (1.0 - below / (0.6 + 1.6 * hw)) * smoothstep(0.4, 0.8, vnoise(vec2(wx * 9.0, fi)));
    vec3 c = wallCol;
    c *= 1.0 - 0.3 * max(stain, 0.0);
    c *= 1.0 - 0.35 * under;
    c = mix(c, vec3(0.7, 0.68, 0.64) * 0.9, shade);
    c = mix(c, vec3(0.55, 0.53, 0.5) * (0.7 + 0.3 * hw), frame);
    // the sill: a ledge under the window, its top catching the light, its shadow on the wall below
    float sillX = band(wx, wx0 - 0.11, wx0 + ww + 0.11, fw) * inRow;
    c = mix(c, vec3(0.7, 0.68, 0.64) * (0.8 + 0.2 * wallCol), sillX * band(fy, 0.78, 0.85, fw));
    c *= 1.0 - 0.35 * sillX * smoothstep(0.6, 0.78, fy) * step(fy, 0.78);
    c = mix(c, wc, win);
    c *= 1.0 - 0.18 * band(fy, 3.08, 3.2, fw) * step(4.05, y);
    vec3 avg = wallCol * 0.72;
    albedo = mix(avg, c, detail);
    glow += wg * win * detail;
  }

  if (style > 3.5 && style < 4.5 && y < 4.1) {
    // ground floor shops: pillars between bays; open shops show their insides, closed ones a rolling shutter
    float bw0 = 3.0 + fract(seed * 13.7) * 1.6;
    float nb = max(1.0, floor(wlen / bw0));
    float bw = wlen / nb;
    float bi = floor(u / bw);
    float fx = u - bi * bw;
    float hb = hash12(vec2(seed * 97.0, bi));
    float open = band(fx, 0.3, bw - 0.3, fw) * band(y, 0.12, 2.9, fw);
    vec3 c = wallCol;
    vec3 sg = vec3(0.0);
    if (hb > 0.38) {
      vec3 inside = vec3(0.1, 0.085, 0.07); // what an open shop averages to from far away
      if (open > 0.0 && detail > 0.0 && uRooms > 0.25) inside = mix(inside, shopInside(vec3(fx, y, 0.0), wallRay(), bw, hb, seed), detail);
      sg = inside * SHOP_LIGHT * (1.0 + 1.4 * uNight);
      // the rolled-up shutter at the top of the opening
      float shutterTop = band(y, 2.68, 2.9, fw);
      vec3 roll = textureGrad(tArr, vec3(vec2(y, fx) / 1.3, 9.0), vec2(dWx.y, dWx.x) / 1.3, vec2(dWy.y, dWy.x) / 1.3).rgb * 0.5;
      c = mix(c, vec3(0.015), open);
      c = mix(c, roll, open * shutterTop);
      sg *= 1.0 - shutterTop;
    } else {
      // closed rolling shutter: horizontal ribs, paint and rust
      vec3 cor = textureGrad(tArr, vec3(vec2(y, fx) / 1.3, 9.0), vec2(dWx.y, dWx.x) / 1.3, vec2(dWy.y, dWy.x) / 1.3).rgb;
      vec3 rust = textureGrad(tArr, vec3(vec2(fx, y) / 2.0, 8.0), dWx / 2.0, dWy / 2.0).rgb;
      vec3 sc = cor * mix(vec3(1.0), palette(fract(hb * 5.0)) * 1.6, 0.6);
      sc = mix(sc, rust, 0.45 * smoothstep(0.45, 0.75, fbm(vec2(fx, y) * 1.3 + hb * 20.0)));
      float slat = 0.8 + 0.2 * smoothstep(0.15, 0.55, abs(fract(y / 0.075) - 0.5) * 2.0);
      sc *= mix(slat, 0.9, smoothstep(0.015, 0.04, fw));
      sc *= 1.0 - 0.6 * band(y, 0.12, 0.24, fw);
      c = mix(c, sc, open);
    }
    float slab = band(y, 3.92, 4.12, fw);
    c = mix(c, vec3(0.58, 0.56, 0.52), slab);
    c *= 1.0 - 0.3 * smoothstep(3.4, 3.92, y) * step(y, 3.92);
    albedo = mix(wallCol * 0.6, c, detail);
    glow += sg * open;
  }

  if (style > 4.5) {
    // colonial stone: pointed arches below, narrow arched windows above, string courses
    float P = 3.4;
    float ax = abs(fract(u / P) * P - P * 0.5);
    float hwid = 1.05;
    float spring = 3.0;
    float R = hwid * 1.7;
    float archTop = spring + sqrt(max(R * R - (ax + R - hwid) * (ax + R - hwid), 0.0));
    float arch = step(ax, hwid) * step(y, archTop) * step(0.0, y);
    float ring = step(ax, hwid + 0.18) * step(y, archTop + 0.18) * (1.0 - arch);
    float bayOk = step(1.6, wlen);
    vec3 c = albedo;
    c = mix(c, c * 1.12, ring * bayOk);
    c = mix(c, vec3(0.035, 0.03, 0.028), arch * bayOk * step(y, 5.0));
    // upper windows
    float uy = y - 6.0;
    float uTop = 2.3 + sqrt(max(0.36 - ax * ax, 0.0)) * 0.9;
    float uw = step(ax, 0.45) * step(0.0, uy) * step(uy, uTop) * step(y, top - 2.0);
    c = mix(c, vec3(0.05, 0.05, 0.055), uw * bayOk);
    glow += uSkyRefl * 0.08 * uw * bayOk;
    float course = band(y, 5.2, 5.45, fw) + band(y, top - 1.3, top - 1.05, fw);
    c = mix(c, albedo * 1.18, clamp(course, 0.0, 1.0));
    c *= 1.0 - 0.25 * smoothstep(5.0, 5.2, y) * step(y, 5.2) * step(4.6, y);
    albedo = mix(albedo * 0.85, c, detail);
  }

  shadow = mix(gl.r, 1.0, smoothstep(0.8, 9.0, y));
  ao = mix(0.62, 1.0, smoothstep(0.0, 2.8, y)) * mix(0.75, 1.0, gl.g);
} else {
  // props and kerbs
  if (style < 6.5) {
    albedo *= 0.8 + 0.35 * fbm(vec2(u, y) * 0.9 + seed * 30.0);
    vec3 rust = textureGrad(tArr, vec3(vWall.xy / 2.0, 8.0), dWx / 2.0, dWy / 2.0).rgb;
    albedo = mix(albedo, rust, 0.35 * smoothstep(0.55, 0.8, fbm(vWall.xy * 0.7 + seed * 11.0)) * step(7.5, layer));
  } else if (style < 7.5) {
    albedo = vColor.rgb * (0.9 + 0.12 * vnoise(vWPos.xz * 3.0 + vWPos.y * 2.0));
  } else if (style < 8.5) {
    float s = step(0.5, fract(u * 0.5));
    vec3 paintC = mix(vec3(0.07), vec3(0.85, 0.68, 0.15), s);
    float fade = smoothstep(0.3, 0.7, fbm(vec2(u * 0.3, 0.0) + 3.0));
    albedo = mix(tex * vColor.rgb, paintC * (0.7 + 0.3 * tex.r), 0.75 * fade);
  } else if (style < 9.5) {
    // shipping container: wlen is the face width (negative on the door end, 0 on top), u and y metres across and
    // up the face. Corrugated sides (0.28 m ribs, fading out with distance), darker frame rails and corner posts,
    // two doors with four lock bars on one end, rust along the bottom rail and in patches.
    float cw = abs(wlen);
    float side = 1.0 - step(0.5, abs(vWNrm.y));
    float rib = 0.5 + 0.5 * cos(u * 22.44);
    float ribs = side * (1.0 - smoothstep(0.04, 0.14, fw));
    float frame = side * max(max(1.0 - step(0.16, y), step(top - 0.13, y)), max(1.0 - step(0.13, u), step(cw - 0.13, u)));
    float doorEnd = side * step(wlen, -0.5);
    float bar = min(min(abs(u - 0.38), abs(u - 0.82)), min(abs(u - cw + 0.82), abs(u - cw + 0.38)));
    float bars = doorEnd * (1.0 - step(0.03, bar)) * step(0.2, y) * step(y, top - 0.2);
    float gap = doorEnd * (1.0 - step(0.015, abs(u - cw * 0.5)));
    albedo = mix(vec3(0.6), tex, 0.4) * vColor.rgb;
    albedo *= mix(1.0, 0.8 + 0.3 * rib, ribs * (1.0 - frame));
    albedo *= 1.0 - 0.3 * frame;
    albedo = mix(albedo, vec3(0.5, 0.5, 0.48), 0.85 * bars);
    albedo *= 1.0 - 0.7 * gap;
    vec3 rust = textureGrad(tArr, vec3(vWall.xy / 2.0, 8.0), dWx / 2.0, dWy / 2.0).rgb * vec3(0.72, 0.5, 0.36);
    float rs = smoothstep(0.62, 0.86, fbm(vec2(u * 0.6, y * 1.4) + seed * 13.0)) + side * (1.0 - smoothstep(0.0, 0.45, y)) * vnoise(vec2(u * 3.0, seed * 20.0));
    albedo = mix(albedo, rust, 0.45 * clamp(rs, 0.0, 1.0));
  } else {
    // storage tank: painted steel in welded courses every 2.4 m, rust running down from the seams, dirt at the foot
    albedo = mix(vec3(0.74), tex, 0.3) * vColor.rgb;
    float seamD = abs(fract(y / 2.4 + 0.5) - 0.5) * 2.4;
    albedo *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, max(fw * 1.5, 0.03), seamD));
    float run = smoothstep(0.55, 0.9, vnoise(vec2((vWPos.x + vWPos.z) * 1.1 + seed * 17.0, 0.0))) * (1.0 - fract(y / 2.4));
    albedo = mix(albedo, albedo * vec3(0.7, 0.58, 0.48), 0.45 * run);
    albedo *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 1.2, y));
  }
  shadow = mix(gl.r, 1.0, smoothstep(1.0, 6.0, vWPos.y));
  ao = mix(0.55, 1.0, max(gl.g, smoothstep(1.0, 6.0, vWPos.y))); // street-level AO only
}
if (uNight > 0.5) glow += albedo * lampLight(vWPos, normalize(vWNrm)) * 1.7 * ao;
`

// Day or night for every world material (the lamp texture is each world's own).
export const worldNight = { value: 0 }

// Characters at night: the light of the street lamps they stand under (the current area's lamp texture) and a
// little fill, so nobody turns into a black shape between the lamps.
export const charNight = { tNight: { value: null as THREE.Texture | null }, uLightRect: { value: new THREE.Vector4() } }
export function setCharacterLamps(night: THREE.Texture, rect: Rect) {
  charNight.tNight.value = night
  charNight.uLightRect.value.copy(lightRect(rect))
}
export function nightCharacter(mat: THREE.Material) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tNight = charNight.tNight
    shader.uniforms.uLightRect = charNight.uLightRect
    shader.uniforms.uNight = worldNight
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tNight;
uniform float uNight;
uniform vec4 uLightRect;
varying vec3 vWPos;
varying vec3 vWNrm;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
if (uNight > 0.5) {
  vec3 lamp = textureLod(tNight, (vWPos.xz + vWNrm.xz * 0.6 - uLightRect.xy) * uLightRect.zw, 0.0).rgb;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * (lamp * (1.1 + 0.6 * max(vWNrm.y, 0.0)) + vec3(0.06, 0.065, 0.085));
}`)
  }
}

export interface WorldMaterialOptions {
  textures: THREE.DataArrayTexture
  light: THREE.Texture
  night: THREE.Texture
  rect: Rect
  skyReflection: THREE.Color
}

function lightRect(r: Rect) {
  return new THREE.Vector4(r.x0, r.z0, 1 / (r.x1 - r.x0), 1 / (r.z1 - r.z0))
}

// The one material for ground, buildings and props: merged tiles draw in a single call each.
export function createWorldMaterial(o: WorldMaterialOptions) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tArr = { value: o.textures }
    shader.uniforms.tLight = { value: o.light }
    shader.uniforms.tNight = { value: o.night }
    shader.uniforms.uNight = worldNight
    shader.uniforms.uLightRect = { value: lightRect(o.rect) }
    shader.uniforms.uSkyRefl = { value: o.skyReflection }
    shader.uniforms.uTime = worldTime
    shader.uniforms.uSway = worldSway
    shader.uniforms.uRooms = worldRooms
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_SWAY)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + VERT_BODY)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_SURFACE + '\ndiffuseColor.rgb = albedo;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= shadow * mix(0.8, 1.0, ao);\nreflectedLight.indirectDiffuse *= ao;')
  }
  mat.customProgramCacheKey = () => 'jhapta-world'
  return mat
}

// Material for models built in Blender (Empress Market): their textures, plus a light map baked on the
// second UV set (red: sunlight reaching the surface, green: sky light) and the street shadows of other buildings.
export function createModelMaterial(src: THREE.MeshStandardMaterial, bake: THREE.Texture, light: THREE.Texture, night: THREE.Texture, rect: Rect, skyReflection: THREE.Color, anisotropy: number) {
  const mat = new THREE.MeshLambertMaterial({ name: src.name, color: src.color, map: src.map, normalMap: src.normalMap, aoMap: bake })
  mat.normalScale.copy(src.normalScale)
  bake.channel = 1
  for (const t of [src.map, src.normalMap]) if (t) t.anisotropy = anisotropy
  if (src.name === 'EM_Trim') mat.color.multiplyScalar(1.08) // mouldings a touch paler than the walls
  const glass = src.name === 'EM_Glass'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tLight = { value: light }
    shader.uniforms.tNight = { value: night }
    shader.uniforms.uNight = worldNight
    shader.uniforms.uLightRect = { value: lightRect(rect) }
    shader.uniforms.uSkyRefl = { value: skyReflection }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSkyRefl;\n' + COMMON)
      .replace('#include <aomap_fragment>', `
        vec2 baked = texture2D(aoMap, vAoMapUv).rg;
        vec4 gl = groundLight(vWPos.xz + vWNrm.xz * 0.7);
        reflectedLight.directDiffuse *= baked.r * mix(gl.r, 1.0, smoothstep(0.8, 9.0, vWPos.y)) * mix(0.8, 1.0, baked.g);
        reflectedLight.indirectDiffuse *= baked.g * mix(0.75, 1.0, gl.g);
        ${glass ? `float fres = pow(1.0 - max(dot(normalize(cameraPosition - vWPos), normalize(vWNrm)), 0.0), 3.0);
        reflectedLight.indirectDiffuse += uSkyRefl * (0.04 + 0.3 * fres) * baked.g;` : ''}
        if (uNight > 0.5) reflectedLight.indirectDiffuse += diffuseColor.rgb * (lampLight(vWPos, normalize(vWNrm)) * 1.7 + vec3(1.0, 0.72, 0.42) * 0.32 * baked.g); // floodlit`)
  }
  mat.customProgramCacheKey = () => 'jhapta-model' + (glass ? '-glass' : '')
  return mat
}

// Textured material (signs, clock faces) that still takes the baked street shadows.
export function createDecalMaterial(map: THREE.Texture, light: THREE.Texture, night: THREE.Texture, rect: Rect) {
  const mat = new THREE.MeshLambertMaterial({ map })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tLight = { value: light }
    shader.uniforms.tNight = { value: night }
    shader.uniforms.uNight = worldNight
    shader.uniforms.uLightRect = { value: lightRect(rect) }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec4 gl = groundLight(vWPos.xz + vWNrm.xz * 0.7);
        reflectedLight.directDiffuse *= mix(gl.r, 1.0, smoothstep(0.8, 9.0, vWPos.y));
        reflectedLight.indirectDiffuse *= mix(0.75, 1.0, gl.g);
        if (uNight > 0.5) reflectedLight.indirectDiffuse += diffuseColor.rgb * (lampLight(vWPos, normalize(vWNrm)) * 1.7 + 0.3); // lit signs`)
  }
  mat.customProgramCacheKey = () => 'jhapta-decal'
  return mat
}
