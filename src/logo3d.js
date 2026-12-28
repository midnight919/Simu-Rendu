import * as THREE from 'three'
import ClipperLib from 'clipper-lib'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { parseSvgShapes, tagShape } from './svg.js'

// ---------------------------------------------------------------------------
// Découpage 2D d'un logo SVG (découpe rectangulaire, organisation en pièces)
// ---------------------------------------------------------------------------
function clipPolygonToRect(poly, minX, maxX, minY, maxY) {
  const clipEdge = (pts, inside, intersect) => {
    if (!pts.length) return []
    const out = []
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i]
      const prev = pts[(i + pts.length - 1) % pts.length]
      const curIn = inside(cur)
      const prevIn = inside(prev)
      if (curIn) {
        if (!prevIn) out.push(intersect(prev, cur))
        out.push(cur)
      } else if (prevIn) {
        out.push(intersect(prev, cur))
      }
    }
    return out
  }

  let result = poly
  result = clipEdge(result, (p) => p.x >= minX,
    (a, b) => new THREE.Vector2(minX, a.y + (b.y - a.y) * (minX - a.x) / (b.x - a.x || 1e-12)))
  result = clipEdge(result, (p) => p.x <= maxX,
    (a, b) => new THREE.Vector2(maxX, a.y + (b.y - a.y) * (maxX - a.x) / (b.x - a.x || 1e-12)))
  result = clipEdge(result, (p) => p.y >= minY,
    (a, b) => new THREE.Vector2(a.x + (b.x - a.x) * (minY - a.y) / (b.y - a.y || 1e-12), minY))
  result = clipEdge(result, (p) => p.y <= maxY,
    (a, b) => new THREE.Vector2(a.x + (b.x - a.x) * (maxY - a.y) / (b.y - a.y || 1e-12), maxY))
  return result
}

function polygonArea(poly) {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area) * 0.5
}

function ensureWinding(poly, clockwise) {
  const isCW = THREE.ShapeUtils.isClockWise(poly)
  return isCW === clockwise ? poly : poly.slice().reverse()
}

// ---------------------------------------------------------------------------
// Contour réel de la face avant d'une pièce (trous et découpes compris)
// ---------------------------------------------------------------------------
const CLIP_SCALE = 1e4
const { Clipper, ClipType, PolyType, PolyFillType, PolyTree, Paths, JS } = ClipperLib

const toClip = (p) => ({ X: Math.round(p.x * CLIP_SCALE), Y: Math.round(p.y * CLIP_SCALE) })
const fromClip = (p) => new THREE.Vector2(p.X / CLIP_SCALE, p.Y / CLIP_SCALE)

function unionPaths(paths) {
  const clipper = new Clipper()
  const result = new Paths()
  if (paths.length) clipper.AddPaths(paths, PolyType.ptSubject, true)
  clipper.Execute(ClipType.ctUnion, result, PolyFillType.pftNonZero, PolyFillType.pftNonZero)
  return result
}

const areaOf = (paths) => Math.abs(paths.reduce((s, p) => s + Clipper.Area(p), 0))

export function frontFaceRegion(object3D, planeOrigin, U, V, N, maxN) {
  object3D.updateMatrixWorld(true)
  const pos = object3D.geometry.attributes.position
  const index = object3D.geometry.index
  const count = index ? index.count : pos.count
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const normal = new THREE.Vector3()
  const edge = new THREE.Vector3()
  const top = [] // triangles plats au niveau le plus haut
  const facing = [] // tous ceux tournés vers le logo

  for (let i = 0; i + 2 < count; i += 3) {
    p.forEach((v, k) => v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k)
      .applyMatrix4(object3D.matrixWorld).sub(planeOrigin))
    normal.subVectors(p[1], p[0]).cross(edge.subVectors(p[2], p[0])).normalize()
    const facingN = normal.dot(N)
    if (facingN < 0.05) continue
    const path = p.map((v) => toClip({ x: v.dot(U), y: v.dot(V) }))
    if (!Clipper.Orientation(path)) path.reverse()
    facing.push(path)
    if (facingN > 0.99 && p.every((v) => v.dot(N) > maxN - 0.05)) top.push(path)
  }

  const flat = unionPaths(top)
  const silhouette = unionPaths(facing)
  // Surface bombée ou en pointe : la zone plate est minime, on prend la silhouette
  return areaOf(flat) > areaOf(silhouette) * 0.1 ? flat : silhouette
}

