// Génère un fichier HTML autonome : le client fait tourner la pièce dans son navigateur.
const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/'

function toBase64(typed) {
  const bytes = new Uint8Array(typed.buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

// Positions sur 16 bits et couleurs sur 8 bits pour garder un fichier léger
function pack({ geometry, roughness, metalness }) {
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  const size = [max.x - min.x || 1, max.y - min.y || 1, max.z - min.z || 1]
  const origin = [min.x, min.y, min.z]
  const pos = geometry.attributes.position.array
  const col = geometry.attributes.color.array
  const p = new Uint16Array(pos.length)
  const c = new Uint8Array(col.length)
  for (let i = 0; i < pos.length; i++) {
    p[i] = Math.round((pos[i] - origin[i % 3]) / size[i % 3] * 65535)
    c[i] = Math.round(Math.min(1, col[i]) * 255)
  }
  return { origin, size, p: toBase64(p), c: toBase64(c), roughness, metalness }
}

const VIEWER = `
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const data = JSON.parse(document.getElementById('data').textContent)
const bytes = (s) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0))

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = THREE.NoToneMapping
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(data.background)
const envMap = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.add(new THREE.HemisphereLight(0xffffff, 0xc7ccd6, 1.45))
const light = new THREE.DirectionalLight(0xffffff, 1.5)
light.position.set(0.8, 1, 1.1)
scene.add(light)

const group = new THREE.Group()
for (const part of data.parts) {
  const q = new Uint16Array(bytes(part.p).buffer)
  const pos = new Float32Array(q.length)
  for (let i = 0; i < q.length; i++) pos[i] = part.origin[i % 3] + q[i] / 65535 * part.size[i % 3]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(bytes(part.c), 3, true))
  g.computeVertexNormals()
  group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    vertexColors: true, envMap, envMapIntensity: 0.15, roughness: part.roughness, metalness: part.metalness, side: THREE.DoubleSide,
  })))
}
scene.add(group)

const box = new THREE.Box3().setFromObject(group)
const center = box.getCenter(new THREE.Vector3())
const size = box.getSize(new THREE.Vector3())
const radius = Math.max(size.length() / 2, 1)

const camera = new THREE.PerspectiveCamera(40, 1, radius / 100, radius * 50)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.copy(center)
controls.enableDamping = true
controls.autoRotate = true
controls.addEventListener('start', () => { controls.autoRotate = false })

function resize() {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()
const fit = radius / Math.sin(THREE.MathUtils.degToRad(20)) / Math.min(1, camera.aspect) * 1.1
camera.position.copy(center).addScaledVector(new THREE.Vector3(0.6, 0.45, 1).normalize(), fit)

const mm = (v) => Math.round(v).toLocaleString('fr-FR')
document.getElementById('dims').textContent = data.showDims
  ? 'Largeur ' + mm(size.x) + ' × hauteur ' + mm(size.y) + ' × profondeur ' + mm(size.z) + ' mm'
  : ''
document.getElementById('loading').remove()

renderer.setAnimationLoop(() => {
  controls.update()
  renderer.render(scene, camera)
})
`

export function buildViewerHtml({ parts, background, showDims }) {
  const data = JSON.stringify({ background, showDims, parts: parts.map(pack) })
  const importMap = JSON.stringify({
    imports: {
      three: THREE_CDN + 'build/three.module.js',
      'three/addons/': THREE_CDN + 'examples/jsm/',
    },
  })
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CosimaCrea3D — Aperçu 3D</title>
<style>
  body { margin: 0; overflow: hidden; font-family: system-ui, sans-serif; background: ${background}; }
  .info { position: fixed; left: 12px; right: 12px; bottom: 10px; text-align: center; font-size: 14px;
          color: #222; text-shadow: 0 0 4px #fff, 0 0 4px #fff; pointer-events: none; }
</style>
</head>
<body>
<div class="info">
  <div id="loading">Chargement… (connexion Internet nécessaire)</div>
  <strong>CosimaCrea3D</strong>
  <div id="dims"></div>
  <div>Glisser pour tourner, molette ou pincement pour zoomer. Visuel non contractuel.</div>
</div>
<script type="application/json" id="data">${data}</script>
<script type="importmap">${importMap}</script>
<script type="module">${VIEWER}</script>
</body>
</html>`
}
