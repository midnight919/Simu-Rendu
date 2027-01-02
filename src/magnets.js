import * as THREE from 'three'
import Module from 'manifold-3d'
import wasmDataUrl from 'virtual:manifold-wasm'

// ---------------------------------------------------------------------------
// Découpe booléenne étanche (Manifold WASM) pour les logements d'aimants
// ---------------------------------------------------------------------------
let manifoldPromise = null

function dataUrlToUint8Array(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function initManifold() {
  if (!manifoldPromise) {
    manifoldPromise = (async () => {
      const M = await Module({ wasmBinary: dataUrlToUint8Array(wasmDataUrl) })
      M.setup()
      return M
    })().catch((err) => {
      manifoldPromise = null
      throw err
    })
  }
  return manifoldPromise
}

/**
 * Réoriente les triangles d'un maillage fermé dont les normales sont incohérentes
 * (fréquent dans les STL), puis garantit un volume positif (orienté vers l'extérieur).
 */
function orientTriangles(verts, tri, numProp) {
  const numTri = tri.length / 3
  const edges = new Map()
  const edgeKey = (u, v) => (u < v ? `${u},${v}` : `${v},${u}`)
  for (let t = 0; t < numTri; t++) {
    const a = tri[3 * t], b = tri[3 * t + 1], c = tri[3 * t + 2]
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = edgeKey(u, v)
      let list = edges.get(key)
      if (!list) { list = []; edges.set(key, list) }
      list.push({ t, u, v })
    }
  }
  const flipped = new Uint8Array(numTri)
  const visited = new Uint8Array(numTri)
  const stack = []
  for (let start = 0; start < numTri; start++) {
    if (visited[start]) continue
    visited[start] = 1
    stack.push(start)
    while (stack.length) {
      const t = stack.pop()
      const a = tri[3 * t], b = tri[3 * t + 1], c = tri[3 * t + 2]
      const edgesT = flipped[t] ? [[a, c], [c, b], [b, a]] : [[a, b], [b, c], [c, a]]
      for (const [u, v] of edgesT) {
        const list = edges.get(edgeKey(u, v))
        if (!list || list.length !== 2) continue
        for (const e of list) {
          if (e.t === t || visited[e.t]) continue
          // L'arête commune doit être parcourue en sens opposé par le voisin
          flipped[e.t] = (e.u === u && e.v === v) ? 1 : 0
          visited[e.t] = 1
          stack.push(e.t)
        }
      }
    }
  }
  let volume6 = 0
  const ordered = new Array(tri.length)
  for (let t = 0; t < numTri; t++) {
    const i0 = 3 * t
    const a = tri[i0]
    const b = tri[flipped[t] ? i0 + 2 : i0 + 1]
    const c = tri[flipped[t] ? i0 + 1 : i0 + 2]
    ordered[i0] = a; ordered[i0 + 1] = b; ordered[i0 + 2] = c
    const pa = numProp * a, pb = numProp * b, pc = numProp * c
    volume6 += verts[pa] * (verts[pb + 1] * verts[pc + 2] - verts[pb + 2] * verts[pc + 1])
      + verts[pa + 1] * (verts[pb + 2] * verts[pc] - verts[pb] * verts[pc + 2])
      + verts[pa + 2] * (verts[pb] * verts[pc + 1] - verts[pb + 1] * verts[pc])
  }
  if (volume6 < 0) {
    for (let t = 0; t < numTri; t++) {
      const i1 = 3 * t + 1, i2 = 3 * t + 2
      const tmp = ordered[i1]; ordered[i1] = ordered[i2]; ordered[i2] = tmp
    }
  }
  return ordered
}

/**
 * Convertit une géométrie de triangles (position + couleur optionnelle) en solide
 * Manifold. Les sommets sont soudés par quantification pour tolérer les STL
 * exportés en triangles indépendants, et l'orientation est réparée si nécessaire.
 */
function geometryToManifold(M, geometry) {
  const pos = geometry.attributes.position
  const count = geometry.index ? geometry.index.count : pos.count
  const colorAttr = geometry.attributes.color
  const numProp = colorAttr ? 6 : 3
  const precision = 1e4
  const map = new Map()
  const verts = []
  const tri = []
  const getVi = (i) => {
    const vi = geometry.index ? geometry.index.getX(i) : i
    const x = pos.getX(vi), y = pos.getY(vi), z = pos.getZ(vi)
    const key = `${Math.round(x * precision)},${Math.round(y * precision)},${Math.round(z * precision)}`
    let id = map.get(key)
    if (id === undefined) {
      id = verts.length / numProp
      map.set(key, id)
      verts.push(x, y, z)
      if (colorAttr) verts.push(colorAttr.getX(vi), colorAttr.getY(vi), colorAttr.getZ(vi))
    }
    return id
  }
  for (let i = 0; i + 2 < count; i += 3) {
    const a = getVi(i), b = getVi(i + 1), c = getVi(i + 2)
    if (a !== b && b !== c && a !== c) tri.push(a, b, c)
  }
  if (tri.length < 3) throw new Error('géométrie vide')

  const ordered = orientTriangles(verts, tri, numProp)
  const mesh = new M.Mesh({
    numProp,
    vertProperties: new Float32Array(verts),
    triVerts: Uint32Array.from(ordered),
  })
  try {
    return new M.Manifold(mesh)
  } catch (err) {
    // Tentative de réparation des arêtes ouvertes avant d'abandonner
    try {
      return new M.Manifold(mesh.merge())
    } catch {
      throw new Error('le maillage n\'est pas un volume fermé (STL non étanche)')
    }
  }
}

