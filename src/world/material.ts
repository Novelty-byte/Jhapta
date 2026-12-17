import * as THREE from 'three'
import type { Rect } from './mapdata'

// Shared GLSL: noise, anti-aliased bands and the baked ground light map.
const COMMON = /* glsl */ `
uniform sampler2D tLight;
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
`

const VERT_HEAD = /* glsl */ `
attribute vec3 aWall;
attribute vec4 aInfo;
varying vec3 vWall;
varying vec4 vInfo;
varying vec3 vWPos;
varying vec3 vWNrm;
`
const VERT_BODY = /* glsl */ `
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normalize(mat3(modelMatrix) * objectNormal);
vWall = aWall;
vInfo = aInfo;
`

const FRAG_HEAD = /* glsl */ `
uniform highp sampler2DArray tArr;
uniform vec3 uSkyRefl;
varying vec3 vWall;
varying vec4 vInfo;
${COMMON}
// metres covered by one repeat of each layer
float layerScale(float l) {
  return l < 0.5 ? 3.5 : l < 1.5 ? 3.0 : l < 4.5 ? 2.6 : l < 5.5 ? 2.2 : l < 6.5 ? 1.6 : l < 7.5 ? 4.0 : l < 8.5 ? 2.0 : 1.3;
}
vec3 palette(float h) {
  return h < 0.2 ? vec3(0.34, 0.42, 0.5) : h < 0.4 ? vec3(0.32, 0.44, 0.33) : h < 0.55 ? vec3(0.55, 0.22, 0.18)
       : h < 0.7 ? vec3(0.62, 0.6, 0.55) : h < 0.85 ? vec3(0.7, 0.55, 0.3) : vec3(0.45, 0.4, 0.5);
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
    // upper floors: windows in bays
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
    vec3 V = normalize(cameraPosition - vWPos);
    float fres = pow(1.0 - max(dot(V, vWNrm), 0.0), 3.0);
    vec3 wc; vec3 wg = vec3(0.0);
    if (hw < 0.45) {
      wc = vec3(0.045, 0.05, 0.055);
      wg = uSkyRefl * (0.06 + 0.3 * fres);
      float bars = band(fract((wx - wx0) / 0.13), 0.0, 0.18, fw / 0.13) * band(fy, 0.85, 2.3, fw);
      wc = mix(wc, vec3(0.08, 0.075, 0.07), bars); wg *= 1.0 - bars;
    } else if (hw < 0.65) {
      wc = palette(fract(hw * 13.0)) * 0.35;
      wg = uSkyRefl * (0.03 + 0.2 * fres);
    } else if (hw < 0.8) {
      wc = palette(fract(hw * 7.0)) * (0.55 + 0.25 * band(fract((wx - wx0) / 0.16), 0.08, 0.16, fw / 0.16));
    } else if (hw < 0.9) {
      wc = vec3(0.03, 0.028, 0.026);
    } else {
      wc = vec3(0.06, 0.065, 0.07);
      wg = uSkyRefl * (0.08 + 0.35 * fres);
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
    c = mix(c, wc, win);
    c *= 1.0 - 0.18 * band(fy, 3.08, 3.2, fw) * step(4.05, y);
    vec3 avg = wallCol * 0.72;
    albedo = mix(avg, c, detail);
    glow += wg * win * detail;
  }

  if (style > 3.5 && style < 4.5 && y < 4.1) {
    // ground floor shops: pillars, shutters (open or closed), slab edge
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
      // open shop: dark interior, goods on shelves, a tube light
      // shelves of goods: narrow items in rows, gaps between them, shelf edges catching the light
      vec2 cell = vec2(floor(fx / 0.14), floor(y / 0.55));
      float h2 = hash12(cell + bi * 17.0 + seed * 5.0);
      vec3 goods = palette(h2) * (0.16 + 0.22 * hash12(cell + 3.1)) * step(0.25, h2);
      goods *= band(fract(fx / 0.14), 0.1, 0.9, fw / 0.14) * band(fract(y / 0.55), 0.1, 0.85, fw / 0.55);
      vec3 inside = vec3(0.05, 0.042, 0.036) + goods * step(0.45, y) * step(y, 2.5);
      inside = mix(inside, vec3(0.3, 0.26, 0.21), band(fract(y / 0.55) * 0.55, 0.0, 0.035, fw) * step(0.45, y) * step(y, 2.5));
      inside *= 0.7 + 0.5 * smoothstep(0.2, 2.6, y);
      float tube = band(fx, bw * 0.5 - 0.6, bw * 0.5 + 0.6, fw) * band(y, 2.62, 2.7, fw);
      sg = vec3(1.0, 0.92, 0.75) * (tube * 1.4 + 0.035 * (1.0 - tube));
      float shutterTop = band(y, 2.68, 2.9, fw);
      inside = mix(inside, textureGrad(tArr, vec3(vec2(y, fx) / 1.3, 9.0), vec2(dWx.y, dWx.x) / 1.3, vec2(dWy.y, dWy.x) / 1.3).rgb * 0.5, shutterTop);
      c = mix(c, inside, open);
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
    glow += sg * open * detail;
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
  } else {
    float s = step(0.5, fract(u * 0.5));
    vec3 paintC = mix(vec3(0.07), vec3(0.85, 0.68, 0.15), s);
    float fade = smoothstep(0.3, 0.7, fbm(vec2(u * 0.3, 0.0) + 3.0));
    albedo = mix(tex * vColor.rgb, paintC * (0.7 + 0.3 * tex.r), 0.75 * fade);
  }
  shadow = mix(gl.r, 1.0, smoothstep(1.0, 6.0, vWPos.y));
  ao = mix(0.55, 1.0, max(gl.g, smoothstep(1.0, 6.0, vWPos.y))); // street-level AO only
}
`

