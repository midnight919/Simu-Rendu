// Cube de navigation : cliquer une face, une arête ou un coin oriente la caméra.
import * as THREE from 'three'

const SIZE = 110
// Ordre des faces de BoxGeometry : +X, -X, +Y, -Y, +Z, -Z
const LABELS = ['DROITE', 'GAUCHE', 'DESSUS', 'DESSOUS', 'FACE', 'ARRIÈRE']

function faceTexture(label) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#f7f9fc'
  ctx.fillRect(0, 0, 128, 128)
  ctx.strokeStyle = '#8a98ad'
  ctx.lineWidth = 6
  ctx.strokeRect(0, 0, 128, 128)
  ctx.fillStyle = '#26324a'
  ctx.font = 'bold 22px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 64, 64)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createViewCube({ container, camera, orbit, getBox }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(SIZE, SIZE)
  const canvas = renderer.domElement
  canvas.title = 'Cliquez une face, une arête ou un coin'
  const bottom = (document.getElementById('statusbar')?.offsetHeight || 0) + 8
  canvas.style.cssText = `position:absolute;left:8px;bottom:${bottom}px;z-index:5;cursor:pointer`
  container.appendChild(canvas)

  const scene = new THREE.Scene()
  const view = new THREE.OrthographicCamera(-0.9, 0.9, 0.9, -0.9, 0.1, 10)
  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    LABELS.map((label) => new THREE.MeshBasicMaterial({ map: faceTexture(label) })),
  )
  scene.add(cube)

  const raycaster = new THREE.Raycaster()
  let animation = null
  orbit.addEventListener('start', () => { animation = null }) // la souris reprend la main

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    ), view)
    const hit = raycaster.intersectObject(cube)[0]
    if (!hit) return
    // Près d'un bord, on combine deux ou trois faces (vues d'arête et de coin)
    const dir = new THREE.Vector3(...hit.point.toArray().map((v) => (Math.abs(v) > 0.32 ? Math.sign(v) : 0)))
    dir.normalize()
    if (Math.abs(dir.y) > 0.999) dir.set(0, dir.y, 0.0001).normalize()

    const box = getBox()
    const target = box.isEmpty() ? orbit.target.clone() : box.getCenter(new THREE.Vector3())
    const offset = camera.position.clone().sub(orbit.target)
    const from = new THREE.Spherical().setFromVector3(offset)
    const to = new THREE.Spherical().setFromVector3(dir.multiplyScalar(from.radius))
    // tourner par le chemin le plus court
    let turn = to.theta - from.theta
    turn = Math.atan2(Math.sin(turn), Math.cos(turn))

    // annule l'inertie en cours
    const damping = orbit.enableDamping
    orbit.enableDamping = false
    orbit.update()
    orbit.enableDamping = damping

    animation = { start: performance.now(), from, to, turn, targetFrom: orbit.target.clone(), target }
  })

  return function update() {
    if (animation) {
      const { start, from, to, turn, targetFrom, target } = animation
      const t = Math.min(1, (performance.now() - start) / 350)
      const k = t * t * (3 - 2 * t)
      orbit.target.lerpVectors(targetFrom, target, k)
      camera.position.setFromSpherical(new THREE.Spherical(
        from.radius,
        THREE.MathUtils.lerp(from.phi, to.phi, k),
        from.theta + turn * k,
      )).add(orbit.target)
      camera.lookAt(orbit.target)
      if (t === 1) animation = null
      orbit.update()
    }
    // le cube montre la même orientation que la caméra
    view.quaternion.copy(camera.quaternion)
    view.position.set(0, 0, 3).applyQuaternion(camera.quaternion)
    view.updateMatrixWorld()
    renderer.render(scene, view)
  }
}