function manifoldToGeometry(manifold, hasColor) {
  const out = manifold.getMesh()
  const numTri = out.numTri
  const numProp = out.numProp
  const positions = new Float32Array(numTri * 9)
  const colors = hasColor ? new Float32Array(numTri * 9) : null
  for (let t = 0; t < numTri; t++) {
    for (let k = 0; k < 3; k++) {
      const vi = out.triVerts[3 * t + k]
      const p = numProp * vi
      const d = 9 * t + 3 * k
      positions[d] = out.vertProperties[p]
      positions[d + 1] = out.vertProperties[p + 1]
      positions[d + 2] = out.vertProperties[p + 2]
      if (colors) {
        colors[d] = out.vertProperties[p + 3]
        colors[d + 1] = out.vertProperties[p + 4]
        colors[d + 2] = out.vertProperties[p + 5]
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  if (colors) geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

const UP = new THREE.Vector3(0, 1, 0)

/** Cylindre de découpe orienté selon `axis`, en coordonnées millimètres. */
function makeCutter(M, center, axis, radius, depth, overshoot, hasColor, colorAttr) {
  const height = depth + overshoot
  const g = new THREE.CylinderGeometry(radius, radius, height, 48).toNonIndexed()
  const q = new THREE.Quaternion().setFromUnitVectors(UP, axis)
  const m = new THREE.Matrix4().compose(center, q, new THREE.Vector3(1, 1, 1))
  g.applyMatrix4(m)
  if (hasColor) {
    const count = g.attributes.position.count
    const rgba = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      rgba[i * 3] = colorAttr.getX(i)
      rgba[i * 3 + 1] = colorAttr.getY(i)
      rgba[i * 3 + 2] = colorAttr.getZ(i)
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgba, 3))
  }
  const cutter = geometryToManifold(M, g)
  g.dispose()
  return cutter
}

/**
 * Perce les logements d'aimants d'une pièce dans une géométrie déjà exprimée
 * en millimètres (espace scène converti par l'appelant).
 * `magnets` : emplacements concernant cette pièce, `mmPerSceneUnit` : 1/globalScale.
 */
export async function applyMagnetCuts(geometry, model, magnets, mmPerSceneUnit) {
  if (!magnets.length) return geometry
  const M = await initManifold()
  let part = null
  try {
    part = geometryToManifold(M, geometry)
    const hasColor = Boolean(geometry.attributes.color)
    const sampleColor = hasColor
      ? [geometry.attributes.color.getX(0), geometry.attributes.color.getY(0), geometry.attributes.color.getZ(0)]
      : [0, 0, 0]
    const axis = new THREE.Vector3()
    const center = new THREE.Vector3()
    const offset = new THREE.Vector3()

    for (const mag of magnets) {
      const radius = (mag.diameter + mag.clearance) / 2
      axis.fromArray(mag.axis).normalize()
      center.fromArray(mag.center).multiplyScalar(mmPerSceneUnit)
      const sides = []
      if (mag.modelA === model.id) sides.push({ depth: mag.depthA, sign: -1 })
      if (mag.modelB === model.id) sides.push({ depth: mag.depthB, sign: +1 })

      for (const side of sides) {
        if (!(side.depth > 0) || !(radius > 0)) continue
        // Le cylindre déborde de 0,6 mm de l'interface pour ouvrir proprement la face.
        // `bridge` prolonge le cylindre jusqu'à la face d'origine si l'aimant a été
        // décalé ou si les deux faces ne sont pas exactement jointives.
        const overshoot = 0.6
        const face = side.sign < 0 ? mag.faceA : mag.faceB
        let bridge = 0
        if (face) {
          const dir = axis.clone().multiplyScalar(side.sign)
          const along = new THREE.Vector3().fromArray(face)
            .multiplyScalar(mmPerSceneUnit).sub(center).dot(dir)
          if (along > 0) bridge = along
        }
        const dir = axis.clone().multiplyScalar(side.sign)
        const height = bridge + side.depth + overshoot
        offset.copy(dir).multiplyScalar((bridge + side.depth - overshoot) / 2)

        const cutter = makeCutter(
          M,
          center.clone().add(offset),
          dir,
          radius,
          side.depth + bridge,
          overshoot,
          hasColor,
          { getX: () => sampleColor[0], getY: () => sampleColor[1], getZ: () => sampleColor[2] },
        )
        const next = part.subtract(cutter)
        cutter.delete()
        part.delete()
        part = next
      }
    }

    const result = manifoldToGeometry(part, hasColor)
    part.delete()
    geometry.dispose()
    return result
  } catch (err) {
    if (part) part.delete()
    throw new Error(`Logement d'aimant impossible sur « ${model.name} » : ${err.message}`)
  }
}