export interface WorldMaterialOptions {
  textures: THREE.DataArrayTexture
  light: THREE.Texture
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
    shader.uniforms.uLightRect = { value: lightRect(o.rect) }
    shader.uniforms.uSkyRefl = { value: o.skyReflection }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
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
export function createModelMaterial(src: THREE.MeshStandardMaterial, bake: THREE.Texture, light: THREE.Texture, rect: Rect, skyReflection: THREE.Color, anisotropy: number) {
  const mat = new THREE.MeshLambertMaterial({ name: src.name, color: src.color, map: src.map, normalMap: src.normalMap, aoMap: bake })
  mat.normalScale.copy(src.normalScale)
  bake.channel = 1
  for (const t of [src.map, src.normalMap]) if (t) t.anisotropy = anisotropy
  if (src.name === 'EM_Trim') mat.color.multiplyScalar(1.08) // mouldings a touch paler than the walls
  const glass = src.name === 'EM_Glass'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tLight = { value: light }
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
        reflectedLight.indirectDiffuse += uSkyRefl * (0.04 + 0.3 * fres) * baked.g;` : ''}`)
  }
  mat.customProgramCacheKey = () => 'jhapta-model' + (glass ? '-glass' : '')
  return mat
}

// Textured material (signs, clock faces) that still takes the baked street shadows.
export function createDecalMaterial(map: THREE.Texture, light: THREE.Texture, rect: Rect) {
  const mat = new THREE.MeshLambertMaterial({ map })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tLight = { value: light }
    shader.uniforms.uLightRect = { value: lightRect(rect) }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec4 gl = groundLight(vWPos.xz + vWNrm.xz * 0.7);
        reflectedLight.directDiffuse *= mix(gl.r, 1.0, smoothstep(0.8, 9.0, vWPos.y));
        reflectedLight.indirectDiffuse *= mix(0.75, 1.0, gl.g);`)
  }
  mat.customProgramCacheKey = () => 'jhapta-decal'
  return mat
}