/** Intersection d'une forme (contour + trous) avec la région : liste de THREE.Shape. */
function intersectWithRegion(outer, holes, region) {
  const clipper = new Clipper()
  clipper.AddPaths([outer, ...holes].map((ring) => ring.map(toClip)), PolyType.ptSubject, true)
  clipper.AddPaths(region, PolyType.ptClip, true)
  const tree = new PolyTree()
  clipper.StrictlySimple = true
  clipper.Execute(ClipType.ctIntersection, tree, PolyFillType.pftEvenOdd, PolyFillType.pftNonZero)
  return JS.PolyTreeToExPolygons(tree)
    .filter((ex) => Math.abs(Clipper.Area(ex.outer)) > CLIP_SCALE * CLIP_SCALE * 1e-4)
    .map((ex) => {
      const shape = new THREE.Shape(ex.outer.map(fromClip))
      shape.holes = ex.holes.map((hole) => new THREE.Path(hole.map(fromClip)))
      return shape
    })
}

/**
 * Construit le relief 3D d'un logo découpé à l'emprise d'une pièce (ou d'un décalque).
 *
 * `planeOrigin` : centre du logo en monde (u=0, v=0)
 * `U, V, N` : base orthonormée du plan du logo en monde (N = normale sortante)
 * `clip` : { minU, maxU, minV, maxV } en coordonnées relatives à planeOrigin
 * `baseDepth` : position le long de N où commence l'extrusion (en monde)
 * `depth` : épaisseur du relief (en unités de la scène)
 * `targetMatrixInv` : matrice pour ramener la géométrie dans l'espace local de la pièce
 */
export function buildClippedLogoGeometry({
  svgText,
  logoWidth,
  planeOrigin,
  U,
  V,
  N,
  clip,
  baseDepth,
  depth,
  targetMatrixInv = null,
  curveDivisions = 6,
  region = null, // contour réel de la pièce (frontFaceRegion)
}) {
  const parsed = parseSvgShapes(svgText)
  const scale = logoWidth / parsed.width
  const eps = Math.max(logoWidth * 1e-5, 1e-4)
  const minU = clip.minU + eps
  const maxU = clip.maxU - eps
  const minV = clip.minV + eps
  const maxV = clip.maxV - eps
  if (maxU <= minU || maxV <= minV) return null

  const centerX = parsed.minX + parsed.width / 2
  const centerY = parsed.minY + parsed.height / 2
  const toPlane = (p) => new THREE.Vector2(
    (p.x - centerX) * scale,
    (centerY - p.y) * scale,
  )

  const geometries = []
  for (const [shapeIndex, shape] of parsed.shapes.entries()) {
    const pts = shape.extractPoints(curveDivisions)
    const outer = clipPolygonToRect(
      pts.shape.map(toPlane), minU, maxU, minV, maxV,
    )
    if (outer.length < 3 || polygonArea(outer) < 1e-6) continue

    const holes = []
    for (const hole of pts.holes) {
      const clippedHole = clipPolygonToRect(
        hole.map(toPlane), minU, maxU, minV, maxV,
      )
      if (clippedHole.length >= 3 && polygonArea(clippedHole) > 1e-6) {
        const pts = ensureWinding(clippedHole, true)
        const holePath = new THREE.Path()
        holePath.moveTo(pts[0].x, pts[0].y)
        for (let i = 1; i < pts.length; i++) holePath.lineTo(pts[i].x, pts[i].y)
        holePath.closePath()
        holes.push(holePath)
      }
    }

    const s = new THREE.Shape(ensureWinding(outer, false))
    s.holes = holes
    const parts = region
      ? intersectWithRegion(outer, holes.map((h) => h.getPoints(1)), region)
      : [s]
    for (const part of parts) {
      const g = new THREE.ExtrudeGeometry(part, {
        depth,
        bevelEnabled: false,
        curveSegments: 1,
        steps: 1,
      })
      tagShape(g, shapeIndex)
      geometries.push(g)
    }
  }
  if (!geometries.length) return null

  const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false)
  if (geometries.length > 1) geometries.forEach((g) => g.dispose())
  if (!geometry.attributes.position || geometry.attributes.position.count === 0) {
    geometry.dispose()
    return null
  }

  const planeMatrix = new THREE.Matrix4().makeBasis(U, V, N)
  planeMatrix.setPosition(planeOrigin.clone().addScaledVector(N, baseDepth))
  if (targetMatrixInv) planeMatrix.premultiply(targetMatrixInv)
  geometry.applyMatrix4(planeMatrix)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * Emprise 2D d'un modèle dans le repère du plan du logo, et profondeur de sa face avant.
 */
