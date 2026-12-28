import * as THREE from 'three'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function isNearWhite(hex) {
  if (!hex || typeof hex !== 'string') return false
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return false
  let r, g, b
  const h = m[1]
  if (h.length === 3) {
    r = parseInt(h[0] + h[0], 16)
    g = parseInt(h[1] + h[1], 16)
    b = parseInt(h[2] + h[2], 16)
  } else {
    r = parseInt(h.slice(0, 2), 16)
    g = parseInt(h.slice(2, 4), 16)
    b = parseInt(h.slice(4, 6), 16)
  }
  return r > 235 && g > 235 && b > 235
}

function shapeBounds(shape) {
  const box = new THREE.Box2()
  shape.curves.forEach((curve) => {
    curve.getPoints(12).forEach((p) => box.expandByPoint(p))
  })
  return box
}

/**
 * Analyse un SVG et retourne ses formes 2D ainsi que ses dimensions.
 * `excludeBackground` écarte les grands rectangles blancs de fond souvent présents
 * dans les SVG exportés depuis Illustrator / Inkscape (ils ne doivent pas être extrudés).
 */
export function parseSvgShapes(svgText, { excludeBackground = true } = {}) {
  const loader = new SVGLoader()
  const data = loader.parse(svgText)
  const entries = []
  for (const path of data.paths) {
    const style = path.userData?.style || {}
    const fill = style.fill
    if (!fill || fill === 'none') continue
    for (const shape of path.toShapes()) {
      entries.push({ shape, fill, box: shapeBounds(shape) })
    }
  }
  if (!entries.length) throw new Error('Aucune forme exploitable trouvée dans le SVG.')

  const total = new THREE.Box2()
  entries.forEach((e) => total.union(e.box))
  const totalW = Math.max(total.max.x - total.min.x, 1e-6)
  const totalH = Math.max(total.max.y - total.min.y, 1e-6)

  let kept = entries
  if (excludeBackground) {
    const filtered = entries.filter((e) => {
      const w = e.box.max.x - e.box.min.x
      const h = e.box.max.y - e.box.min.y
      const coversMost = (w * h) / (totalW * totalH) > 0.7 &&
        w > totalW * 0.8 && h > totalH * 0.8
      return !(coversMost && isNearWhite(e.fill))
    })
    if (filtered.length) kept = filtered
  }

  const box = new THREE.Box2()
  kept.forEach((e) => box.union(e.box))
  const width = Math.max(box.max.x - box.min.x, 1e-6)
  const height = Math.max(box.max.y - box.min.y, 1e-6)
  return {
    shapes: kept.map((e) => e.shape),
    width,
    height,
    aspect: width / height,
    minX: box.min.x,
    minY: box.min.y,
  }
}

// ---------------------------------------------------------------------------
// Peinture par élément : chaque sommet connaît sa forme SVG (shapeId) et sa
// couleur de peinture (paint = r, g, b, activée)
// ---------------------------------------------------------------------------
export function tagShape(geometry, shapeIndex) {
  const n = geometry.attributes.position.count
  geometry.setAttribute('shapeId', new THREE.BufferAttribute(new Float32Array(n).fill(shapeIndex), 1))
  geometry.setAttribute('paint', new THREE.BufferAttribute(new Float32Array(n * 4), 4))
}

export function setPaint(geometry, paint = {}) {
  const ids = geometry.attributes.shapeId
  const attr = geometry.attributes.paint
  if (!ids || !attr) return
  const colors = new Map(Object.entries(paint).map(([i, hex]) => [Number(i), new THREE.Color(hex)]))
  for (let v = 0; v < ids.count; v++) {
    const c = colors.get(ids.getX(v))
    if (c) attr.setXYZW(v, c.r, c.g, c.b, 1)
    else attr.setXYZW(v, 0, 0, 0, 0)
  }
  attr.needsUpdate = true
}

/** La couleur peinte remplace la couleur du matériau, élément par élément. */
export function enablePaint(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute vec4 paint;\nvarying vec4 vPaint;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = paint;')
    shader.fragmentShader = 'varying vec4 vPaint;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vPaint.rgb, vPaint.a);')
  }
}

