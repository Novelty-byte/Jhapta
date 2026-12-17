import * as THREE from 'three'
import { GeoBuilder, STYLE, rng } from './builder'

// Distant city silhouettes on two rings around the camera, tinted into the haze,
// so the streets seem to go on past the edge of the map.
export function createSkyline(horizon: THREE.Color) {
  const geo = new GeoBuilder()
  const rnd = rng(0.61)
  const m = new THREE.Matrix4()
  const tank = new THREE.CylinderGeometry(0.9, 0.9, 1.6, 8)
  for (const [radius, k, count] of [[610, 0.78, 150], [760, 0.86, 170]] as const) {
    const col = horizon.clone().multiplyScalar(k)
    let a = 0
    for (let i = 0; i < count && a < Math.PI * 2; i++) {
      const w = 14 + rnd() * 38
      const tall = rnd() < 0.06
      const h = tall ? 45 + rnd() * 50 : 9 + rnd() * 26
      const step = w / radius
      const ang = a + step / 2
      const r = radius + (rnd() - 0.5) * 60
      m.makeRotationY(-ang).setPosition(Math.cos(ang) * r, -1, Math.sin(ang) * r)
      geo.box(m, w, h, 10 + rnd() * 20, col, [0, STYLE.solid, 0, 0])
      if (rnd() < 0.5) {
        const t = m.clone().multiply(new THREE.Matrix4().makeTranslation((rnd() - 0.5) * w * 0.6, h + 0.8, 0))
        geo.geometry(tank, t, col, [0, STYLE.solid, 0, 0])
      }
      a += step * (0.75 + rnd() * 0.5)
    }
  }
  const mesh = new THREE.Mesh(geo.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))
  mesh.frustumCulled = false
  mesh.renderOrder = -5
  return mesh
}