export function projectBoundsOnPlane(object3D, planeOrigin, U, V, N) {
  object3D.updateMatrixWorld(true)
  const pos = object3D.geometry.attributes.position
  let minU = Infinity, maxU = -Infinity
  let minV = Infinity, maxV = -Infinity
  let maxN = -Infinity
  const p = new THREE.Vector3()
  const rel = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(object3D.matrixWorld)
    rel.subVectors(p, planeOrigin)
    const u = rel.dot(U)
    const v = rel.dot(V)
    const n = rel.dot(N)
    if (u < minU) minU = u
    if (u > maxU) maxU = u
    if (v < minV) minV = v
    if (v > maxV) maxV = v
    if (n > maxN) maxN = n
  }
  return { minU, maxU, minV, maxV, maxN }
}

// ---------------------------------------------------------------------------
// Export STL binaire
// ---------------------------------------------------------------------------
export function buildBinaryStl(geometries, headerText = 'Simu Rendu') {
  let triangleCount = 0
  for (const g of geometries) {
    triangleCount += (g.index ? g.index.count : g.attributes.position.count) / 3
  }
  triangleCount = Math.floor(triangleCount)

  const buffer = new ArrayBuffer(84 + triangleCount * 50)
  const view = new DataView(buffer)
  const header = headerText.slice(0, 80)
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i) & 0xff)
  view.setUint32(80, triangleCount, true)

  let offset = 84
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const ab = new THREE.Vector3()
  const ac = new THREE.Vector3()
  const n = new THREE.Vector3()
  const getVertex = (g, idx) => {
    const vi = g.index ? g.index.getX(idx) : idx
    return new THREE.Vector3().fromBufferAttribute(g.attributes.position, vi)
  }

  for (const g of geometries) {
    const count = g.index ? g.index.count : g.attributes.position.count
    for (let i = 0; i < count; i += 3) {
      a.copy(getVertex(g, i))
      b.copy(getVertex(g, i + 1))
      c.copy(getVertex(g, i + 2))
      n.subVectors(b, a).cross(ac.subVectors(c, a)).normalize()
      view.setFloat32(offset, n.x, true); offset += 4
      view.setFloat32(offset, n.y, true); offset += 4
      view.setFloat32(offset, n.z, true); offset += 4
      for (const v of [a, b, c]) {
        view.setFloat32(offset, v.x, true); offset += 4
        view.setFloat32(offset, v.y, true); offset += 4
        view.setFloat32(offset, v.z, true); offset += 4
      }
      view.setUint16(offset, 0, true); offset += 2
    }
  }
  return new Blob([buffer], { type: 'model/stl' })
}

// ---------------------------------------------------------------------------
// ZIP minimal (method "store") pour générer un 3MF sans dépendance externe
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function utf8(str) {
  return new TextEncoder().encode(str)
}

function dosTimeDate(date) {
  const time = ((date.getHours() & 31) << 11) | ((date.getMinutes() & 63) << 5) | ((date.getSeconds() >> 1) & 31)
  const dosDate = (((date.getFullYear() - 1980) & 127) << 9) | (((date.getMonth() + 1) & 15) << 5) | (date.getDate() & 31)
  return { time, dosDate }
}

export function createZip(entries) {
  const { time, dosDate } = dosTimeDate(new Date())
  const localParts = []
  const centralParts = []
  let offset = 0

  for (const { name, content } of entries) {
    const nameBytes = utf8(name)
    const data = typeof content === 'string' ? utf8(content) : content
    const crc = crc32(data)

    const local = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true) // UTF-8
    lv.setUint16(8, 0, true) // store
    lv.setUint16(10, time, true)
    lv.setUint16(12, dosDate, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    local.set(nameBytes, 30)

    localParts.push(local, data)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, time, true)
    cv.setUint16(14, dosDate, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centralParts.push(central)

    offset += local.length + data.length
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  return new Blob([...localParts, ...centralParts, end], { type: 'model/3mf' })
}

function xmlEscape(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[c])
}

/**
 * Construit un fichier 3MF multi-objets à partir de géométries en millimètres.
 * `objects`: [{ name, geometry, color }]
 */