function reverseWinding(geometry) {
  for (const attr of Object.values(geometry.attributes)) {
    const itemSize = attr.itemSize
    for (let i = 0; i < attr.count; i += 3) {
      for (let k = 0; k < itemSize; k++) {
        const a = (i + 1) * itemSize + k
        const b = (i + 2) * itemSize + k
        const tmp = attr.array[a]
        attr.array[a] = attr.array[b]
        attr.array[b] = tmp
      }
    }
    attr.needsUpdate = true
  }
}

/**
 * Construit la géométrie 3D extrudée d'un logo SVG.
 * `targetSize` = plus grande dimension XY dans l'unité de la scène.
 * `thicknessRatio` = épaisseur relative à `targetSize` (ex. 0.08 = 8 %).
 */
export function buildExtrudedSvgGeometry(shapes, width, height, targetSize, thicknessRatio) {
  const maxDim = Math.max(width, height)
  const depth = Math.max(maxDim * thicknessRatio, 0.001)
  const bevel = depth * 0.12

  const geometries = shapes.map((shape) =>
    new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 12,
      steps: 1,
    }),
  )
  geometries.forEach(tagShape)
  const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false)
  if (geometries.length > 1) geometries.forEach((g) => g.dispose())

  // Le SVG a l'axe Y vers le bas : on retourne, puis on normalise la taille
  geometry.scale(1, -1, 1)
  reverseWinding(geometry)
  const scale = targetSize / maxDim
  geometry.scale(scale, scale, scale)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  const center = new THREE.Vector3()
  box.getCenter(center)
  geometry.translate(-center.x, -center.y, -box.min.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * Rasterise un SVG en CanvasTexture (avec transparence) pour un décalque.
 */
export function svgToTexture(svgText, maxSize = 1024) {
  return new Promise((resolve, reject) => {
    const { width, height, aspect } = parseSvgShapes(svgText, { excludeBackground: false })
    // Certains SVG n'ont pas de width/height explicite : on l'ajoute pour le <img>
    let normalized = svgText
    if (!/<svg[^>]*\swidth\s*=/i.test(svgText) || !/<svg[^>]*\sheight\s*=/i.test(svgText)) {
      normalized = svgText.replace(/<svg\b/i,
        `<svg width="${Math.round(width)}" height="${Math.round(height)}"`,
      )
    }

    const blob = new Blob([normalized], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      let cw = maxSize
      let ch = Math.round(maxSize / aspect)
      if (ch > maxSize) {
        ch = maxSize
        cw = Math.round(maxSize * aspect)
      }
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, cw)
      canvas.height = Math.max(1, ch)
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)

      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = 8
      resolve({ texture, aspect })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Impossible de rasteriser le SVG.'))
    }
    img.src = url
  })
}

/**
 * Projette un logo 2D sur la surface d'un modèle (face plane ou courbe).
 * La géométrie est ramenée dans l'espace local du modèle pour suivre ses transformations.
 */
export function createDecalMesh(targetMesh, face, texture, aspect, size, frame = null) {
  const q = frame
    ? new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(frame.U, frame.V, frame.N),
      )
    : new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        face.normal.clone().normalize(),
      )
  const orientation = new THREE.Euler().setFromQuaternion(q)
  const projectorSize = new THREE.Vector3(
    size,
    Math.max(size / aspect, 0.1),
    Math.max(size * 0.5, 6),
  )

  targetMesh.updateMatrixWorld(true)
  const geometry = new DecalGeometry(targetMesh, face.center, orientation, projectorSize)
  if (!geometry.attributes.position || geometry.attributes.position.count === 0) {
    geometry.dispose()
    throw new Error('Le décalque ne touche aucune surface du modèle.')
  }
  geometry.applyMatrix4(targetMesh.matrixWorld.clone().invert())

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    roughness: 0.45,
    metalness: 0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })

  const decalMesh = new THREE.Mesh(geometry, material)
  decalMesh.renderOrder = 3
  decalMesh.castShadow = false
  decalMesh.receiveShadow = false
  targetMesh.add(decalMesh)
  return decalMesh
}
