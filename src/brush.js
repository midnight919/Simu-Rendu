import * as THREE from 'three'

const MAX_TRIANGLES = 600000

// Découpe les triangles sous le pinceau. La décision ne dépend que de l'arête :
// deux triangles voisins sont coupés au même endroit, le maillage reste fermé.
// Seuls les triangles concernés sont recalculés, les autres sont recopiés en bloc.
function refine(geometry, needsSplit) {
  const names = Object.keys(geometry.attributes)
  const sizes = names.map((n) => geometry.attributes[n].itemSize)
  const data = names.map((n) => geometry.attributes[n].array)
  const posIndex = names.indexOf('position')
  const posAt = sizes.slice(0, posIndex).reduce((s, v) => s + v, 0)
  const pos = data[posIndex]
  const count = geometry.attributes.position.count

  const touched = []
  for (let i = 0; i < count; i += 3) {
    const a = i * 3, b = a + 3, c = a + 6
    if (needsSplit(pos[a], pos[a + 1], pos[a + 2], pos[b], pos[b + 1], pos[b + 2]) ||
        needsSplit(pos[b], pos[b + 1], pos[b + 2], pos[c], pos[c + 1], pos[c + 2]) ||
        needsSplit(pos[c], pos[c + 1], pos[c + 2], pos[a], pos[a + 1], pos[a + 2])) touched.push(i)
  }
  if (!touched.length || count / 3 >= MAX_TRIANGLES) return

  const read = (i) => {
    const v = []
    for (let k = 0; k < data.length; k++) {
      for (let j = 0; j < sizes[k]; j++) v.push(data[k][i * sizes[k] + j])
    }
    return v
  }
  const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2)
  const split = (a, b) => needsSplit(
    a[posAt], a[posAt + 1], a[posAt + 2], b[posAt], b[posAt + 1], b[posAt + 2],
  )
  let total = count / 3

  const cut = (a, b, c, depth, out) => {
    const s = depth < 14 && total < MAX_TRIANGLES ? [split(a, b), split(b, c), split(c, a)] : null
    const n = s ? s[0] + s[1] + s[2] : 0
    if (!n) {
      out.push([a, b, c])
      return
    }
    total += n
    let parts
    if (n === 3) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
      parts = [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
    } else {
      // on tourne le triangle pour que pq soit coupée (et qt si deux arêtes)
      const r = n === 1 ? s.indexOf(true) : (s.indexOf(false) + 1) % 3
      const [p, q, t] = [[a, b, c], [b, c, a], [c, a, b]][r]
      const pq = mid(p, q)
      if (n === 1) parts = [[p, pq, t], [pq, q, t]]
      else {
        const qt = mid(q, t)
        parts = [[pq, q, qt], [p, pq, qt], [p, qt, t]]
      }
    }
    for (const [x, y, z] of parts) cut(x, y, z, depth + 1, out)
  }

  const inPlace = [] // le triangle i garde l'indice i (faces déjà sélectionnées)
  const extra = []
  for (const i of touched) {
    const out = []
    cut(read(i), read(i + 1), read(i + 2), 0, out)
    inPlace.push([i, out[0]])
    for (let k = 1; k < out.length; k++) extra.push(out[k])
  }

  geometry.dispose()
  let offset = 0
  names.forEach((name, k) => {
    const size = sizes[k]
    const array = new Float32Array((count + extra.length * 3) * size)
    array.set(data[k])
    let w = 0
    const write = (tri) => {
      for (const v of tri) for (let j = 0; j < size; j++) array[w++] = v[offset + j]
    }
    for (const [i, tri] of inPlace) {
      w = i * size
      write(tri)
    }
    w = count * size
    extra.forEach(write)
    geometry.setAttribute(name, new THREE.BufferAttribute(array, size))
    offset += size
  })
}

/**
 * Peint un trait continu (en coordonnées locales de la géométrie), en une seule passe.
 * `points` : suite de THREE.Vector3 reliés entre eux.
 * `axis` : pinceau cylindrique le long de cet axe (logo multi-pièces), sinon sphérique.
 * `color` : null = gomme.
 */
export function brushStroke(geometry, { points, radius, color, axis = null }) {
  if (!points.length) return
  // Avec un axe, on travaille sur le plan perpendiculaire
  const flat = axis
    ? points.map((p) => p.clone().addScaledVector(axis, -p.dot(axis)))
    : points
  const ax = axis ? axis.x : 0, ay = axis ? axis.y : 0, az = axis ? axis.z : 0
  const segments = []
  for (let i = 0; i < Math.max(1, flat.length - 1); i++) {
    const a = flat[i]
    const b = flat[i + 1] || a
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
    segments.push([a.x, a.y, a.z, dx, dy, dz, dx * dx + dy * dy + dz * dz])
  }
  const box = new THREE.Box3().setFromPoints(flat)

  // Vrai si le point est à moins de `limit` du trait
  const near = (x, y, z, limit) => {
    if (axis) {
      const d = x * ax + y * ay + z * az
      x -= d * ax; y -= d * ay; z -= d * az
    }
    if (x < box.min.x - limit || x > box.max.x + limit ||
        y < box.min.y - limit || y > box.max.y + limit ||
        z < box.min.z - limit || z > box.max.z + limit) return false
    for (const [sx, sy, sz, dx, dy, dz, l] of segments) {
      let t = l ? ((x - sx) * dx + (y - sy) * dy + (z - sz) * dz) / l : 0
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const u = x - sx - t * dx, v = y - sy - t * dy, w = z - sz - t * dz
      if (u * u + v * v + w * w <= limit * limit) return true
    }
    return false
  }

  const step = radius / 4
  refine(geometry, (x1, y1, z1, x2, y2, z2) => {
    const dx = x1 - x2, dy = y1 - y2, dz = z1 - z2
    const squared = dx * dx + dy * dy + dz * dz
    if (squared <= step * step) return false
    return near((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, radius + 0.6 * Math.sqrt(squared))
  })

  const pos = geometry.attributes.position.array
  const paint = geometry.attributes.paint
  const c = color ? new THREE.Color(color) : null
  let painted = false
  for (let i = 0; i < paint.count; i += 3) {
    const k = i * 3
    if (!near(
      (pos[k] + pos[k + 3] + pos[k + 6]) / 3,
      (pos[k + 1] + pos[k + 4] + pos[k + 7]) / 3,
      (pos[k + 2] + pos[k + 5] + pos[k + 8]) / 3,
      radius,
    )) continue
    painted = true
    for (let v = i; v < i + 3; v++) {
      if (c) paint.setXYZW(v, c.r, c.g, c.b, 1)
      else paint.setXYZW(v, 0, 0, 0, 0)
    }
  }
  if (painted) paint.needsUpdate = true
}