export function build3mf(objects) {
  const resources = []
  const build = []
  let id = 1
  for (const obj of objects) {
    const g = obj.geometry
    const pos = g.attributes.position
    const count = g.index ? g.index.count : pos.count
    const vMap = new Map()
    const vertices = []
    const triangles = []
    const materials = [] // couleurs distinctes de la pièce
    const triMaterial = []
    const colorAttr = g.attributes.color
    const getVi = (srcIdx) => {
      const vi = g.index ? g.index.getX(srcIdx) : srcIdx
      const key = `${pos.getX(vi).toFixed(5)},${pos.getY(vi).toFixed(5)},${pos.getZ(vi).toFixed(5)}`
      if (!vMap.has(key)) {
        vMap.set(key, vertices.length / 3)
        vertices.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi))
      }
      return vMap.get(key)
    }
    for (let i = 0; i < count; i += 3) {
      const v1 = getVi(i)
      const v2 = getVi(i + 1)
      const v3 = getVi(i + 2)
      if (v1 === v2 || v2 === v3 || v1 === v3) continue
      triangles.push(v1, v2, v3)
      let hex = (obj.color || '#d9d9d9').replace('#', '')
      if (colorAttr) {
        const vi = g.index ? g.index.getX(i) : i
        hex = new THREE.Color(colorAttr.getX(vi), colorAttr.getY(vi), colorAttr.getZ(vi)).getHexString()
      }
      if (!materials.includes(hex)) materials.push(hex)
      triMaterial.push(materials.indexOf(hex))
    }
    if (!triangles.length) continue

    const vertsXml = []
    for (let i = 0; i < vertices.length; i += 3) {
      vertsXml.push(`<vertex x="${vertices[i].toFixed(5)}" y="${vertices[i + 1].toFixed(5)}" z="${vertices[i + 2].toFixed(5)}"/>`)
    }
    const trisXml = []
    for (let i = 0; i < triangles.length; i += 3) {
      trisXml.push(`<triangle v1="${triangles[i]}" v2="${triangles[i + 1]}" v3="${triangles[i + 2]}" p1="${triMaterial[i / 3]}"/>`)
    }

    const materialsId = id++
    const bases = materials.map((hex) => `<base name="#${hex}" displaycolor="#${hex.toUpperCase()}FF"/>`)
    resources.push(
      `<basematerials id="${materialsId}">${bases.join('')}</basematerials>` +
      `<object id="${id}" name="${xmlEscape(obj.name)}" type="model" pid="${materialsId}" pindex="0">` +
      `<mesh><vertices>${vertsXml.join('')}</vertices><triangles>${trisXml.join('')}</triangles></mesh>` +
      `</object>`,
    )
    build.push(`<item objectid="${id}"/>`)
    id++
  }

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<model unit="millimeter" xml:lang="fr-FR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n` +
    `<resources>${resources.join('')}</resources>\n` +
    `<build>${build.join('')}</build>\n` +
    `</model>\n`

  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n` +
    `<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n` +
    `</Types>\n`

  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n` +
    `<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n` +
    `</Relationships>\n`

  return createZip([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rels },
    { name: '3D/3dmodel.model', content: modelXml },
  ])
}

/**
 * Récupère la géométrie d'un modèle + de ses reliefs de logo incorporés,
 * dans l'espace de la scène (positions de triangles, sans index).
 */
export function worldGeometryOf(root) {
  root.updateMatrixWorld(true)
  const pieces = []
  const colorPieces = []
  let total = 0
  const v = new THREE.Vector3()

  const collect = (mesh) => {
    const g = mesh.geometry
    if (!g?.attributes?.position) return
    const pos = g.attributes.position
    const idx = g.index
    const count = idx ? idx.count : pos.count
    const arr = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const paint = g.attributes.paint
    const base = mesh.material.color
    for (let i = 0; i < count; i++) {
      const vi = idx ? idx.getX(i) : i
      v.fromBufferAttribute(pos, vi).applyMatrix4(mesh.matrixWorld)
      arr[i * 3] = v.x
      arr[i * 3 + 1] = v.y
      arr[i * 3 + 2] = v.z
      const painted = paint && paint.getW(vi) > 0.5
      colors[i * 3] = painted ? paint.getX(vi) : base.r
      colors[i * 3 + 1] = painted ? paint.getY(vi) : base.g
      colors[i * 3 + 2] = painted ? paint.getZ(vi) : base.b
    }
    pieces.push(arr)
    colorPieces.push(colors)
    total += count
  }

  collect(root)
  for (const child of root.children) {
    if (child.isMesh && child.userData.incorporatedLogo) collect(child)
  }

  const merged = new Float32Array(total * 3)
  let offset = 0
  for (const p of pieces) {
    merged.set(p, offset)
    offset += p.length
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(merged, 3))
  const mergedColors = new Float32Array(total * 3)
  let colorOffset = 0
  for (const c of colorPieces) {
    mergedColors.set(c, colorOffset)
    colorOffset += c.length
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(mergedColors, 3))
  return geometry
}

/** Regroupe plusieurs fichiers STL dans une archive ZIP. */
export async function buildStlZip(entries) {
  const resolved = []
  for (const e of entries) {
    const content = e.blob instanceof Blob
      ? new Uint8Array(await e.blob.arrayBuffer())
      : e.blob
    resolved.push({ name: e.name, content })
  }
  return createZip(resolved)
}
