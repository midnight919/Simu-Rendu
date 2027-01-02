import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { parseSvgShapes, buildExtrudedSvgGeometry, svgToTexture, createDecalMesh, setPaint, enablePaint, tagShape } from './svg.js'
import { brushStroke } from './brush.js'
import { createViewCube } from './viewcube.js'
import { createPalette } from './palette.js'
import {
  buildClippedLogoGeometry, projectBoundsOnPlane, frontFaceRegion,
  buildBinaryStl, build3mf, buildStlZip, worldGeometryOf,
} from './logo3d.js'
import { arrayBufferToBase64, base64ToArrayBuffer, downloadJson, downloadBlob } from './project.js'
import { buildViewerHtml } from './viewer3d.js'
import { applyMagnetCuts } from './magnets.js'

// ---------------------------------------------------------------------------
// État de l'application
// ---------------------------------------------------------------------------
const models = []
const textureCache = new Map() // svgText -> { texture, aspect }

const state = {
  selected: null,
  logoActive: false, // guizmo sur le logo multi-pièces
  faceA: null, // { model, faceIndex }
  faceB: null,
  pickMode: null, // 'A' | 'B' | 'pivot' | 'decal' | 'logo' | 'magnetA' | 'magnetB' | 'magnetReview' | null
  pendingDecal: null, // { svgText, texture, aspect, name }
  pendingMagnetA: null, // { model, localPoint, localNormal }
  pendingMagnetB: null,
  magnetPoseLockBefore: undefined,
  pendingMagnetPose: null, // centre/axe de l'aimant en cours de création (guizmo)
  magnets: [], // logements d'aimants entre deux pièces
  selectedMagnetId: null,
  magnetGizmoActive: false, // guizmo placé sur l'aimant sélectionné
  magnetGizmoMode: 'translate',
  magnetDefaults: { diameter: 6, clearance: 0.2, depthA: 3, depthB: 3 },
  lastDecalModel: null,
  transformMode: 'translate',
  gizmoLocked: true,
  decalSize: 30,
  decalRelief: 0.4,
  sharedLogo: null, // { svgText, name, origin, normal, up, width, offsetU, offsetV, rotation, thickness, color, showPreview }
  globalScale: null, // normalisation commune aux STL importés
  bgColor: '#eef1f5',
}

const $ = (id) => document.getElementById(id)
const el = {
  viewport: $('viewport'),
  fileInput: $('file-input'),
  svg3dInput: $('svg-3d-input'),
  svgSharedInput: $('svg-shared-input'),
  svgDecalInput: $('svg-decal-input'),
  projectLoadInput: $('project-load-input'),
  modelList: $('model-list'),
  emptyHint: $('empty-hint'),
  statusText: $('status-text'),
  statusSelection: $('status-selection'),
  glueALabel: $('glue-a-label'),
  glueBLabel: $('glue-b-label'),
  btnAssemble: $('btn-assemble'),
  btnPickA: $('btn-pick-a'),
  btnPickB: $('btn-pick-b'),
  btnClearGlue: $('btn-clear-glue'),
  btnFocus: $('btn-focus'),
  btnDelete: $('btn-delete'),
  btnRender: $('btn-render'),
  btnSaveProject: $('btn-save-project'),
  btnGizmoLock: $('btn-gizmo-lock'),
  gizmoLockFab: $('gizmo-lock-fab'),
  btnPivotCenter: $('btn-pivot-center'),
  btnPivotGround: $('btn-pivot-ground'),
  btnPivotFace: $('btn-pivot-face'),
  svgScaleField: $('svg-scale-field'),
  svgScale: $('svg-scale'),
  svgScaleVal: $('svg-scale-val'),
  svgThicknessField: $('svg-thickness-field'),
  svgThickness: $('svg-thickness'),
  svgThicknessVal: $('svg-thickness-val'),
  sharedLogoControls: $('shared-logo-controls'),
  btnLogoPlace: $('btn-logo-place'),
  logoWidth: $('logo-width'),
  logoWidthVal: $('logo-width-val'),
  logoOffsetU: $('logo-offset-u'),
  logoOffsetUVal: $('logo-offset-u-val'),
  logoOffsetV: $('logo-offset-v'),
  logoOffsetVVal: $('logo-offset-v-val'),
  logoRotation: $('logo-rotation'),
  logoRotationVal: $('logo-rotation-val'),
  logoRelief: $('logo-relief'),
  logoReliefVal: $('logo-relief-val'),
  logoColor: $('logo-color'),
  logoColorVal: $('logo-color-val'),
  logoPreview: $('logo-preview'),
  btnLogoRemove: $('btn-logo-remove'),
  decalSizeField: $('decal-size-field'),
  decalSize: $('decal-size'),
  decalSizeVal: $('decal-size-val'),
  decalReliefField: $('decal-relief-field'),
  decalRelief: $('decal-relief'),
  decalReliefVal: $('decal-relief-val'),
  btnRemoveDecal: $('btn-remove-decal'),
  btnExport3mf: $('btn-export-3mf'),
  btnExportStl: $('btn-export-stl'),
  btnExportStlZip: $('btn-export-stl-zip'),
  colorPicker: $('color-picker'),
  colorValue: $('color-value'),
  roughness: $('roughness'),
  roughnessVal: $('roughness-val'),
  metalness: $('metalness'),
  metalnessVal: $('metalness-val'),
  bgColor: $('bg-color'),
  bgValue: $('bg-value'),
  showGrid: $('show-grid'),
  showShadows: $('show-shadows'),
  glueFlip: $('glue-flip'),
  btnMagnetPlace: $('btn-magnet-place'),
  magnetPoseActions: $('magnet-pose-actions'),
  btnMagnetConfirm: $('btn-magnet-confirm'),
  btnMagnetCancel: $('btn-magnet-cancel'),
  magnetTransparent: $('magnet-transparent'),
  magnetDiameter: $('magnet-diameter'),
  magnetClearance: $('magnet-clearance'),
  magnetDepthA: $('magnet-depth-a'),
  magnetDepthB: $('magnet-depth-b'),
  magnetHoleHint: $('magnet-hole-hint'),
  btnMagnetRemove: $('btn-magnet-remove'),
  magnetList: $('magnet-list'),
  magnetEmpty: $('magnet-empty'),
  renderBadge: $('render-badge'),
  loadingOverlay: $('loading-overlay'),
  loadingText: $('loading-text'),
  loadingBar: $('loading-bar'),
  loadingBarFill: $('loading-bar-fill'),
}

function setStatus(message) {
  el.statusText.textContent = message
}

const MAGNET_BODY_OPACITY = 0.35

function isMagnetMode(mode = state.pickMode) {
  return mode === 'magnetA' || mode === 'magnetB' || mode === 'magnetReview'
}

// Rend les corps STL translucides pendant la pose d'aimants pour voir les faces
// en regard et aligner les pièces ; jamais pendant un rendu PNG.
function updateStlTransparency() {
  const transparent = !renderInProgress &&
    (isMagnetMode() || isMagnetGizmoActive()) && el.magnetTransparent.checked
  for (const m of models) {
    if (m.source.type !== 'stl') continue
    const mat = m.material
    if (mat.transparent !== transparent) {
      mat.transparent = transparent
      mat.opacity = transparent ? MAGNET_BODY_OPACITY : 1
      mat.depthWrite = !transparent
      mat.needsUpdate = true
    }
  }
}

// ---------------------------------------------------------------------------
// Indicateur de chargement (imports, ouverture de projet, exports 3D)
// ---------------------------------------------------------------------------
let loadPending = 0

function updateLoader(label, percent = null) {
  if (label) el.loadingText.textContent = label
  if (percent === null) {
    el.loadingBar.classList.add('hidden')
  } else {
    el.loadingBar.classList.remove('hidden')
    el.loadingBarFill.style.width = `${Math.max(0, Math.min(100, percent))}%`
  }
}

function nextPaint() {
  return new Promise((resolve) => {
    let done = false
    const finish = () => { if (!done) { done = true; resolve() } }
    // rAF peut être suspendu quand la fenêtre est masquée : on garantit la reprise
    setTimeout(finish, 50)
    requestAnimationFrame(() => setTimeout(finish, 0))
  })
}

async function withLoader(label, fn, percent = null) {
  loadPending += 1
  el.loadingOverlay.classList.remove('hidden')
  updateLoader(label, percent)
  try {
    // Laisse le navigateur afficher le loader avant un parsing synchrone lourd (STL/SVG)
    await nextPaint()
    return await fn()
  } finally {
    loadPending = Math.max(0, loadPending - 1)
    if (loadPending === 0) el.loadingOverlay.classList.add('hidden')
  }
}

// ---------------------------------------------------------------------------
// Scène three.js
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(el.viewport.clientWidth, el.viewport.clientHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
// Sans effet « cinéma » : les couleurs affichées restent celles des filaments
renderer.toneMapping = THREE.NoToneMapping
renderer.toneMappingExposure = 1.0
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
el.viewport.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(state.bgColor)

const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
// Reflets atténués sur les pièces, pour ne pas délaver leur couleur
const partEnv = { envMap: scene.environment, envMapIntensity: 0.15 }

const camera = new THREE.PerspectiveCamera(
  42,
  el.viewport.clientWidth / el.viewport.clientHeight,
  0.1,
  10000,
)
camera.position.set(180, 140, 220)

const orbit = new OrbitControls(camera, renderer.domElement)
orbit.enableDamping = true
orbit.dampingFactor = 0.08
orbit.maxPolarAngle = Math.PI // autorise la vue sous le sol
orbit.target.set(0, 40, 0)
orbit.update()

scene.add(new THREE.HemisphereLight(0xffffff, 0xc7ccd6, 1.45))

const keyLight = new THREE.DirectionalLight(0xffffff, 1.5)
keyLight.position.set(160, 200, 220)
keyLight.castShadow = true
keyLight.shadow.mapSize.set(2048, 2048)
keyLight.shadow.bias = -0.0004
keyLight.shadow.normalBias = 0.05
keyLight.shadow.camera.near = 10
keyLight.shadow.camera.far = 1200
scene.add(keyLight)
scene.add(keyLight.target)

const fillLight = new THREE.DirectionalLight(0xffffff, 0.4)
fillLight.position.set(-180, 120, -120)
scene.add(fillLight)

const rimLight = new THREE.DirectionalLight(0xffffff, 0.3)
rimLight.position.set(-60, 180, -220)
scene.add(rimLight)

// Lumière de face : les faces vues de devant gardent la couleur exacte
const frontLight = new THREE.DirectionalLight(0xffffff, 0.75)
frontLight.position.set(40, 60, 300)
scene.add(frontLight)

// Sol de studio (reçoit les ombres)
const groundMat = new THREE.MeshStandardMaterial({
  color: new THREE.Color(state.bgColor).multiplyScalar(0.96),
  roughness: 0.92,
  metalness: 0,
})
const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), groundMat)
ground.rotation.x = -Math.PI / 2
ground.position.y = -0.02
ground.receiveShadow = true
scene.add(ground)

const grid = new THREE.GridHelper(600, 60, 0x9aa5b4, 0xd0d7e2)
grid.position.y = 0.01
grid.material.transparent = true
grid.material.opacity = 0.55
scene.add(grid)

// ---------------------------------------------------------------------------
// Guizmo & pivot (verrouillage façon ZBrush)
// ---------------------------------------------------------------------------
// Le guizmo est attaché à cet objet « pivot » et non directement au modèle :
//  - verrouillé : pivot solidaire du modèle, les déplacements/rotations s'appliquent
//    au modèle autour de ce pivot ;
//  - déverrouillé : le guizmo se déplace seul pour placer le pivot sans bouger le modèle.
const pivot = new THREE.Object3D()
scene.add(pivot)

const transform = new TransformControls(camera, renderer.domElement)
transform.setSize(0.85)
transform.setMode(state.transformMode)
scene.add(transform.getHelper())

let dragStart = null
let renderInProgress = false

transform.addEventListener('mouseDown', () => {
  if (state.logoActive || isMagnetGizmoActive()) return
  const m = state.selected
  dragStart = m ? {
    pivotPos: pivot.position.clone(),
    pivotQuat: pivot.quaternion.clone(),
    modelPos: m.mesh.position.clone(),
    modelQuat: m.mesh.quaternion.clone(),
  } : null
})

transform.addEventListener('dragging-changed', (event) => {
  orbit.enabled = !event.value
  updateGizmoFab()
})

transform.addEventListener('objectChange', () => {
  if (state.logoActive) return applyLogoGizmo()
  if (isMagnetGizmoActive()) return applyMagnetGizmo()
  const m = state.selected
  if (m && dragStart) {
    if (state.gizmoLocked) {
      const dq = pivot.quaternion.clone().multiply(dragStart.pivotQuat.clone().invert())
      m.mesh.quaternion.copy(dq).multiply(dragStart.modelQuat).normalize()
      m.mesh.position.copy(pivot.position).add(
        dragStart.modelPos.clone().sub(dragStart.pivotPos).applyQuaternion(dq),
      )
      m.mesh.updateMatrixWorld(true)
      m.pivotLocal.copy(m.mesh.worldToLocal(pivot.position.clone()))
    } else {
      m.mesh.updateMatrixWorld(true)
      m.pivotLocal.copy(m.mesh.worldToLocal(pivot.position.clone()))
      pivot.quaternion.copy(m.mesh.quaternion)
    }
  }
  updateFaceMarkers()
  updateLightsForScene()
  updateGizmoFab()
  scheduleSharedLogoRebuild()
  if (isMagnetMode()) rebuildMagnetPreviews()
})

transform.addEventListener('mouseUp', () => {
  dragStart = null
  if (state.logoActive) syncLogoPivot()
  else if (isMagnetGizmoActive()) syncMagnetPivot()
  else if (state.gizmoLocked) syncPivotFromModel()
  updateGizmoFab()
  scheduleSharedLogoRebuild()
})

function syncPivotFromModel() {
  const m = state.selected
  if (!m) return
  m.mesh.updateMatrixWorld(true)
  pivot.position.copy(m.mesh.localToWorld(m.pivotLocal.clone()))
  pivot.quaternion.copy(m.mesh.quaternion)
  pivot.scale.set(1, 1, 1)
  pivot.updateMatrixWorld(true)
}

// ---------------------------------------------------------------------------
// Guizmo du logo multi-pièces
// ---------------------------------------------------------------------------
const logoPivot = new THREE.Object3D()
scene.add(logoPivot)

function syncLogoPivot() {
  const frame = sharedLogoFrame()
  if (!frame) return
  logoPivot.position.copy(frame.center)
  logoPivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(frame.U, frame.V, frame.N))
  logoPivot.updateMatrixWorld(true)
}

function selectLogo() {
  if (!state.sharedLogo) return
  selectModel(null)
  state.logoActive = true
  state.magnetGizmoActive = false
  attachGizmo()
  setStatus('Logo sélectionné : G pour le déplacer, R pour le faire pivoter.')
}

function applyLogoGizmo() {
  const s = state.sharedLogo
  if (!s) return
  const frame = sharedLogoFrame()
  if (state.transformMode === 'rotate') {
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(logoPivot.quaternion)
    const rad = THREE.MathUtils.degToRad(s.rotation || 0)
    const delta = Math.atan2(x.dot(frame.V), x.dot(frame.U))
    s.rotation = (Math.round(THREE.MathUtils.radToDeg(rad + delta)) + 360) % 360
  } else {
    s.origin = logoPivot.position.toArray()
    s.offsetU = 0
    s.offsetV = 0
  }
  syncSharedLogoUI()
  scheduleSharedLogoRebuild()
}

// ---------------------------------------------------------------------------
// Guizmo de l'aimant posé : déplacer / orienter le logement sur les pièces
// ---------------------------------------------------------------------------
const magnetPivot = new THREE.Object3D()
scene.add(magnetPivot)

function pendingMagnetPoseFrame() {
  if (!state.pendingMagnetPose) return null
  return {
    center: new THREE.Vector3().fromArray(state.pendingMagnetPose.center),
    axis: new THREE.Vector3().fromArray(state.pendingMagnetPose.axis).normalize(),
  }
}

function isMagnetGizmoActive() {
  if (state.logoActive) return false
  if (state.pickMode === 'magnetReview' && state.pendingMagnetPose) return true
  return state.magnetGizmoActive && !state.pickMode && Boolean(selectedMagnet())
}

function syncMagnetPivot() {
  const pose = (state.pickMode === 'magnetReview' && state.pendingMagnetPose)
    ? pendingMagnetPoseFrame()
    : (() => {
      const mag = selectedMagnet()
      return mag ? {
        center: new THREE.Vector3().fromArray(mag.center),
        axis: new THREE.Vector3().fromArray(mag.axis).normalize(),
      } : null
    })()
  if (!pose) return
  magnetPivot.position.copy(pose.center)
  magnetPivot.quaternion.setFromUnitVectors(MAGNET_UP, pose.axis)
  magnetPivot.updateMatrixWorld(true)
}

function activateMagnetGizmo() {
  state.magnetGizmoActive = true
  state.logoActive = false
  attachGizmo()
}

function applyMagnetGizmo() {
  const center = magnetPivot.position.toArray()
  const axis = MAGNET_UP.clone().applyQuaternion(magnetPivot.quaternion).normalize().toArray()
  if (state.pickMode === 'magnetReview' && state.pendingMagnetPose) {
    state.pendingMagnetPose = { center, axis }
    rebuildMagnetPreviews()
    return
  }
  const mag = selectedMagnet()
  if (!mag) return
  mag.center = center
  mag.axis = axis
  rebuildMagnetPreviews()
}

function attachGizmo() {
  updateStlTransparency()
  if (isMagnetGizmoActive()) {
    syncMagnetPivot()
    transform.setSize(1.05)
    transform.setMode(state.magnetGizmoMode)
    transform.setSpace('local')
    transform.showX = transform.showY = transform.showZ = true
    transform.attach(magnetPivot)
    updateGizmoFab()
    return
  }
  transform.setSize(0.85)
  if (state.logoActive && state.sharedLogo && !state.pickMode) {
    const rotate = state.transformMode === 'rotate'
    syncLogoPivot()
    transform.setMode(state.transformMode)
    transform.setSpace('local')
    transform.showX = !rotate
    transform.showY = !rotate
    transform.showZ = rotate
    transform.attach(logoPivot)
    updateGizmoFab()
    return
  }
  transform.setSpace('world')
  transform.showX = transform.showY = transform.showZ = true
  const m = state.selected
  if (!m || !m.mesh.visible || (state.pickMode && !isMagnetGizmoActive())) {
    transform.detach()
    updateGizmoFab()
    return
  }
  if (isMagnetGizmoActive()) return
  syncPivotFromModel()
  transform.setMode(state.gizmoLocked ? state.transformMode : 'translate')
  transform.attach(pivot)
  updateGizmoFab()
}

function setGizmoLocked(locked, silent = false) {
  if (isMagnetGizmoActive()) {
    if (!silent) setStatus('Le guizmo est sur l’aimant : sélectionnez une pièce pour reprendre son pivot.')
    return
  }
  if (isMagnetMode() && !locked) {
    if (!silent) setStatus('Pendant la pose d’un aimant, le guizmo reste verrouillé sur la pièce.')
    locked = true
  }
  state.gizmoLocked = locked
  el.btnGizmoLock.textContent = locked
    ? '🔒 Guizmo verrouillé sur le modèle'
    : '🔓 Guizmo libre — placer le pivot'
  el.btnGizmoLock.classList.toggle('active', !locked)
  el.gizmoLockFab.textContent = locked ? '🔒' : '🔓'
  el.gizmoLockFab.classList.toggle('unlocked', !locked)
  el.gizmoLockFab.title = locked
    ? 'Déverrouiller pour déplacer le guizmo (pivot)'
    : 'Verrouiller le guizmo sur le modèle'
  if (state.selected) {
    syncPivotFromModel()
    transform.setMode(locked ? state.transformMode : 'translate')
  } else if (state.logoActive) {
    attachGizmo()
  }
  updateGizmoFab()
  if (!silent) {
    setStatus(locked
      ? 'Guizmo verrouillé : les transformations s’appliquent au modèle autour du pivot.'
      : 'Guizmo déverrouillé : déplacez-le pour placer le pivot sans bouger le modèle.')
  }
}

function setPivotLocal(localPoint, message) {
  const m = state.selected
  if (!m) return
  m.mesh.updateMatrixWorld(true)
  m.pivotLocal.copy(localPoint)
  syncPivotFromModel()
  updateGizmoFab()
  if (message) setStatus(message)
}

el.btnGizmoLock.addEventListener('click', () => setGizmoLocked(!state.gizmoLocked))
el.gizmoLockFab.addEventListener('click', () => setGizmoLocked(!state.gizmoLocked))

el.btnPivotCenter.addEventListener('click', () => {
  if (!state.selected) return
  const c = new THREE.Vector3()
  state.selected.mesh.geometry.boundingBox.getCenter(c)
  setPivotLocal(c, 'Pivot placé au centre du modèle.')
})

el.btnPivotGround.addEventListener('click', () => {
  if (!state.selected) return
  const box = state.selected.mesh.geometry.boundingBox
  const c = new THREE.Vector3()
  box.getCenter(c)
  c.y = box.min.y
  setPivotLocal(c, 'Pivot placé au sol du modèle.')
})

el.btnPivotFace.addEventListener('click', () => {
  if (!state.selected) return
  setGizmoLocked(false)
  setPickMode('pivot')
})

function updateGizmoFab() {
  const show = Boolean(
    !isMagnetGizmoActive() && state.selected && state.selected.mesh.visible &&
    !state.pickMode && !transform.dragging && !renderInProgress,
  )
  if (!show) {
    el.gizmoLockFab.classList.add('hidden')
    return
  }
  const rect = el.viewport.getBoundingClientRect()
  const p = pivot.position.clone().project(camera)
  const x = rect.left + ((p.x + 1) / 2) * rect.width + 24
  const y = rect.top + ((-p.y + 1) / 2) * rect.height - 24
  const clampedX = Math.max(rect.left + 18, Math.min(rect.right - 18, x))
  const clampedY = Math.max(rect.top + 18, Math.min(rect.bottom - 18, y))
  el.gizmoLockFab.style.left = `${clampedX - rect.left}px`
  el.gizmoLockFab.style.top = `${clampedY - rect.top}px`
  el.gizmoLockFab.classList.remove('hidden')
}

// Marqueurs des faces sélectionnées
const markerGroup = new THREE.Group()
scene.add(markerGroup)
const magnetGroup = new THREE.Group()
scene.add(magnetGroup)

const markerColorA = 0xff9f43
const markerColorB = 0x22c58b
let markerA = null
let markerB = null

// ---------------------------------------------------------------------------
// Création de modèles (STL ou logo SVG 3D)
// ---------------------------------------------------------------------------
const loader = new STLLoader()

function createBaseModel(name, geometry, source, options = {}) {
  if (!geometry.attributes.position || geometry.attributes.position.count === 0) return null

  // Centrage en X/Z, pose sur le sol en Y
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  const center = new THREE.Vector3()
  box.getCenter(center)
  geometry.translate(-center.x, -box.min.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()

  const material = new THREE.MeshStandardMaterial({
      ...partEnv,
    color: new THREE.Color('#d9d9d9'),
    roughness: 0.35,
    metalness: 0.1,
    side: THREE.DoubleSide,
  })
  if (source.type === 'stl') tagShape(geometry, -1)
  enablePaint(material)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true

  const model = {
    id: options.id || `m${Date.now()}${Math.random().toString(16).slice(2, 6)}`,
    name,
    mesh,
    material,
    source,
    pivotLocal: new THREE.Vector3(),
    decals: [],
    paint: {},
    strokes: [],
    baseGeometry: null,
  }

  // Placement côte à côte pour éviter un chevauchement au départ
  if (options.autoPlace !== false) {
    const rightEdge = models.reduce((max, m) => {
      const b = new THREE.Box3().setFromObject(m.mesh)
      return Math.max(max, b.max.x)
    }, -Infinity)
    if (Number.isFinite(rightEdge)) {
      const width = geometry.boundingBox.max.x - geometry.boundingBox.min.x
      mesh.position.x = rightEdge + width * 0.5 + 18
    }
  }

  models.push(model)
  scene.add(mesh)
  updateStlTransparency()
  if (!options.silent) {
    selectModel(model)
    renderModelList()
    scheduleSharedLogoRebuild()
    setStatus(`${name} importé — ${Math.round(geometry.attributes.position.count / 3).toLocaleString('fr-FR')} triangles.`)
  }
  return model
}

async function importFiles(fileList) {
  const files = Array.from(fileList)
  const stls = files.filter((f) => /\.stl$/i.test(f.name))
  const svgs = files.filter((f) => /\.svg$/i.test(f.name))
  const projects = files.filter((f) => /\.(json|simurendu)$/i.test(f.name))

  if (projects.length) await loadProjectFile(projects[0])
  for (const file of svgs) await importSvg3dFile(file)

  if (!stls.length) {
    if (!svgs.length && !projects.length) setStatus('Aucun fichier STL, SVG ou projet reconnu.')
    return
  }

  await withLoader(`Import de ${stls.length} modèle(s) STL…`, async () => {
    let done = 0
    const update = (label) => {
      updateLoader(label, (done / stls.length) * 100)
    }
    await Promise.all(stls.map((file) => new Promise((resolve) => {
      const reader = new FileReader()
      reader.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = (done + e.loaded / e.total) / stls.length * 100
          updateLoader(`${file.name} — ${Math.round(e.loaded / e.total * 100)} % (${done + 1}/${stls.length})`, pct)
        }
      }
      reader.onload = async (event) => {
        try {
          updateLoader(`Préparation de ${file.name}… (${done + 1}/${stls.length})`, (done + 0.9) / stls.length * 100)
          await nextPaint()
          const buffer = event.target.result
          const geometry = loader.parse(buffer)
          geometry.computeBoundingBox()
          const b = geometry.boundingBox
          const maxDim = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z)
          if (state.globalScale === null && maxDim > 0) {
            state.globalScale = 100 / maxDim
            // les logos 3D déjà présents gardent leur taille en millimètres
            for (const m of models) {
              if (m.source.type === 'svg3d') m.mesh.scale.multiplyScalar(state.globalScale)
            }
          }
          if (state.globalScale !== null) {
            geometry.scale(state.globalScale, state.globalScale, state.globalScale)
          }
          createBaseModel(file.name, geometry, { type: 'stl', buffer })
        } catch (err) {
          console.error(err)
          setStatus(`Erreur lors de la lecture de ${file.name}.`)
        } finally {
          done += 1
          update(`Import de ${stls.length} modèle(s) STL… (${done}/${stls.length})`)
          resolve()
        }
      }
      reader.onerror = () => {
        done += 1
        setStatus(`Impossible de lire ${file.name}.`)
        update(`Import de ${stls.length} modèle(s) STL… (${done}/${stls.length})`)
        resolve()
      }
      reader.readAsArrayBuffer(file)
    })))
    updateLightsForScene()
    fitView()
  }, 0)
}

el.fileInput.addEventListener('change', (e) => {
  importFiles(e.target.files)
  el.fileInput.value = ''
})

// Glisser-déposer : STL, SVG ou projet
el.viewport.addEventListener('dragover', (e) => {
  e.preventDefault()
  el.viewport.classList.add('drag-over')
})
el.viewport.addEventListener('dragleave', () => el.viewport.classList.remove('drag-over'))
el.viewport.addEventListener('drop', (e) => {
  e.preventDefault()
  el.viewport.classList.remove('drag-over')
  importFiles(e.dataTransfer.files)
})

// ---------------------------------------------------------------------------
// Liste des modèles & sélection
// ---------------------------------------------------------------------------
function renderModelList() {
  el.emptyHint.classList.toggle('hidden', models.length > 0)
  el.modelList.querySelectorAll('.model-item').forEach((n) => n.remove())

  for (const model of models) {
    const item = document.createElement('div')
    item.className = 'model-item' + (state.selected === model ? ' selected' : '')
    const triCount = Math.round((model.baseGeometry || model.mesh.geometry).attributes.position.count / 3)
    const badge = model.source.type === 'svg3d' ? 'SVG' : `${triCount.toLocaleString('fr-FR')} tri`
    item.innerHTML = `
      <span class="model-swatch"></span>
      <span class="model-name" title="${escapeHtml(model.name)}">${escapeHtml(model.name)}</span>
      <span class="model-meta">${badge}</span>
      <button class="icon-btn" title="Afficher / masquer" data-action="toggle">${model.mesh.visible ? '◉' : '○'}</button>
      <button class="icon-btn" title="Supprimer" data-action="delete">✕</button>
    `
    item.querySelector('.model-swatch').style.background = '#' + model.material.color.getHexString()
    item.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'toggle') {
        model.mesh.visible = !model.mesh.visible
        if (!model.mesh.visible && state.selected === model) transform.detach()
        renderModelList()
        updateGizmoFab()
        scheduleSharedLogoRebuild()
        return
      }
      if (e.target.dataset.action === 'delete') {
        deleteModel(model)
        return
      }
      selectModel(model)
    })
    el.modelList.appendChild(item)
  }
  el.statusSelection.textContent = state.selected ? `Sélection : ${state.selected.name}` : ''
  syncAppearanceControls()
  syncSvgControls()
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c])
}

function selectModel(model) {
  state.logoActive = false
  state.magnetGizmoActive = false
  state.selected = model
  attachGizmo()
  renderModelList()
}

function deleteSelected() {
  if (state.selected) deleteModel(state.selected)
}

function deleteModel(model) {
  const keep = state.selected !== model ? state.selected : null
  state.logoActive = false
  state.magnetGizmoActive = false
  transform.detach()
  scene.remove(model.mesh)
  disposeModel(model)
  models.splice(models.indexOf(model), 1)
  if (!models.length) state.globalScale = null
  if (state.faceA?.model === model) state.faceA = null
  if (state.faceB?.model === model) state.faceB = null
  if (state.lastDecalModel === model) state.lastDecalModel = null
  state.magnets = state.magnets.filter((g) => g.modelA !== model.id && g.modelB !== model.id)
  if (isMagnetMode() && (state.pendingMagnetA?.model === model || state.pendingMagnetB?.model === model)) {
    setPickMode(null)
  }
  syncMagnetUI()
  recordHistory()
  state.selected = keep || models[models.length - 1] || null
  attachGizmo()
  rebuildFaceMarkers()
  updateGlueUI()
  renderModelList()
  updateLightsForScene()
  clearSharedLogoMeshes()
  rebuildSharedLogo()
  setStatus(`${model.name} supprimé.`)
}

function disposeModel(model) {
  model.decals.forEach((d) => {
    d.mesh.geometry.dispose()
    d.mesh.material.dispose()
    if (d.reliefMesh) {
      d.reliefMesh.geometry.dispose()
      d.reliefMesh.material.dispose()
    }
  })
  if (model.sharedLogoMesh) {
    model.sharedLogoMesh.geometry.dispose()
    model.sharedLogoMesh.material.dispose()
    model.sharedLogoMesh = null
  }
  model.mesh.geometry.dispose()
  model.baseGeometry?.dispose()
  model.material.dispose()
}

el.btnDelete.addEventListener('click', deleteSelected)

// ---------------------------------------------------------------------------
// Modes de transformation
// ---------------------------------------------------------------------------
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setTransformMode(btn.dataset.mode))
})

function setTransformMode(mode) {
  state.transformMode = mode
  state.magnetGizmoMode = mode
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode)
  })
  if (isMagnetGizmoActive()) attachGizmo()
  else if (state.gizmoLocked || isMagnetMode()) transform.setMode(mode)
  if (state.pickMode && !isMagnetMode()) setPickMode(null)
  else if (isMagnetMode() || state.logoActive) attachGizmo()
}

setTransformMode('translate')
setGizmoLocked(true)

el.btnFocus.addEventListener('click', fitView)

function fitView() {
  const box = new THREE.Box3()
  let any = false
  for (const m of models) {
    if (!m.mesh.visible) continue
    box.expandByObject(m.mesh)
    any = true
  }
  if (!any) return
  const center = new THREE.Vector3()
  const size = new THREE.Vector3()
  box.getCenter(center)
  box.getSize(size)
  const radius = Math.max(size.length() * 0.5, 20)
  const dist = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov * 0.5)) * 1.15
  orbit.target.copy(center)
  const dir = camera.position.clone().sub(orbit.target).normalize()
  if (dir.lengthSq() < 0.001) dir.set(1, 0.7, 1).normalize()
  camera.position.copy(center).addScaledVector(dir, dist)
  camera.near = Math.max(0.1, dist / 1000)
  camera.far = dist * 20
  camera.updateProjectionMatrix()
  orbit.update()
  updateLightsForScene()
  updateGizmoFab()
}

function updateLightsForScene() {
  const box = new THREE.Box3()
  let any = false
  for (const m of models) {
    if (!m.mesh.visible) continue
    box.expandByObject(m.mesh)
    any = true
  }
  if (!any) return
  const center = new THREE.Vector3()
  const size = new THREE.Vector3()
  box.getCenter(center)
  box.getSize(size)
  const span = Math.max(size.x, size.y, size.z, 40)
  keyLight.position.set(center.x + span * 1.3, center.y + span * 2.1, center.z + span * 1.2)
  keyLight.target.position.copy(center)
  keyLight.target.updateMatrixWorld()
  const s = span * 1.8
  Object.assign(keyLight.shadow.camera, { left: -s, right: s, top: s, bottom: -s })
  keyLight.shadow.camera.updateProjectionMatrix()
}

// ---------------------------------------------------------------------------
// Modes de sélection de faces / pivot / décalque
// ---------------------------------------------------------------------------
function setPickMode(mode) {
  const wasMagnet = isMagnetMode()
  state.pickMode = mode
  if (isMagnetMode(mode)) {
    state.logoActive = false
    if (!wasMagnet) {
      state.magnetPoseLockBefore = state.gizmoLocked
      setGizmoLocked(true, true)
    }
  } else {
    if (wasMagnet) {
      if (state.magnetPoseLockBefore !== undefined) {
        setGizmoLocked(state.magnetPoseLockBefore, true)
        state.magnetPoseLockBefore = undefined
      }
      syncMagnetFields()
    }
    state.pendingMagnetA = null
    state.pendingMagnetB = null
    state.pendingMagnetPose = null
  }
  if (mode === 'magnetA' || mode === 'magnetB') {
    state.magnetGizmoActive = false
    state.pendingMagnetPose = null
    if (mode === 'magnetB') state.pendingMagnetB = null
  } else if (mode === 'magnetReview') {
    state.magnetGizmoActive = Boolean(state.pendingMagnetPose)
  } else {
    state.magnetGizmoActive = false
  }

  el.btnPickA.classList.toggle('pick-active', mode === 'A')
  el.btnPickB.classList.toggle('pick-active', mode === 'B')
  el.btnPivotFace.classList.toggle('pick-active', mode === 'pivot')
  el.btnLogoPlace.classList.toggle('pick-active', mode === 'logo')
  el.btnMagnetPlace.classList.toggle('pick-active', isMagnetMode())
  $('btn-paint').classList.toggle('pick-active', mode === 'paint')
  $('btn-brush').classList.toggle('pick-active', mode === 'brush')
  el.svgDecalInput.closest('label').classList.toggle('pick-active', mode === 'decal')
  attachGizmo()
  syncMagnetPoseUI()
  updateStlTransparency()
  if (wasMagnet || isMagnetMode()) rebuildMagnetPreviews()

  const messages = {
    brush: 'Maintenez le clic gauche pour peindre. Cliquez dans le vide pour tourner. Échap pour terminer.',
    paint: 'Cliquez sur les éléments à peindre. Échap pour terminer.',
    A: 'Cliquez sur la face du premier modèle (face A).',
    B: 'Cliquez sur la face du second modèle (face B).',
    pivot: 'Cliquez sur une face pour y placer le pivot du guizmo.',
    logo: 'Cliquez sur une face pour placer le repère du logo multi-pièces.',
    decal: `Cliquez sur la face où appliquer le logo « ${state.pendingDecal?.name || 'SVG'} ».`,
    magnetA: 'Aimant : cliquez sur une face de la première pièce (A).',
    magnetB: 'Face A choisie. Cliquez sur une face de l’autre pièce (B) pour définir la direction du logement.',
    magnetReview: 'Aimant prévisualisé : déplacez/pivotez l’aimant avec le guizmo (G / R), ajustez les dimensions, puis cliquez « Valider l’aimant ».',
  }
  if (mode) setStatus(messages[mode])
}

el.btnPickA.addEventListener('click', () => setPickMode(state.pickMode === 'A' ? null : 'A'))
el.btnPickB.addEventListener('click', () => setPickMode(state.pickMode === 'B' ? null : 'B'))
el.btnClearGlue.addEventListener('click', () => clearGlue())

function clearGlue() {
  state.faceA = null
  state.faceB = null
  setPickMode(null)
  rebuildFaceMarkers()
  updateGlueUI()
  setStatus('Sélection de faces effacée.')
}

function updateGlueUI() {
  el.glueALabel.textContent = state.faceA
    ? `Face A : ${state.faceA.model.name} (#${state.faceA.faceIndex + 1})`
    : 'Face A : non sélectionnée'
  el.glueBLabel.textContent = state.faceB
    ? `Face B : ${state.faceB.model.name} (#${state.faceB.faceIndex + 1})`
    : 'Face B : non sélectionnée'
  const sameModel = state.faceA && state.faceB && state.faceA.model === state.faceB.model
  el.btnAssemble.disabled = !(state.faceA && state.faceB && !sameModel)
  el.btnAssemble.title = sameModel
    ? 'Sélectionnez deux faces appartenant à deux modèles différents.'
    : ''
}

function makeFaceMarker(colorHex) {
  const group = new THREE.Group()
  const fillMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })
  const fill = new THREE.Mesh(new THREE.BufferGeometry(), fillMat)
  group.add(fill)

  const lineMat = new THREE.LineBasicMaterial({ color: colorHex, depthTest: false })
  const line = new THREE.LineLoop(new THREE.BufferGeometry(), lineMat)
  group.add(line)

  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(1.2, 12, 8),
    new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false }),
  )
  group.add(dot)
  group.userData = { fill, line, dot }
  return group
}

function rebuildFaceMarkers() {
  markerGroup.clear()
  markerA = state.faceA ? makeFaceMarker(markerColorA) : null
  markerB = state.faceB ? makeFaceMarker(markerColorB) : null
  if (markerA) markerGroup.add(markerA)
  if (markerB) markerGroup.add(markerB)
  updateFaceMarkers()
}

function getFaceWorld(model, faceIndex) {
  const mesh = model.mesh
  mesh.updateMatrixWorld(true)
  const geom = model.baseGeometry || mesh.geometry
  const pos = geom.attributes.position
  const idx = faceIndex * 3
  if (idx + 2 >= pos.count) return null

  const a = new THREE.Vector3().fromBufferAttribute(pos, idx).applyMatrix4(mesh.matrixWorld)
  const b = new THREE.Vector3().fromBufferAttribute(pos, idx + 1).applyMatrix4(mesh.matrixWorld)
  const c = new THREE.Vector3().fromBufferAttribute(pos, idx + 2).applyMatrix4(mesh.matrixWorld)
  const center = new THREE.Vector3().add(a).add(b).add(c).divideScalar(3)

  // Normale calculée d'après les sommets : celles écrites dans un STL sont parfois fausses
  const normal = new THREE.Vector3().subVectors(b, a)
    .cross(new THREE.Vector3().subVectors(c, a)).normalize()

  return { a, b, c, center, normal }
}

function updateMarkerGeometry(marker, face) {
  if (!marker || !face) return
  const { fill, line, dot } = marker.userData
  const offset = face.normal.clone().multiplyScalar(0.12)
  const pts = [face.a, face.b, face.c].map((p) => p.clone().add(offset))
  const arr = new Float32Array([
    pts[0].x, pts[0].y, pts[0].z,
    pts[1].x, pts[1].y, pts[1].z,
    pts[2].x, pts[2].y, pts[2].z,
  ])
  fill.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3))
  fill.geometry.computeBoundingSphere()
  line.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3))
  line.geometry.computeBoundingSphere()
  dot.position.copy(face.center).add(offset)
}

function updateFaceMarkers() {
  if (markerA) {
    const face = state.faceA ? getFaceWorld(state.faceA.model, state.faceA.faceIndex) : null
    updateMarkerGeometry(markerA, face)
    markerA.visible = Boolean(face)
  }
  if (markerB) {
    const face = state.faceB ? getFaceWorld(state.faceB.model, state.faceB.faceIndex) : null
    updateMarkerGeometry(markerB, face)
    markerB.visible = Boolean(face)
  }
}

// ---------------------------------------------------------------------------
// Collage / assemblage des deux faces
// ---------------------------------------------------------------------------
function assembleFaces() {
  if (!state.faceA || !state.faceB || state.faceA.model === state.faceB.model) return

  const A = getFaceWorld(state.faceA.model, state.faceA.faceIndex)
  const B = getFaceWorld(state.faceB.model, state.faceB.faceIndex)
  if (!A || !B) return

  // La face B doit regarder à l'opposé de la face A
  const targetNormal = el.glueFlip.checked ? A.normal.clone() : A.normal.clone().negate()
  const q = rotationBetween(B.normal, targetNormal)

  const mesh = state.faceB.model.mesh
  mesh.updateMatrixWorld(true)
  // On aligne les surfaces planes entières, pas les triangles cliqués
  const center = planeCenter(state.faceB.model, B)

  const newPos = center.clone().add(
    mesh.position.clone().sub(center).applyQuaternion(q),
  )
  newPos.add(planeCenter(state.faceA.model, A).sub(center))

  mesh.quaternion.premultiply(q).normalize()
  mesh.position.copy(newPos)
  mesh.updateMatrixWorld(true)

  updateFaceMarkers()
  updateLightsForScene()
  selectModel(state.faceB.model)
  setPickMode(null)
  scheduleSharedLogoRebuild()
  setStatus('Faces assemblées. Ajustez si besoin avec les outils Déplacer / Pivoter.')
}

// Centre de toute la surface plane à laquelle appartient la face cliquée
function planeCenter(model, face) {
  const mesh = model.mesh
  const geometry = model.baseGeometry || mesh.geometry
  const pos = geometry.attributes.position
  const { U, V, N } = frameFromFace(face)
  const offset = face.center.dot(N)
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const normal = new THREE.Vector3()
  const edge = new THREE.Vector3()
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity

  for (let i = 0; i + 2 < pos.count; i += 3) {
    p.forEach((v, k) => v.fromBufferAttribute(pos, i + k).applyMatrix4(mesh.matrixWorld))
    normal.subVectors(p[1], p[0]).cross(edge.subVectors(p[2], p[0])).normalize()
    if (normal.dot(N) < 0.999 || p.some((v) => Math.abs(v.dot(N) - offset) > 0.05)) continue
    for (const v of p) {
      const u = v.dot(U)
      const w = v.dot(V)
      minU = Math.min(minU, u); maxU = Math.max(maxU, u)
      minV = Math.min(minV, w); maxV = Math.max(maxV, w)
    }
  }
  if (!Number.isFinite(minU)) return face.center.clone()
  return U.multiplyScalar((minU + maxU) / 2)
    .addScaledVector(V, (minV + maxV) / 2)
    .addScaledVector(N, offset)
}

function rotationBetween(from, to) {
  const q = new THREE.Quaternion()
  const dot = THREE.MathUtils.clamp(from.dot(to), -1, 1)
  if (dot > 0.999999) return q.identity()
  if (dot < -0.999999) {
    // Demi-tour autour de la verticale : la pièce reste à l'endroit
    const axis = new THREE.Vector3(0, 1, 0).addScaledVector(from, -from.y)
    if (axis.lengthSq() < 1e-6) axis.set(0, 0, 1).addScaledVector(from, -from.z)
    axis.normalize()
    return q.setFromAxisAngle(axis, Math.PI)
  }
  return q.setFromUnitVectors(from, to)
}

el.btnAssemble.addEventListener('click', assembleFaces)

// ---------------------------------------------------------------------------
// Aimants (tenons) : logements cylindriques découpés à l'interface
// ---------------------------------------------------------------------------
const magnetPreviewMat = new THREE.MeshBasicMaterial({
  color: 0xf59e0b,
  transparent: true,
  opacity: 0.38,
  side: THREE.DoubleSide,
  depthWrite: false,
})
const magnetPreviewLineMat = new THREE.LineBasicMaterial({ color: 0xffc06b, depthTest: false })
const MAGNET_UP = new THREE.Vector3(0, 1, 0)

function fmtDim(value) {
  return Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 2 })
}

function readMagnetFields() {
  const num = (input, fallback, min, max) => {
    const v = Number(input.value)
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
  }
  return {
    diameter: num(el.magnetDiameter, 6, 1, 60),
    clearance: num(el.magnetClearance, 0.2, 0, 2),
    depthA: num(el.magnetDepthA, 3, 0.2, 50),
    depthB: num(el.magnetDepthB, 3, 0.2, 50),
  }
}

function updateMagnetHoleHint(dims) {
  el.magnetHoleHint.textContent =
    `Trou : Ø ${fmtDim(dims.diameter + dims.clearance)} mm · ` +
    `${fmtDim(dims.depthA)} mm dans A / ${fmtDim(dims.depthB)} mm dans B`
}

function syncMagnetFields() {
  const m = state.magnets.find((x) => x.id === state.selectedMagnetId) || state.magnetDefaults
  el.magnetDiameter.value = String(m.diameter)
  el.magnetClearance.value = String(m.clearance)
  el.magnetDepthA.value = String(m.depthA)
  el.magnetDepthB.value = String(m.depthB)
  updateMagnetHoleHint(m)
  el.btnMagnetRemove.classList.toggle('hidden', !state.selectedMagnetId)
}

function selectedMagnet() {
  return state.magnets.find((x) => x.id === state.selectedMagnetId) || null
}

// Les faces choisies sont mémorisées dans le repère local de leur pièce :
// l'aperçu suit ainsi les déplacements / rotations faits au guizmo avant validation.
function makeLocalMagnetPick(model, worldPoint, worldNormal) {
  model.mesh.updateMatrixWorld(true)
  return {
    model,
    localPoint: model.mesh.worldToLocal(worldPoint.clone()),
    localNormal: worldNormal.clone().applyQuaternion(model.mesh.quaternion.clone().invert()).normalize(),
  }
}

function worldMagnetPick(pick) {
  if (!pick || !models.includes(pick.model)) return null
  pick.model.mesh.updateMatrixWorld(true)
  return {
    model: pick.model,
    point: pick.model.mesh.localToWorld(pick.localPoint.clone()),
    normal: pick.localNormal.clone().applyQuaternion(pick.model.mesh.quaternion).normalize(),
  }
}

function magnetFrameBetween(A, B) {
  const center = A.point.clone().add(B.point).multiplyScalar(0.5)
  const axis = A.normal.clone().sub(B.normal)
  if (axis.lengthSq() < 1e-6) axis.subVectors(B.point, A.point)
  if (axis.lengthSq() < 1e-6) axis.copy(A.normal)
  if (axis.lengthSq() < 1e-6) return null
  return { center, axis: axis.normalize() }
}

function syncMagnetPoseUI() {
  const active = isMagnetMode()
  el.btnMagnetPlace.textContent = active
    ? 'Pose d’aimant en cours (cliquer pour annuler)'
    : 'Placer un aimant entre deux pièces'
  el.magnetPoseActions.classList.toggle('hidden', !active)
  el.btnMagnetConfirm.disabled = !(active && state.pendingMagnetA && state.pendingMagnetB)
  updateMagnetHoleHint(readMagnetFields())
}

function rebuildMagnetPreviews() {
  for (const mesh of magnetGroup.children) {
    mesh.traverse((o) => {
      if (o.geometry) o.geometry.dispose()
    })
  }
  magnetGroup.clear()
  const s = state.globalScale ?? 1
  const previews = state.magnets.map((mag) => ({
    center: new THREE.Vector3().fromArray(mag.center),
    axis: new THREE.Vector3().fromArray(mag.axis).normalize(),
    diameter: mag.diameter, clearance: mag.clearance,
    depthA: mag.depthA, depthB: mag.depthB,
  }))

  // Aperçu en cours : positionné par le guizmo de l'aimant (déplaçable avant validation)
  if (state.pickMode === 'magnetReview' && state.pendingMagnetPose) {
    const frame = pendingMagnetPoseFrame()
    if (frame) previews.push({ ...frame, ...readMagnetFields() })
  }

  for (const mag of previews) {
    const { axis, center } = mag
    const radius = (mag.diameter + mag.clearance) / 2 * s
    for (const side of [{ depth: mag.depthA, sign: -1 }, { depth: mag.depthB, sign: +1 }]) {
      const depth = side.depth * s
      if (!(depth > 0) || !(radius > 0)) continue
      const g = new THREE.CylinderGeometry(radius, radius, depth, 32)
      const dir = axis.clone().multiplyScalar(side.sign)
      const mesh = new THREE.Mesh(g, magnetPreviewMat)
      mesh.position.copy(center).addScaledVector(dir, depth / 2)
      mesh.quaternion.setFromUnitVectors(MAGNET_UP, dir)
      mesh.renderOrder = 2
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), magnetPreviewLineMat))
      magnetGroup.add(mesh)
    }
  }

  const pickA = isMagnetMode() && !state.pendingMagnetB && worldMagnetPick(state.pendingMagnetA)
  if (pickA) {
    const g = new THREE.SphereGeometry(1.3 * s, 16, 12)
    const mesh = new THREE.Mesh(g, magnetPreviewMat)
    mesh.position.copy(pickA.point)
    mesh.renderOrder = 2
    magnetGroup.add(mesh)
  }
}

function renderMagnetList() {
  el.magnetEmpty.classList.toggle('hidden', state.magnets.length > 0)
  el.magnetList.querySelectorAll('.magnet-item').forEach((n) => n.remove())
  state.magnets.forEach((mag, i) => {
    const a = models.find((m) => m.id === mag.modelA)
    const b = models.find((m) => m.id === mag.modelB)
    const item = document.createElement('div')
    item.className = 'model-item magnet-item' + (state.selectedMagnetId === mag.id ? ' selected' : '')
    item.innerHTML = `
      <span class="model-swatch"></span>
      <span class="model-name" title="Aimant ${i + 1}">Aimant ${i + 1} : ${escapeHtml(a?.name || '?')} ↔ ${escapeHtml(b?.name || '?')}</span>
      <span class="model-meta">Ø${fmtDim(mag.diameter + mag.clearance)} × ${fmtDim(mag.depthA)}/${fmtDim(mag.depthB)}</span>
      <button class="icon-btn" title="Supprimer" data-action="delete">✕</button>
    `
    item.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'delete') {
        removeMagnet(mag.id)
        return
      }
      state.selectedMagnetId = mag.id
      syncMagnetFields()
      renderMagnetList()
      activateMagnetGizmo()
      setStatus(`Aimant ${i + 1} sélectionné : G pour déplacer le logement, R pour orienter son axe.`)
    })
    el.magnetList.appendChild(item)
  })
  el.btnMagnetRemove.classList.toggle('hidden', !state.selectedMagnetId)
}

function syncMagnetUI() {
  if (state.selectedMagnetId && !selectedMagnet()) {
    state.selectedMagnetId = null
    state.magnetGizmoActive = false
  }
  syncMagnetFields()
  renderMagnetList()
  rebuildMagnetPreviews()
}

function addMagnetBetween(A, B) {
  const frame = pendingMagnetPoseFrame() || magnetFrameBetween(A, B)
  if (!frame) return
  const { center, axis } = frame
  const dims = readMagnetFields()
  const mag = {
    id: `g${Date.now()}${Math.random().toString(16).slice(2, 6)}`,
    modelA: A.model.id,
    modelB: B.model.id,
    center: center.toArray(),
    axis: axis.toArray(),
    faceA: A.point.toArray(), // ancre de la face A pour garantir la découpe
    faceB: B.point.toArray(), // ancre de la face B pour garantir la découpe
    ...dims,
  }
  state.magnets.push(mag)
  state.magnetDefaults = { ...dims }
  state.selectedMagnetId = mag.id
  syncMagnetUI()
  recordHistory()
  setStatus(`Aimant #${state.magnets.length} placé entre « ${A.model.name} » et « ${B.model.name} ».`)
}

function removeMagnet(id) {
  const i = state.magnets.findIndex((x) => x.id === id)
  if (i < 0) return
  state.magnets.splice(i, 1)
  if (state.selectedMagnetId === id) {
    state.selectedMagnetId = null
    state.magnetGizmoActive = false
  }
  syncMagnetUI()
  attachGizmo()
  recordHistory()
  setStatus('Emplacement d\'aimant supprimé.')
}

el.btnMagnetPlace.addEventListener('click', () => {
  if (isMagnetMode()) {
    setPickMode(null)
    setStatus('Pose d’aimant annulée.')
    return
  }
  if (models.filter((m) => m.mesh.visible).length < 2) {
    setStatus('Importez au moins deux pièces visibles pour placer un aimant.')
    return
  }
  setPickMode('magnetA')
})
el.btnMagnetCancel.addEventListener('click', () => {
  setPickMode(null)
  setStatus('Pose d’aimant annulée.')
})
el.btnMagnetConfirm.addEventListener('click', () => {
  if (!isMagnetMode('magnetReview')) return
  const A = worldMagnetPick(state.pendingMagnetA)
  const B = worldMagnetPick(state.pendingMagnetB)
  if (!A || !B || A.model === B.model) return
  addMagnetBetween(A, B) // lit la pose ajustée avant setPickMode(null) qui l'efface
  setPickMode(null)
  // Le guizmo disparaît après validation (réaffichable en cliquant l'aimant dans la liste)
  state.selectedMagnetId = null
  state.magnetGizmoActive = false
  state.selected = null
  syncMagnetUI()
  attachGizmo()
  renderModelList()
  updateStlTransparency()
  setStatus(`Aimant #${state.magnets.length} placé entre « ${A.model.name} » et « ${B.model.name} ». Cliquez-le dans la liste pour réafficher son guizmo.`)
})
el.magnetTransparent.addEventListener('change', () => {
  updateStlTransparency()
})
el.btnMagnetRemove.addEventListener('click', () => {
  if (state.selectedMagnetId) removeMagnet(state.selectedMagnetId)
})
for (const input of [el.magnetDiameter, el.magnetClearance, el.magnetDepthA, el.magnetDepthB]) {
  input.addEventListener('input', () => {
    const dims = readMagnetFields()
    const mag = !isMagnetMode() && selectedMagnet()
    if (mag) Object.assign(mag, dims)
    state.magnetDefaults = { ...dims }
    updateMagnetHoleHint(dims)
    rebuildMagnetPreviews()
    renderMagnetList()
  })
  input.addEventListener('change', () => recordHistory())
}

// ---------------------------------------------------------------------------
// Clic dans la vue : sélection de modèle, face, pivot ou décalque
// ---------------------------------------------------------------------------
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
let downPos = null

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button === 0) downPos = transform.axis ? null : { x: e.clientX, y: e.clientY }
})

renderer.domElement.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || !downPos || transform.dragging) return
  const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y)
  downPos = null
  if (dist > 5) return

  const rect = renderer.domElement.getBoundingClientRect()
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)

  if (state.pickMode === 'brush') return

  if (state.pickMode === 'paint') {
    paintAt()
    return
  }

  const meshes = models.filter((m) => m.mesh.visible).map((m) => m.mesh)
  const hits = raycaster.intersectObjects(meshes, false)
  if (!hits.length) {
    if (!state.pickMode) selectModel(null)
    return
  }

  const hit = hits[0]
  const model = models.find((m) => m.mesh === hit.object)
  const faceIds = hit.object.geometry.attributes.faceId
  const faceIndex = faceIds ? faceIds.getX(hit.face.a) : hit.faceIndex

  if (state.pickMode === 'A' || state.pickMode === 'B') {
    if (faceIndex == null) return
    if (state.pickMode === 'A') {
      state.faceA = { model, faceIndex }
      setPickMode('B')
    } else {
      state.faceB = { model, faceIndex }
      setPickMode(null)
    }
    rebuildFaceMarkers()
    updateGlueUI()
    setStatus(state.faceA && state.faceB
      ? 'Deux faces sélectionnées. Cliquez sur « Assembler ».'
      : 'Face A choisie. Sélectionnez maintenant la face B.')
    return
  }

  if (state.pickMode === 'magnetA' || state.pickMode === 'magnetB') {
    if (faceIndex == null) return
    const face = getFaceWorld(model, faceIndex)
    if (!face) return
    const normal = face.normal.clone()
    if (normal.dot(raycaster.ray.direction) > 0) normal.negate()
    const pick = makeLocalMagnetPick(model, hit.point, normal)
    if (state.pickMode === 'magnetA') {
      state.pendingMagnetA = pick
      setPickMode('magnetB')
      setStatus(`Face A (« ${model.name} ») choisie. Ajustez les pièces au guizmo si besoin, puis cliquez une face de l'autre pièce.`)
    } else {
      const A = state.pendingMagnetA
      if (!A || A.model === model) {
        setStatus('Cliquez sur une face de l\'autre pièce (Échap pour annuler).')
        return
      }
      state.pendingMagnetB = pick
      const Aw = worldMagnetPick(state.pendingMagnetA)
      const Bw = worldMagnetPick(state.pendingMagnetB)
      const frame = Aw && Bw && Aw.model !== Bw.model ? magnetFrameBetween(Aw, Bw) : null
      if (!frame) {
        setStatus('Impossible de déterminer la position de l’aimant entre ces deux faces.')
        return
      }
      state.pendingMagnetPose = { center: frame.center.toArray(), axis: frame.axis.toArray() }
      setPickMode('magnetReview')
    }
    return
  }

  if (state.pickMode === 'pivot') {
    const face = getFaceWorld(model, faceIndex)
    if (!face) return
    selectModel(model)
    setGizmoLocked(true, true)
    setPivotLocal(model.mesh.worldToLocal(face.center.clone()),
      'Pivot placé sur la face. Guizmo re-verrouillé sur le modèle.')
    setPickMode(null)
    return
  }

  if (state.pickMode === 'logo') {
    const face = getFaceWorld(model, faceIndex)
    if (!face || !state.sharedLogo) return
    const frame = frameFromFace(face)
    state.sharedLogo.origin = frame.origin.toArray()
    state.sharedLogo.normal = frame.normal.toArray()
    state.sharedLogo.up = frame.up.toArray()
    setPickMode(null)
    rebuildSharedLogo()
    selectLogo()
    setStatus('Repère du logo placé : le logo est découpé sur chaque pièce visible. Ajustez sa taille et son décalage.')
    return
  }

  if (state.pickMode === 'decal') {
    const face = getFaceWorld(model, faceIndex)
    if (!face || !state.pendingDecal) return
    try {
      applyDecal(model, faceIndex, state.pendingDecal, state.decalSize, state.decalRelief)
      el.decalSizeField.classList.remove('hidden')
      el.decalReliefField.classList.remove('hidden')
      el.btnRemoveDecal.classList.remove('hidden')
      setStatus(`Décalque « ${state.pendingDecal.name} » appliqué sur ${model.name}.`)
    } catch (err) {
      console.error(err)
      setStatus(err.message || 'Impossible de poser ce décalque.')
    }
    setPickMode(null)
    return
  }

  selectModel(model)
})

// ---------------------------------------------------------------------------
// Pinceau libre
// ---------------------------------------------------------------------------
// Les traits d'une pièce sont notés dans son repère ; ceux du logo multi-pièces
let brushing = null

// Échelle de la pièce : 1 pour un STL, la taille actuelle pour un logo 3D
function pieceScale(model) {
  if (model.source.type !== 'svg3d') return new THREE.Vector3(1, 1, 1)
  const size = (model.baseGeometry || model.mesh.geometry).boundingBox.getSize(new THREE.Vector3())
  const s = Math.max(size.x, size.y)
  return new THREE.Vector3(s, s, size.z)
}

// À appeler avant le premier coup : garde la géométrie d'origine pour les faces
function keepBase(model) {
  if (model.baseGeometry) return
  const geometry = model.mesh.geometry
  model.baseGeometry = geometry.clone()
  const ids = new Float32Array(geometry.attributes.position.count)
  for (let i = 0; i < ids.length; i++) ids[i] = Math.floor(i / 3)
  geometry.setAttribute('faceId', new THREE.BufferAttribute(ids, 1))
}

function stampPiece(model, stroke, points) {
  keepBase(model)
  const scale = pieceScale(model)
  brushStroke(model.mesh.geometry, {
    points: points.map((p) => new THREE.Vector3().fromArray(p).multiply(scale)),
    radius: stroke.r * scale.x,
    color: stroke.color,
  })
}

function stampSharedLogo(stroke, points) {
  const frame = sharedLogoFrame()
  const width = state.sharedLogo.width
  const world = points.map((p) => frame.center.clone()
    .addScaledVector(frame.U, p[0] * width)
    .addScaledVector(frame.V, p[1] * width))
  for (const m of models) {
    if (!m.sharedLogoMesh) continue
    m.mesh.updateMatrixWorld(true)
    const inverse = m.mesh.matrixWorld.clone().invert()
    brushStroke(m.sharedLogoMesh.geometry, {
      points: world.map((p) => p.clone().applyMatrix4(inverse)),
      axis: frame.N.clone().transformDirection(inverse),
      radius: stroke.r * width / m.mesh.scale.x,
      color: stroke.color,
    })
  }
}

function replayPiece(model) {
  setPaint(model.mesh.geometry, model.paint)
  for (const s of model.strokes) stampPiece(model, s, s.points)
}

function replaySharedLogo() {
  const s = state.sharedLogo
  for (const m of models) {
    if (m.sharedLogoMesh) setPaint(m.sharedLogoMesh.geometry, s.paint)
  }
  for (const stroke of s.strokes || []) stampSharedLogo(stroke, stroke.points)
}

// Lance un rayon et ajoute le point touché au trait en cours
function collectBrushPoint(clientX, clientY, pending) {
  const rect = renderer.domElement.getBoundingClientRect()
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  const visible = models.filter((m) => m.mesh.visible)
  const targets = visible.flatMap((m) => (m.sharedLogoMesh ? [m.mesh, m.sharedLogoMesh] : [m.mesh]))
  const hit = raycaster.intersectObjects(targets, false)[0]
  if (!hit) {
    brushing.strokes.clear() // ne pas relier les deux côtés d'un vide
    return false
  }

  const model = visible.find((m) => m.mesh === hit.object)
  const owner = model || state.sharedLogo
  const radius = Number($('brush-size').value) // unités de la scène
  let point, r
  if (model) {
    const scale = pieceScale(model)
    point = model.mesh.worldToLocal(hit.point.clone()).divide(scale).toArray()
    r = radius / scale.x / model.mesh.scale.x
  } else {
    const frame = sharedLogoFrame()
    const rel = hit.point.clone().sub(frame.center)
    point = [rel.dot(frame.U) / owner.width, rel.dot(frame.V) / owner.width]
    r = radius / owner.width
  }

  let stroke = brushing.strokes.get(owner)
  let last = stroke?.points[stroke.points.length - 1]
  const gap = last ? Math.hypot(...point.map((v, i) => v - last[i])) : 0
  if (last && gap < stroke.r * 0.3) return true
  if (!stroke || gap > stroke.r * 8) {
    stroke = { color: $('brush-erase').checked ? null : $('paint-color').value, r, points: [] }
    brushing.strokes.set(owner, stroke)
    owner.strokes = [...(owner.strokes || []), stroke]
    last = null
  }
  stroke.points.push(point)

  let segment = pending.get(stroke)
  if (!segment) pending.set(stroke, segment = { model, points: last ? [last] : [] })
  segment.points.push(point)
  return true
}

// Une seule mise à jour par image, quel que soit le nombre d'événements souris
function flushBrush() {
  if (!brushing) return
  brushing.frame = null
  const { x, y, nextX, nextY } = brushing
  const steps = Math.max(1, Math.min(4, Math.ceil(Math.hypot(nextX - x, nextY - y) / 20)))
  const pending = new Map()
  for (let i = 1; i <= steps; i++) {
    collectBrushPoint(x + (nextX - x) * i / steps, y + (nextY - y) * i / steps, pending)
  }
  brushing.x = nextX
  brushing.y = nextY
  for (const [stroke, { model, points }] of pending) {
    if (model) stampPiece(model, stroke, points)
    else stampSharedLogo(stroke, points)
  }
}

// Phase de capture : le pinceau passe avant la rotation de la caméra
el.viewport.addEventListener('pointerdown', (e) => {
  if (state.pickMode !== 'brush' || e.button !== 0 || e.target !== renderer.domElement) return
  brushing = { x: e.clientX, y: e.clientY, nextX: e.clientX, nextY: e.clientY, strokes: new Map(), frame: null }
  const pending = new Map()
  if (!collectBrushPoint(e.clientX, e.clientY, pending)) {
    brushing = null // clic dans le vide : on tourne la vue
    return
  }
  orbit.enabled = false
  for (const [stroke, { model, points }] of pending) {
    if (model) stampPiece(model, stroke, points)
    else stampSharedLogo(stroke, points)
  }
}, true)

window.addEventListener('pointermove', (e) => {
  if (!brushing) return
  brushing.nextX = e.clientX
  brushing.nextY = e.clientY
  brushing.frame ??= requestAnimationFrame(flushBrush)
})

for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, () => {
    if (!brushing) return
    if (brushing.frame) {
      cancelAnimationFrame(brushing.frame)
      flushBrush()
    }
    brushing = null
    orbit.enabled = true
  })
}

$('btn-brush').addEventListener('click', () => setPickMode(state.pickMode === 'brush' ? null : 'brush'))

$('brush-size').addEventListener('input', (e) => {
  const value = Number(e.target.value)
  $('brush-size-val').textContent = `${fmtNum(value)}${fmtMm(value)}`
})

// ---------------------------------------------------------------------------
// Peinture des éléments d'un logo
// ---------------------------------------------------------------------------
function paintAt() {
  const visible = models.filter((m) => m.mesh.visible)
  const targets = visible.flatMap((m) => (m.sharedLogoMesh ? [m.mesh, m.sharedLogoMesh] : [m.mesh]))
  const hit = raycaster.intersectObjects(targets, false)[0]
  const ids = hit?.object.geometry.attributes.shapeId
  if (!ids) {
    setStatus('Cliquez sur un élément d’un logo 3D ou multi-pièces.')
    return
  }
  const index = ids.getX(hit.face.a)
  if (index < 0) {
    setStatus('Sur un STL, utilisez le pinceau libre.')
    return
  }
  const color = $('paint-color').value
  const model = visible.find((m) => m.mesh === hit.object)
  if (model) {
    model.paint = { ...model.paint, [index]: color }
    replayPiece(model)
  } else {
    const s = state.sharedLogo
    s.paint = { ...s.paint, [index]: color }
    replaySharedLogo()
  }
}

$('btn-paint').addEventListener('click', () => setPickMode(state.pickMode === 'paint' ? null : 'paint'))

$('btn-paint-reset').addEventListener('click', () => {
  for (const m of models) {
    m.paint = {}
    m.strokes = []
    setPaint(m.mesh.geometry)
    if (m.sharedLogoMesh) setPaint(m.sharedLogoMesh.geometry)
  }
  if (state.sharedLogo) {
    state.sharedLogo.paint = {}
    state.sharedLogo.strokes = []
  }
  setStatus('Peinture effacée.')
})

// ---------------------------------------------------------------------------
// Logo SVG : extrusion 3D, logo multi-pièces & décalque incrusté
// ---------------------------------------------------------------------------
function svgTargetSize() {
  return state.globalScale ? 35 : 40
}

function fmtNum(value) {
  return Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
}

function fmtMm(sceneValue) {
  return state.globalScale
    ? ` ≈ ${Math.round(sceneValue / state.globalScale)} mm`
    : ''
}

function frameFromFace(face) {
  const N = face.normal.clone().normalize()
  let V = new THREE.Vector3(0, 1, 0).addScaledVector(N, -N.y)
  if (V.lengthSq() < 1e-6) V.set(0, 0, 1).addScaledVector(N, -N.z)
  if (V.lengthSq() < 1e-6) V.set(1, 0, 0).addScaledVector(N, -N.x)
  V.normalize()
  const U = V.clone().cross(N).normalize()
  return { origin: face.center.clone(), normal: N, up: V, U, V, N }
}

function sharedLogoFrame() {
  const s = state.sharedLogo
  if (!s) return null
  const origin = new THREE.Vector3().fromArray(s.origin)
  const N = new THREE.Vector3().fromArray(s.normal).normalize()
  let V = new THREE.Vector3().fromArray(s.up).addScaledVector(N, -new THREE.Vector3().fromArray(s.up).dot(N))
  if (V.lengthSq() < 1e-6) V.set(0, 1, 0).addScaledVector(N, -N.y)
  if (V.lengthSq() < 1e-6) V.set(0, 0, 1).addScaledVector(N, -N.z)
  V.normalize()
  const U = V.clone().cross(N).normalize()
  const rad = THREE.MathUtils.degToRad(s.rotation || 0)
  const c = Math.cos(rad)
  const sn = Math.sin(rad)
  const Ur = U.clone().multiplyScalar(c).addScaledVector(V, sn)
  const Vr = V.clone().multiplyScalar(c).addScaledVector(U, -sn)
  const center = origin.clone().addScaledVector(Ur, s.offsetU).addScaledVector(Vr, s.offsetV)
  return { origin, center, U: Ur, V: Vr, N }
}

async function getSvgTexture(svgText) {
  if (!textureCache.has(svgText)) {
    textureCache.set(svgText, await svgToTexture(svgText))
  }
  return textureCache.get(svgText)
}

async function importSvg3dFile(file) {
  await withLoader(`Import du logo SVG 3D « ${file.name} »…`, async () => {
    try {
      const text = await file.text()
      const parsed = parseSvgShapes(text)
      const targetSize = svgTargetSize()
      const thicknessRatio = Number(el.svgThickness.value) / 100
      const sizePercent = Number(el.svgScale.value)
      const geometry = buildExtrudedSvgGeometry(
        parsed.shapes, parsed.width, parsed.height,
        targetSize * sizePercent / 100, thicknessRatio,
      )
      createBaseModel(file.name, geometry, {
        type: 'svg3d', text, targetSize, thicknessRatio, sizePercent,
      })
      updateLightsForScene()
      fitView()
    } catch (err) {
      console.error(err)
      setStatus(`Erreur lors de l'import SVG 3D de ${file.name} : ${err.message}`)
    }
  })
}

el.svg3dInput.addEventListener('change', (e) => {
  const file = e.target.files[0]
  if (file) importSvg3dFile(file)
  el.svg3dInput.value = ''
})

function rebuildSvg3dGeometry(model, thicknessRatio, sizePercent) {
  const parsed = parseSvgShapes(model.source.text)
  const worldPivot = model.mesh.localToWorld(model.pivotLocal.clone())
  const newGeometry = buildExtrudedSvgGeometry(
    parsed.shapes, parsed.width, parsed.height,
    model.source.targetSize * sizePercent / 100, thicknessRatio,
  )
  model.mesh.geometry.dispose()
  model.mesh.geometry = newGeometry
  model.baseGeometry?.dispose()
  model.baseGeometry = null
  replayPiece(model)
  model.mesh.updateMatrixWorld(true)
  model.pivotLocal.copy(model.mesh.worldToLocal(worldPivot))
  model.source.thicknessRatio = thicknessRatio
  model.source.sizePercent = sizePercent
  renderModelList()
  updateLightsForScene()
  scheduleSharedLogoRebuild()
}

el.svgScale.addEventListener('input', (e) => {
  const pct = Number(e.target.value)
  el.svgScaleVal.textContent = `${pct} %`
  const m = state.selected
  if (m && m.source.type === 'svg3d') {
    rebuildSvg3dGeometry(m, m.source.thicknessRatio, pct)
  }
})

el.svgThickness.addEventListener('input', (e) => {
  const pct = Number(e.target.value)
  el.svgThicknessVal.textContent = `${pct} %`
  const m = state.selected
  if (m && m.source.type === 'svg3d') {
    rebuildSvg3dGeometry(m, pct / 100, m.source.sizePercent)
  }
})

// ---------------------------------------------------------------------------
// Logo réparti sur plusieurs pièces (relief 3D découpé par pièce)
// ---------------------------------------------------------------------------
let sharedLogoPreview = null
let sharedLogoRebuildTimer = null

function clearSharedLogoMeshes() {
  for (const m of models) {
    if (m.sharedLogoMesh) {
      m.mesh.remove(m.sharedLogoMesh)
      m.sharedLogoMesh.geometry.dispose()
      m.sharedLogoMesh.material.dispose()
      m.sharedLogoMesh = null
    }
  }
  if (sharedLogoPreview) {
    scene.remove(sharedLogoPreview)
    sharedLogoPreview.geometry.dispose()
    sharedLogoPreview.material.dispose()
    sharedLogoPreview = null
  }
}

function scheduleSharedLogoRebuild() {
  if (!state.sharedLogo) return
  clearTimeout(sharedLogoRebuildTimer)
  sharedLogoRebuildTimer = setTimeout(rebuildSharedLogo, 120)
}

function rebuildSharedLogo() {
  clearTimeout(sharedLogoRebuildTimer)
  clearSharedLogoMeshes()
  const s = state.sharedLogo
  if (!s) return
  const frame = sharedLogoFrame()
  let frontMax = -Infinity
  let anyPiece = false

  for (const m of models) {
    if (!m.mesh.visible) continue
    const bounds = projectBoundsOnPlane(m.mesh, frame.center, frame.U, frame.V, frame.N)
    if (!Number.isFinite(bounds.maxN)) continue
    anyPiece = true
    if (bounds.maxN > frontMax) frontMax = bounds.maxN

    const geometry = buildClippedLogoGeometry({
      svgText: s.svgText,
      logoWidth: s.width,
      planeOrigin: frame.center,
      U: frame.U, V: frame.V, N: frame.N,
      clip: { minU: bounds.minU, maxU: bounds.maxU, minV: bounds.minV, maxV: bounds.maxV },
      baseDepth: bounds.maxN + 0.04,
      depth: s.thickness,
      targetMatrixInv: m.mesh.matrixWorld.clone().invert(),
      region: frontFaceRegion(m.mesh, frame.center, frame.U, frame.V, frame.N, bounds.maxN),
    })
    if (!geometry) continue
    const logoMesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      ...partEnv,
      color: new THREE.Color(s.color),
      roughness: 0.35,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }))
    enablePaint(logoMesh.material)
    logoMesh.castShadow = true
    logoMesh.receiveShadow = true
    logoMesh.userData.incorporatedLogo = true
    m.mesh.add(logoMesh)
    m.sharedLogoMesh = logoMesh
  }

  replaySharedLogo()

  if (s.showPreview && anyPiece) {
    const previewGeometry = buildClippedLogoGeometry({
      svgText: s.svgText,
      logoWidth: s.width,
      planeOrigin: frame.center,
      U: frame.U, V: frame.V, N: frame.N,
      clip: { minU: -1e6, maxU: 1e6, minV: -1e6, maxV: 1e6 },
      baseDepth: Math.max(frontMax, 0) + 0.15,
      depth: 0.01,
    })
    if (previewGeometry) {
      sharedLogoPreview = new THREE.Mesh(previewGeometry, new THREE.MeshBasicMaterial({
        color: 0x5b8cff,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
      }))
      sharedLogoPreview.renderOrder = 4
      scene.add(sharedLogoPreview)
    }
  }
}

function syncSharedLogoUI() {
  const s = state.sharedLogo
  el.sharedLogoControls.classList.toggle('hidden', !s)
  if (!s) return
  el.logoWidth.value = String(s.width)
  el.logoWidthVal.textContent = `${fmtNum(s.width)}${fmtMm(s.width)}`
  el.logoOffsetU.value = String(s.offsetU)
  el.logoOffsetUVal.textContent = fmtNum(s.offsetU)
  el.logoOffsetV.value = String(s.offsetV)
  el.logoOffsetVVal.textContent = fmtNum(s.offsetV)
  el.logoRotation.value = String(s.rotation)
  el.logoRotationVal.value = s.rotation
  el.logoRelief.value = String(s.thickness)
  el.logoReliefVal.textContent = fmtNum(s.thickness)
  el.logoColor.value = s.color
  el.logoColorVal.textContent = s.color
  el.logoPreview.checked = s.showPreview !== false
}

el.svgSharedInput.addEventListener('change', async (e) => {
  const file = e.target.files[0]
  if (!file) return
  await withLoader(`Chargement du logo multi-pièces « ${file.name} »…`, async () => {
    try {
      const text = await file.text()
      parseSvgShapes(text)
      const bbox = new THREE.Box3()
      let any = false
      for (const m of models) {
        if (m.mesh.visible) { bbox.expandByObject(m.mesh); any = true }
      }
      const size = any
        ? Math.max(bbox.getSize(new THREE.Vector3()).x, bbox.getSize(new THREE.Vector3()).y, 40)
        : 200
      const origin = any
        ? bbox.getCenter(new THREE.Vector3()).setZ(bbox.max.z)
        : new THREE.Vector3(0, 0, 0)
      state.sharedLogo = {
        svgText: text,
        name: file.name,
        origin: origin.toArray(),
        normal: [0, 0, 1],
        up: [0, 1, 0],
        width: Math.round(size),
        offsetU: 0,
        offsetV: 0,
        rotation: 0,
        thickness: 0.4,
        color: el.logoColor.value,
        showPreview: true,
      }
      syncSharedLogoUI()
      rebuildSharedLogo()
      selectLogo()
      setStatus(`Logo « ${file.name} » chargé. Cliquez sur « Placer le repère » puis ajustez taille et décalage.`)
    } catch (err) {
      console.error(err)
      setStatus(`Erreur lors de la lecture de ${file.name} : ${err.message}`)
    }
  })
  el.svgSharedInput.value = ''
})

el.btnLogoPlace.addEventListener('click', () => {
  if (!state.sharedLogo) return
  setPickMode(state.pickMode === 'logo' ? null : 'logo')
})

$('btn-logo-gizmo').addEventListener('click', () => {
  setPickMode(null)
  selectLogo()
})

el.btnLogoRemove.addEventListener('click', () => {
  state.logoActive = false
  transform.detach()
  state.sharedLogo = null
  setPickMode(null)
  clearSharedLogoMeshes()
  syncSharedLogoUI()
  setStatus('Logo multi-pièces retiré.')
})

function onSharedLogoInput(key, value, valueEl, suffix = '') {
  if (!state.sharedLogo) return
  state.sharedLogo[key] = value
  valueEl.textContent = `${fmtNum(value)}${suffix}`
  if (key === 'width') valueEl.textContent += fmtMm(value)
  if (key === 'rotation') valueEl.value = value
  if (state.logoActive) syncLogoPivot()
  scheduleSharedLogoRebuild()
}

el.logoWidth.addEventListener('input', (e) =>
  onSharedLogoInput('width', Number(e.target.value), el.logoWidthVal))
el.logoOffsetU.addEventListener('input', (e) =>
  onSharedLogoInput('offsetU', Number(e.target.value), el.logoOffsetUVal))
el.logoOffsetV.addEventListener('input', (e) =>
  onSharedLogoInput('offsetV', Number(e.target.value), el.logoOffsetVVal))
el.logoRotation.addEventListener('input', (e) =>
  onSharedLogoInput('rotation', Number(e.target.value), el.logoRotationVal))
el.logoRotationVal.addEventListener('change', (e) => {
  const value = e.target.valueAsNumber
  if (!state.sharedLogo || !Number.isFinite(value)) return
  state.sharedLogo.rotation = ((value % 360) + 360) % 360
  syncSharedLogoUI()
  if (state.logoActive) syncLogoPivot()
  scheduleSharedLogoRebuild()
})
el.logoRelief.addEventListener('input', (e) =>
  onSharedLogoInput('thickness', Number(e.target.value), el.logoReliefVal))

el.logoColor.addEventListener('input', (e) => {
  if (!state.sharedLogo) return
  state.sharedLogo.color = e.target.value
  el.logoColorVal.textContent = e.target.value
  scheduleSharedLogoRebuild()
})

el.logoPreview.addEventListener('change', (e) => {
  if (!state.sharedLogo) return
  state.sharedLogo.showPreview = e.target.checked
  rebuildSharedLogo()
})

// ---------------------------------------------------------------------------
// Décalque plat + relief incrusté sur une face
// ---------------------------------------------------------------------------
el.svgDecalInput.addEventListener('change', async (e) => {
  const file = e.target.files[0]
  if (!file) return
  await withLoader(`Lecture du décalque « ${file.name} »…`, async () => {
    try {
      const text = await file.text()
      const { texture, aspect } = await getSvgTexture(text)
      state.pendingDecal = { svgText: text, texture, aspect, name: file.name }
      setPickMode('decal')
      el.decalSizeField.classList.remove('hidden')
      el.decalReliefField.classList.remove('hidden')
      el.btnRemoveDecal.classList.remove('hidden')
    } catch (err) {
      console.error(err)
      setStatus(`Erreur lors de la lecture de ${file.name} : ${err.message}`)
    }
  })
  el.svgDecalInput.value = ''
})

function disposeDecalEntry(d) {
  d.mesh.geometry.dispose()
  d.mesh.material.dispose()
  if (d.reliefMesh) {
    d.reliefMesh.parent?.remove(d.reliefMesh)
    d.reliefMesh.geometry.dispose()
    d.reliefMesh.material.dispose()
    d.reliefMesh = null
  }
}

function buildDecalGeometry(model, face, decalData, size, thickness, color) {
  const frame = frameFromFace(face)
  const bounds = projectBoundsOnPlane(model.mesh, face.center, frame.U, frame.V, frame.N)
  const flat = createDecalMesh(
    model.mesh, face, decalData.texture, decalData.aspect, size, frame,
  )
  let relief = null
  const geometry = buildClippedLogoGeometry({
    region: frontFaceRegion(model.mesh, face.center, frame.U, frame.V, frame.N, bounds.maxN),
    svgText: decalData.svgText,
    logoWidth: size,
    planeOrigin: face.center,
    U: frame.U, V: frame.V, N: frame.N,
    clip: { minU: bounds.minU, maxU: bounds.maxU, minV: bounds.minV, maxV: bounds.maxV },
    baseDepth: bounds.maxN + 0.04,
    depth: thickness,
    targetMatrixInv: model.mesh.matrixWorld.clone().invert(),
  })
  if (geometry) {
    relief = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      ...partEnv,
      color: new THREE.Color(color || el.logoColor.value),
      roughness: 0.35,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }))
    relief.castShadow = true
    relief.receiveShadow = true
    relief.userData.incorporatedLogo = true
    model.mesh.add(relief)
  }
  return { flat, relief }
}

function applyDecal(model, faceIndex, decalData, size, thickness = state.decalRelief, color = null) {
  const face = getFaceWorld(model, faceIndex)
  if (!face) throw new Error('Face introuvable.')
  const { flat, relief } = buildDecalGeometry(model, face, decalData, size, thickness, color)
  model.decals.push({
    mesh: flat,
    reliefMesh: relief,
    svgText: decalData.svgText,
    faceIndex,
    size,
    thickness,
    color: color || el.logoColor.value,
  })
  state.lastDecalModel = model
}

function removeLastDecal() {
  const m = state.lastDecalModel || state.selected
  if (!m || !m.decals.length) return
  const d = m.decals.pop()
  m.mesh.remove(d.mesh)
  disposeDecalEntry(d)
  syncSvgControls()
  setStatus('Dernier décalque retiré.')
}

el.btnRemoveDecal.addEventListener('click', removeLastDecal)

function updateLastDecal() {
  const m = state.lastDecalModel || state.selected
  if (!m || !m.decals.length) return
  const d = m.decals[m.decals.length - 1]
  const tex = textureCache.get(d.svgText)
  if (!tex) return
  m.mesh.remove(d.mesh)
  disposeDecalEntry(d)
  try {
    const { flat, relief } = buildDecalGeometry(
      m, getFaceWorld(m, d.faceIndex), { svgText: d.svgText, ...tex },
      state.decalSize, state.decalRelief, d.color,
    )
    d.mesh = flat
    d.reliefMesh = relief
    d.size = state.decalSize
    d.thickness = state.decalRelief
  } catch (err) {
    console.error(err)
    m.decals.pop()
    setStatus(err.message || 'Impossible de redimensionner ce décalque.')
  }
}

el.decalSize.addEventListener('input', (e) => {
  state.decalSize = Number(e.target.value)
  el.decalSizeVal.textContent = `${fmtNum(state.decalSize)}${fmtMm(state.decalSize)}`
  updateLastDecal()
})

el.decalRelief.addEventListener('input', (e) => {
  state.decalRelief = Number(e.target.value)
  el.decalReliefVal.textContent = fmtNum(state.decalRelief)
  updateLastDecal()
})

function syncSvgControls() {
  const m = state.selected
  const isSvg3d = Boolean(m && m.source.type === 'svg3d')
  el.svgScaleField.classList.toggle('hidden', !isSvg3d)
  el.svgThicknessField.classList.toggle('hidden', !isSvg3d)
  if (isSvg3d) {
    const pct = Math.round(m.source.sizePercent ?? 100)
    el.svgScale.value = String(Math.max(10, Math.min(500, pct)))
    el.svgScaleVal.textContent = `${pct} %`
    const thick = Math.round(m.source.thicknessRatio * 100)
    el.svgThickness.value = String(Math.max(1, Math.min(40, thick)))
    el.svgThicknessVal.textContent = `${thick} %`
  }
  syncSharedLogoUI()
  const hasDecal = models.some((model) => model.decals.length > 0)
  el.decalSizeField.classList.toggle('hidden', !hasDecal)
  el.decalReliefField.classList.toggle('hidden', !hasDecal)
  el.btnRemoveDecal.classList.toggle('hidden', !hasDecal)
  el.decalSizeVal.textContent = `${fmtNum(state.decalSize)}${fmtMm(state.decalSize)}`
  el.decalReliefVal.textContent = fmtNum(state.decalRelief)
}

// ---------------------------------------------------------------------------
// Apparence
// ---------------------------------------------------------------------------
function syncAppearanceControls() {
  const mat = state.selected?.material
  if (mat) {
    el.colorPicker.value = '#' + mat.color.getHexString()
    el.colorValue.textContent = el.colorPicker.value
    el.roughness.value = mat.roughness
    el.roughnessVal.textContent = Number(mat.roughness).toFixed(2)
    el.metalness.value = mat.metalness
    el.metalnessVal.textContent = Number(mat.metalness).toFixed(2)
  }
}

el.colorPicker.addEventListener('input', (e) => {
  // le code affiché suit toujours la pastille, même sans modèle sélectionné
  el.colorValue.textContent = e.target.value
  if (!state.selected) return
  state.selected.material.color.set(e.target.value)
  el.colorValue.textContent = e.target.value
  renderModelList()
})

el.roughness.addEventListener('input', (e) => {
  if (!state.selected) return
  state.selected.material.roughness = Number(e.target.value)
  el.roughnessVal.textContent = Number(e.target.value).toFixed(2)
})

el.metalness.addEventListener('input', (e) => {
  if (!state.selected) return
  state.selected.material.metalness = Number(e.target.value)
  el.metalnessVal.textContent = Number(e.target.value).toFixed(2)
})

el.bgColor.addEventListener('input', (e) => {
  state.bgColor = e.target.value
  el.bgValue.textContent = e.target.value
  scene.background.set(e.target.value)
  groundMat.color.set(e.target.value).multiplyScalar(0.96)
})

el.showGrid.addEventListener('change', (e) => {
  grid.visible = e.target.checked
})

el.showShadows.addEventListener('change', (e) => {
  renderer.shadowMap.enabled = e.target.checked
  renderer.shadowMap.needsUpdate = true
  for (const m of models) m.material.needsUpdate = true
  groundMat.needsUpdate = true
})

// ---------------------------------------------------------------------------
// Sauvegarde / ouverture d'un projet (.simu.json)
// ---------------------------------------------------------------------------
function buildProjectData() {
  return {
    format: 'simu-rendu',
    version: 3,
    savedAt: new Date().toISOString(),
    globalScale: state.globalScale,
    settings: {
      bgColor: state.bgColor,
      showGrid: el.showGrid.checked,
      showShadows: el.showShadows.checked,
      transformMode: state.transformMode,
      gizmoLocked: state.gizmoLocked,
      decalSize: state.decalSize,
      decalRelief: state.decalRelief,
      glueFlip: el.glueFlip.checked,
    },
    camera: {
      position: camera.position.toArray(),
      target: orbit.target.toArray(),
    },
    sharedLogo: state.sharedLogo ? { ...state.sharedLogo } : null,
    models: models.map((m) => ({
      id: m.id,
      name: m.name,
      type: m.source.type,
      sourceBase64: m.source.type === 'stl' ? arrayBufferToBase64(m.source.buffer) : undefined,
      svgText: m.source.type === 'svg3d' ? m.source.text : undefined,
      svgTargetSize: m.source.type === 'svg3d' ? m.source.targetSize : undefined,
      svgThicknessRatio: m.source.type === 'svg3d' ? m.source.thicknessRatio : undefined,
      svgSizePercent: m.source.type === 'svg3d' ? m.source.sizePercent : undefined,
      position: m.mesh.position.toArray(),
      quaternion: m.mesh.quaternion.toArray(),
      pivotLocal: m.pivotLocal.toArray(),
      color: '#' + m.material.color.getHexString(),
      roughness: m.material.roughness,
      metalness: m.material.metalness,
      visible: m.mesh.visible,
      scale: m.mesh.scale.x,
      paint: m.paint,
      strokes: m.strokes,
      decals: m.decals.map((d) => ({
        svgText: d.svgText,
        faceIndex: d.faceIndex,
        size: d.size,
        thickness: d.thickness,
        color: d.color,
      })),
    })),
    faceA: state.faceA
      ? { modelId: state.faceA.model.id, faceIndex: state.faceA.faceIndex }
      : null,
    faceB: state.faceB
      ? { modelId: state.faceB.model.id, faceIndex: state.faceB.faceIndex }
      : null,
    magnets: state.magnets.map((g) => ({ ...g })),
    magnetDefaults: { ...state.magnetDefaults },
  }
}

async function saveProject() {
  if (magnetPosePending()) return
  await withLoader('Sauvegarde du projet…', async () => {
    try {
      const data = buildProjectData()
      const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')
      const res = await downloadJson(data, `simu-rendu-${stamp}.simu.json`)
      if (!res?.canceled) setStatus(`Projet sauvegardé (${data.models.length} modèle(s)) : ${res?.filePath || res?.name}.`)
      else setStatus('Sauvegarde annulée.')
    } catch (err) {
      console.error(err)
      setStatus(`Impossible de sauvegarder le projet : ${err.message}`)
    }
  })
}

el.btnSaveProject.addEventListener('click', saveProject)

function clearProject() {
  transform.detach()
  clearSharedLogoMeshes()
  state.sharedLogo = null
  state.logoActive = false
  state.magnetGizmoActive = false
  state.magnetPoseLockBefore = undefined
  for (const m of models) {
    scene.remove(m.mesh)
    disposeModel(m)
  }
  models.length = 0
  state.selected = null
  state.faceA = null
  state.faceB = null
  state.pickMode = null
  state.pendingDecal = null
  state.pendingMagnetA = null
  state.pendingMagnetB = null
  state.lastDecalModel = null
  state.magnets = []
  state.selectedMagnetId = null
  state.globalScale = null
  rebuildFaceMarkers()
  updateGlueUI()
  syncMagnetUI()
  renderModelList()
  updateGizmoFab()
}

async function loadProjectData(data) {
  undoHistory.busy = true
  try {
    await loadProjectContent(data)
  } finally {
    resetHistory()
    undoHistory.busy = false
  }
}

async function loadProjectContent(data) {
  if (!data || data.format !== 'simu-rendu' || !Array.isArray(data.models)) {
    throw new Error('Fichier de projet Simu Rendu invalide.')
  }
  clearProject()

  const s = data.settings || {}
  if (s.bgColor) {
    state.bgColor = s.bgColor
    el.bgColor.value = s.bgColor
    el.bgValue.textContent = s.bgColor
    scene.background.set(s.bgColor)
    groundMat.color.set(s.bgColor).multiplyScalar(0.96)
  }
  el.showGrid.checked = s.showGrid !== false
  grid.visible = el.showGrid.checked
  el.showShadows.checked = s.showShadows !== false
  renderer.shadowMap.enabled = el.showShadows.checked
  renderer.shadowMap.needsUpdate = true
  for (const m of models) m.material.needsUpdate = true
  el.glueFlip.checked = Boolean(s.glueFlip)
  state.decalSize = s.decalSize || 30
  state.decalRelief = s.decalRelief || 0.4
  el.decalSize.value = String(state.decalSize)
  el.decalRelief.value = String(state.decalRelief)
  setTransformMode(s.transformMode || 'translate')
  setGizmoLocked(s.gizmoLocked !== false)

  state.globalScale = data.globalScale ?? null

  const totalModels = data.models.length
  for (let i = 0; i < totalModels; i++) {
    const entry = data.models[i]
    if (i > 0 && (totalModels <= 20 || i % 5 === 0)) {
      updateLoader(`Chargement du projet… (${i + 1}/${totalModels})`, (i / totalModels) * 100)
      await nextPaint()
    }
    let geometry
    let source
    if (entry.type === 'stl') {
      const buffer = base64ToArrayBuffer(entry.sourceBase64)
      geometry = loader.parse(buffer)
      if (state.globalScale !== null) {
        geometry.scale(state.globalScale, state.globalScale, state.globalScale)
      }
      source = { type: 'stl', buffer }
    } else if (entry.type === 'svg3d' && entry.svgText) {
      const parsed = parseSvgShapes(entry.svgText)
      const sizePercent = entry.svgSizePercent ?? 100
      geometry = buildExtrudedSvgGeometry(
        parsed.shapes, parsed.width, parsed.height,
        entry.svgTargetSize * sizePercent / 100, entry.svgThicknessRatio,
      )
      source = {
        type: 'svg3d',
        text: entry.svgText,
        targetSize: entry.svgTargetSize,
        thicknessRatio: entry.svgThicknessRatio,
        sizePercent,
      }
    } else {
      continue
    }

    const model = createBaseModel(entry.name, geometry, source, {
      id: entry.id, autoPlace: false, silent: true,
    })
    model.mesh.position.fromArray(entry.position)
    model.mesh.quaternion.fromArray(entry.quaternion)
    model.pivotLocal.fromArray(entry.pivotLocal || [0, 0, 0])
    model.material.color.set(entry.color || '#d9d9d9')
    model.material.roughness = entry.roughness ?? 0.35
    model.material.metalness = entry.metalness ?? 0.1
    model.mesh.visible = entry.visible !== false
    model.mesh.scale.setScalar(entry.scale || 1)
    model.paint = entry.paint || {}
    model.strokes = entry.strokes || []
    replayPiece(model)
    model.mesh.updateMatrixWorld(true)

    // Décalques associés
    for (const d of entry.decals || []) {
      const decalData = { svgText: d.svgText, ...(await getSvgTexture(d.svgText)) }
      applyDecal(model, d.faceIndex, decalData, d.size, d.thickness ?? state.decalRelief, d.color)
    }
  }

  updateLoader('Finalisation du projet…', 100)
  await nextPaint()

  if (data.sharedLogo) {
    state.sharedLogo = {
      ...data.sharedLogo,
      color: data.sharedLogo.color || '#202020',
      thickness: data.sharedLogo.thickness ?? 0.4,
      showPreview: data.sharedLogo.showPreview !== false,
    }
    // Précharge le cache de texture au cas où le même SVG serait utilisé en décalque
    try { await getSvgTexture(state.sharedLogo.svgText) } catch { /* aperçu vectoriel, texture facultative */ }
    syncSharedLogoUI()
    rebuildSharedLogo()
  }

  const byId = (id) => models.find((m) => m.id === id)
  state.faceA = data.faceA ? { model: byId(data.faceA.modelId), faceIndex: data.faceA.faceIndex } : null
  state.faceB = data.faceB ? { model: byId(data.faceB.modelId), faceIndex: data.faceB.faceIndex } : null
  if (state.faceA && !state.faceA.model) state.faceA = null
  if (state.faceB && !state.faceB.model) state.faceB = null

  if (data.magnetDefaults) state.magnetDefaults = { ...state.magnetDefaults, ...data.magnetDefaults }
  state.magnets = (Array.isArray(data.magnets) ? data.magnets : [])
    .filter((g) => g && byId(g.modelA) && byId(g.modelB) && Array.isArray(g.center) && Array.isArray(g.axis))
    .map((g) => ({ ...g }))
  state.selectedMagnetId = null
  syncMagnetUI()

  if (data.camera?.position && data.camera?.target) {
    camera.position.fromArray(data.camera.position)
    orbit.target.fromArray(data.camera.target)
    const dist = camera.position.distanceTo(orbit.target)
    camera.near = Math.max(0.1, dist / 1000)
    camera.far = dist * 20
    camera.updateProjectionMatrix()
    orbit.update()
  }

  state.selected = models[models.length - 1] || null
  attachGizmo()
  rebuildFaceMarkers()
  updateGlueUI()
  renderModelList()
  updateLightsForScene()
  updateGizmoFab()
  setStatus(`Projet chargé : ${models.length} modèle(s).`)
}

async function loadProjectFile(file) {
  await withLoader(`Ouverture du projet « ${file.name} »…`, async () => {
    try {
      const text = await file.text()
      await loadProjectData(JSON.parse(text))
    } catch (err) {
      console.error(err)
      setStatus(`Impossible d'ouvrir le projet : ${err.message}`)
    }
  })
}

el.projectLoadInput.addEventListener('change', (e) => {
  const file = e.target.files[0]
  if (file) loadProjectFile(file)
  el.projectLoadInput.value = ''
})

// ---------------------------------------------------------------------------
// Export du rendu client
// ---------------------------------------------------------------------------
el.btnRender.addEventListener('click', exportRender)

async function exportRender() {
  if (magnetPosePending()) return
  const width = el.viewport.clientWidth
  const height = el.viewport.clientHeight
  if (!width || !height) return

  const scale = Math.min(2, 3840 / Math.max(width, height))
  const outW = Math.round(width * scale)
  const outH = Math.round(height * scale)

  const helper = transform.getHelper()
  const wasGrid = grid.visible
  const wasHelper = helper.visible
  const wasMagnets = magnetGroup.visible
  const wasPreview = sharedLogoPreview ? sharedLogoPreview.visible : false
  const wasBadgeHidden = el.renderBadge.classList.contains('hidden')

  renderInProgress = true
  updateStlTransparency()
  grid.visible = false
  helper.visible = false
  markerGroup.visible = false
  magnetGroup.visible = false
  if (sharedLogoPreview) sharedLogoPreview.visible = false
  el.gizmoLockFab.classList.add('hidden')
  el.renderBadge.classList.remove('hidden')

  renderer.setPixelRatio(1)
  renderer.setSize(outW, outH, false)
  renderer.render(scene, camera)
  const dataUrl = renderer.domElement.toDataURL('image/png')

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(width, height)
  grid.visible = wasGrid
  helper.visible = wasHelper
  if (sharedLogoPreview) sharedLogoPreview.visible = wasPreview
  markerGroup.visible = true
  magnetGroup.visible = wasMagnets
  renderInProgress = false
  updateStlTransparency()
  if (wasBadgeHidden) el.renderBadge.classList.add('hidden')
  updateGizmoFab()

  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')
  const res = await downloadBlob(await (await fetch(dataUrl)).blob(), `simu-rendu-${stamp}.png`)
  if (!res?.canceled) setStatus(`Rendu PNG exporté (${outW} × ${outH} px) : ${res?.filePath || res?.name}.`)
  else setStatus('Export PNG annulé.')
}

// ---------------------------------------------------------------------------
// Vue 3D interactive pour le client
// ---------------------------------------------------------------------------
$('btn-export-viewer').addEventListener('click', async () => {
  if (magnetPosePending()) return
  await withLoader('Génération de la vue 3D client…', async () => {
    let objects = []
    try {
      objects = await collectExportObjects()
      if (!objects.length) {
        setStatus('Aucune pièce visible à exporter.')
        return
      }
      const visible = models.filter((m) => m.mesh.visible)
      const html = buildViewerHtml({
        parts: objects.map((o, i) => ({
          geometry: o.geometry,
          roughness: visible[i].material.roughness,
          metalness: visible[i].material.metalness,
        })),
        background: state.bgColor,
        showDims: Boolean(state.globalScale), // sans STL, pas de taille réelle
      })
      const blob = new Blob([html], { type: 'text/html' })
      const res = await downloadBlob(blob, `apercu-3d-${stampFile()}.html`)
      if (!res?.canceled) setStatus(`Vue 3D exportée (${(blob.size / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo) : ${res?.filePath || res?.name}.`)
      else setStatus('Export de la vue 3D annulé.')
    } catch (err) {
      console.error(err)
      setStatus(`Impossible d'exporter la vue 3D : ${err.message}`)
    } finally {
      objects.forEach((o) => o.geometry.dispose())
    }
  })
})

// ---------------------------------------------------------------------------
// Export 3D (STL / 3MF) avec les logos incorporés dans la géométrie
// ---------------------------------------------------------------------------
function stampFile() {
  return new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')
}

function cleanFileName(name) {
  return name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '_') || 'piece'
}

async function collectExportObjects() {
  const unit = state.globalScale ? 1 / state.globalScale : 1
  const used = new Map()
  const objects = []
  for (const m of models.filter((x) => x.mesh.visible)) {
    let name = cleanFileName(m.name)
    const n = (used.get(name) || 0) + 1
    used.set(name, n)
    if (n > 1) name = `${name}_${n}`
    let geometry = worldGeometryOf(m.mesh)
    if (unit !== 1) geometry.scale(unit, unit, unit)
    const related = state.magnets.filter((g) => g.modelA === m.id || g.modelB === m.id)
    if (related.length) {
      try {
        geometry = await applyMagnetCuts(geometry, m, related, unit)
      } catch (err) {
        geometry.dispose()
        objects.forEach((o) => o.geometry.dispose())
        throw err
      }
    }
    objects.push({ name, geometry, color: '#' + m.material.color.getHexString() })
  }
  return objects
}

function mergePositionGeometries(geometries) {
  const total = geometries.reduce((s, g) => s + g.attributes.position.count, 0)
  const arr = new Float32Array(total * 3)
  let offset = 0
  for (const g of geometries) {
    const a = g.attributes.position.array
    arr.set(a, offset)
    offset += a.length
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3))
  return geometry
}

function magnetPosePending() {
  if (state.pickMode === 'magnetReview') {
    setStatus('Validez ou annulez l’aimant en cours avant d’exporter.')
    return true
  }
  return false
}

async function export3mf() {
  if (magnetPosePending()) return
  await withLoader('Génération du fichier 3MF…', async () => {
    let objects = []
    try {
      objects = await collectExportObjects()
      if (!objects.length) {
        setStatus('Aucune pièce visible à exporter.')
        return
      }
      const blob = build3mf(objects)
      const res = await downloadBlob(blob, `simu-rendu-${stampFile()}.3mf`)
      if (!res?.canceled) setStatus(`3MF exporté (${objects.length} pièce(s), ${state.magnets.length} aimant(s) découpé(s)) : ${res?.filePath || res?.name}.`)
      else setStatus('Export 3MF annulé.')
    } catch (err) {
      console.error(err)
      setStatus(`Impossible d'exporter le 3MF : ${err.message}`)
    } finally {
      objects.forEach((o) => o.geometry.dispose())
    }
  })
}

async function exportStl() {
  if (magnetPosePending()) return
  await withLoader('Génération du fichier STL…', async () => {
    let objects = []
    try {
      objects = await collectExportObjects()
      if (!objects.length) {
        setStatus('Aucune pièce visible à exporter.')
        return
      }
      const merged = mergePositionGeometries(objects.map((o) => o.geometry))
      const blob = buildBinaryStl([merged], 'Simu Rendu')
      merged.dispose()
      const res = await downloadBlob(blob, `simu-rendu-${stampFile()}.stl`)
      if (!res?.canceled) setStatus(`STL fusionné exporté (${objects.length} pièce(s), ${state.magnets.length} aimant(s) découpé(s)) : ${res?.filePath || res?.name}.`)
      else setStatus('Export STL annulé.')
    } catch (err) {
      console.error(err)
      setStatus(`Impossible d'exporter le STL : ${err.message}`)
    } finally {
      objects.forEach((o) => o.geometry.dispose())
    }
  })
}

async function exportStlZip() {
  if (magnetPosePending()) return
  await withLoader('Génération de l’archive STL…', async () => {
    let objects = []
    try {
      objects = await collectExportObjects()
      if (!objects.length) {
        setStatus('Aucune pièce visible à exporter.')
        return
      }
      const entries = objects.map((o) => ({
        name: `${o.name}.stl`,
        blob: buildBinaryStl([o.geometry], o.name),
      }))
      objects.forEach((o) => o.geometry.dispose())
      objects = []
      const blob = await buildStlZip(entries)
      const res = await downloadBlob(blob, `simu-rendu-${stampFile()}-stl.zip`)
      if (!res?.canceled) setStatus(`Archive STL exportée (${entries.length} fichier(s), ${state.magnets.length} aimant(s) découpé(s)) : ${res?.filePath || res?.name}.`)
      else setStatus('Export de l’archive STL annulé.')
    } catch (err) {
      console.error(err)
      setStatus(`Impossible d'exporter les STL : ${err.message}`)
    } finally {
      objects.forEach((o) => o.geometry.dispose())
    }
  })
}

el.btnExport3mf.addEventListener('click', export3mf)
el.btnExportStl.addEventListener('click', exportStl)
el.btnExportStlZip.addEventListener('click', exportStlZip)

// ---------------------------------------------------------------------------
// Raccourcis clavier & redimensionnement
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 's') {
    e.preventDefault()
    saveProject()
    return
  }
  if (e.target.matches('input, textarea, select')) return
  const k = e.key.toLowerCase()
  if (k === 'g') setTransformMode('translate')
  else if (k === 'r') setTransformMode('rotate')
  else if (k === 'l') setGizmoLocked(!state.gizmoLocked)
  else if (k === 'f') fitView()
  else if (k === 'escape') setPickMode(null)
  else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected()
})

new ResizeObserver(() => {
  const w = el.viewport.clientWidth
  const h = el.viewport.clientHeight
  if (!w || !h) return
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(w, h)
  updateGizmoFab()
}).observe(el.viewport)

// ---------------------------------------------------------------------------
// Rotation numérique (degrés) du modèle sélectionné
// ---------------------------------------------------------------------------
const rotInputs = [$('rot-x'), $('rot-y'), $('rot-z')]

const quatFromDegrees = (deg) => new THREE.Quaternion().setFromEuler(
  new THREE.Euler(...deg.map((d) => THREE.MathUtils.degToRad(d)), 'XYZ'),
)

function syncRotationInputs() {
  const m = state.selected
  $('rotation-fields').classList.toggle('hidden', !m)
  if (!m) return
  // Les angles saisis sont gardés tant que le modèle n'a pas été tourné autrement
  if (!m.shownQuat || m.shownQuat.angleTo(m.mesh.quaternion) > 1e-4) {
    const e = new THREE.Euler().setFromQuaternion(m.mesh.quaternion, 'XYZ')
    m.rotationDeg = [e.x, e.y, e.z].map((r) => Math.round(THREE.MathUtils.radToDeg(r) * 10) / 10 || 0)
    m.shownQuat = m.mesh.quaternion.clone()
  }
  rotInputs.forEach((input, i) => {
    if (document.activeElement !== input) input.value = m.rotationDeg[i]
  })
}

rotInputs.forEach((input, i) => {
  input.addEventListener('change', () => {
    const m = state.selected
    const value = input.valueAsNumber
    if (!m || !Number.isFinite(value)) return
    syncRotationInputs()
    const deg = [...m.rotationDeg]
    deg[i] = value
    m.mesh.updateMatrixWorld(true)
    const center = m.mesh.localToWorld(m.pivotLocal.clone())
    const next = quatFromDegrees(deg)
    const delta = next.clone().multiply(m.mesh.quaternion.clone().invert())
    m.mesh.position.sub(center).applyQuaternion(delta).add(center)
    m.mesh.quaternion.copy(next)
    m.mesh.updateMatrixWorld(true)
    m.rotationDeg = deg
    m.shownQuat = next.clone()
    syncPivotFromModel()
    updateFaceMarkers()
    updateLightsForScene()
    scheduleSharedLogoRebuild()
  })
})

// Cube de navigation : vise la pièce sélectionnée, sinon toutes les pièces visibles
const updateViewCube = createViewCube({
  container: $('viewport-wrap'),
  camera,
  orbit,
  getBox: () => {
    const box = new THREE.Box3()
    const selected = state.selected?.mesh.visible ? [state.selected] : models.filter((m) => m.mesh.visible)
    for (const m of selected) box.expandByObject(m.mesh)
    return box
  },
})

// ---------------------------------------------------------------------------
// Dimensions en millimètres (hors tout, proportions conservées)
// ---------------------------------------------------------------------------
const sizeInputs = [$('size-x'), $('size-y'), $('size-z')]
let sizeCache = { key: '', mm: [0, 0, 0] }

function dimensionsMm(model) {
  const { mesh } = model
  const geometry = model.baseGeometry || mesh.geometry
  const unit = state.globalScale || 1
  const key = [geometry.uuid, unit, ...mesh.quaternion.toArray(), mesh.scale.x].join()
  if (key !== sizeCache.key) {
    mesh.updateMatrixWorld(true)
    const pos = geometry.attributes.position
    const box = new THREE.Box3()
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld))
    sizeCache = { key, mm: box.getSize(v).divideScalar(unit).toArray() }
  }
  return sizeCache.mm
}

function syncSizeInputs() {
  const m = state.selected
  $('size-fields').classList.toggle('hidden', !m)
  if (!m) return
  const mm = dimensionsMm(m)
  sizeInputs.forEach((input, i) => {
    if (document.activeElement !== input) input.value = Math.round(mm[i] * 10) / 10
  })
}

sizeInputs.forEach((input, i) => {
  input.addEventListener('change', () => {
    const m = state.selected
    const value = input.valueAsNumber
    if (!m || !(value > 0)) return
    const factor = value / dimensionsMm(m)[i]
    if (!Number.isFinite(factor) || factor <= 0) return
    m.mesh.updateMatrixWorld(true)
    const center = m.mesh.localToWorld(m.pivotLocal.clone())
    m.mesh.position.sub(center).multiplyScalar(factor).add(center)
    m.mesh.scale.multiplyScalar(factor)
    m.mesh.updateMatrixWorld(true)
    syncPivotFromModel()
    updateFaceMarkers()
    updateLightsForScene()
    scheduleSharedLogoRebuild()
  })
})

// ---------------------------------------------------------------------------
// Annuler / rétablir : on photographie le projet après chaque changement
// ---------------------------------------------------------------------------
const registry = new Map() // modèles connus, y compris supprimés
const undoHistory = { past: [], future: [], current: null, busy: false }
let pointerIsDown = false

function takeSnapshot() {
  for (const m of models) registry.set(m.id, m)
  return JSON.stringify({
    globalScale: state.globalScale,
    sharedLogo: state.sharedLogo,
    magnets: state.magnets.map((g) => ({ ...g })),
    magnetDefaults: { ...state.magnetDefaults },
    models: models.map((m) => ({
      id: m.id,
      position: m.mesh.position.toArray(),
      quaternion: m.mesh.quaternion.toArray(),
      scale: m.mesh.scale.x,
      visible: m.mesh.visible,
      pivot: m.pivotLocal.toArray(),
      color: '#' + m.material.color.getHexString(),
      roughness: m.material.roughness,
      metalness: m.material.metalness,
      paint: m.paint,
      strokes: m.strokes,
      size: m.source.sizePercent,
      thickness: m.source.thicknessRatio,
      decals: m.decals.map(({ svgText, faceIndex, size, thickness, color }) => (
        { svgText, faceIndex, size, thickness, color })),
    })),
  })
}

function resetHistory() {
  registry.clear()
  undoHistory.past = []
  undoHistory.future = []
  undoHistory.current = takeSnapshot()
}

function recordHistory() {
  if (undoHistory.busy || pointerIsDown || brushing) return
  const snapshot = takeSnapshot()
  if (snapshot === undoHistory.current) return
  undoHistory.past.push(undoHistory.current)
  if (undoHistory.past.length > 60) undoHistory.past.shift()
  undoHistory.current = snapshot
  undoHistory.future = []
}

async function restoreSnapshot(snapshot) {
  const data = JSON.parse(snapshot)
  setPickMode(null)
  transform.detach()
  clearSharedLogoMeshes()
  for (const m of models) scene.remove(m.mesh)
  models.length = 0
  state.globalScale = data.globalScale
  state.sharedLogo = null
  state.magnets = (data.magnets || []).map((g) => ({ ...g }))
  state.magnetDefaults = data.magnetDefaults || state.magnetDefaults
  state.selectedMagnetId = null

  for (const entry of data.models) {
    const m = registry.get(entry.id)
    models.push(m)
    scene.add(m.mesh)
    if (m.source.type === 'svg3d' &&
        (m.source.sizePercent !== entry.size || m.source.thicknessRatio !== entry.thickness)) {
      rebuildSvg3dGeometry(m, entry.thickness, entry.size)
    }
    m.mesh.position.fromArray(entry.position)
    m.mesh.quaternion.fromArray(entry.quaternion)
    m.mesh.scale.setScalar(entry.scale)
    m.mesh.visible = entry.visible
    m.pivotLocal.fromArray(entry.pivot)
    m.material.color.set(entry.color)
    m.material.roughness = entry.roughness
    m.material.metalness = entry.metalness
    m.paint = entry.paint
    m.strokes = entry.strokes
    replayPiece(m)
    m.mesh.updateMatrixWorld(true)
    for (const d of m.decals) {
      m.mesh.remove(d.mesh)
      disposeDecalEntry(d)
    }
    m.decals.length = 0
    for (const d of entry.decals) {
      const decalData = { svgText: d.svgText, ...(await getSvgTexture(d.svgText)) }
      applyDecal(m, d.faceIndex, decalData, d.size, d.thickness, d.color)
    }
  }

  state.sharedLogo = data.sharedLogo
  state.faceA = null
  state.faceB = null
  state.lastDecalModel = null
  state.logoActive = false
  if (!models.includes(state.selected)) state.selected = models[models.length - 1] || null
  syncSharedLogoUI()
  rebuildSharedLogo()
  attachGizmo()
  rebuildFaceMarkers()
  updateGlueUI()
  syncMagnetUI()
  renderModelList()
  syncSvgControls()
  updateLightsForScene()
}

async function stepHistory(from, to, label) {
  if (undoHistory.busy) return
  recordHistory()
  if (!from().length) {
    setStatus(`Rien à ${label}.`)
    return
  }
  undoHistory.busy = true
  try {
    to().push(undoHistory.current)
    undoHistory.current = from().pop()
    await restoreSnapshot(undoHistory.current)
  } finally {
    undoHistory.busy = false
  }
}

const undo = () => stepHistory(() => undoHistory.past, () => undoHistory.future, 'annuler')
const redo = () => stepHistory(() => undoHistory.future, () => undoHistory.past, 'rétablir')

$('btn-undo').addEventListener('click', undo)
$('btn-redo').addEventListener('click', redo)
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return
  if (e.target.matches?.('input[type="text"], input[type="number"], textarea')) return
  const key = e.key.toLowerCase()
  if (key !== 'z' && key !== 'y') return
  e.preventDefault()
  if (key === 'y' || e.shiftKey) redo()
  else undo()
})
window.addEventListener('pointerdown', () => { pointerIsDown = true }, true)
for (const type of ['pointerup', 'pointercancel', 'blur']) {
  window.addEventListener(type, () => { pointerIsDown = false }, true)
}
resetHistory()
setInterval(recordHistory, 400)

createPalette({
  list: $('filament-list'),
  addButton: $('btn-filament-add'),
  getColor: () => el.colorPicker.value,
  onPick: (color) => {
    if (state.pickMode === 'paint' || state.pickMode === 'brush') {
      $('paint-color').value = color
      return
    }
    const input = state.logoActive ? el.logoColor : el.colorPicker
    input.value = color
    input.dispatchEvent(new Event('input'))
  },
})

function animate() {
  requestAnimationFrame(animate)
  orbit.update()
  updateViewCube()
  updateFaceMarkers()
  updateGizmoFab()
  syncRotationInputs()
  syncSizeInputs()
  const below = camera.position.y < 0
  ground.visible = !below
  grid.visible = el.showGrid.checked && !below
  renderer.render(scene, camera)
}
animate()

renderModelList()
updateGlueUI()
setGizmoLocked(true, true)

// ---------------------------------------------------------------------------
// Préférences d'interface (conservées dans le navigateur)
// ---------------------------------------------------------------------------
const PREFS_KEY = 'simu-rendu-prefs'

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      bgColor: state.bgColor,
      showGrid: el.showGrid.checked,
      showShadows: el.showShadows.checked,
      glueFlip: el.glueFlip.checked,
      transformMode: state.transformMode,
      gizmoLocked: state.gizmoLocked,
      decalSize: state.decalSize,
      decalRelief: state.decalRelief,
      magnetTransparent: el.magnetTransparent.checked,
      logoColor: el.logoColor.value,
    }))
  } catch { /* stockage indisponible */ }
}

function loadPrefs() {
  let p
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY)) } catch { return }
  if (!p) return
  const apply = (input, value, type, prop = 'value') => {
    if (value === undefined) return
    input[prop] = value
    input.dispatchEvent(new Event(type))
  }
  apply(el.bgColor, p.bgColor, 'input')
  apply(el.showGrid, p.showGrid, 'change', 'checked')
  apply(el.showShadows, p.showShadows, 'change', 'checked')
  if (p.glueFlip !== undefined) el.glueFlip.checked = p.glueFlip
  if (p.decalSize) el.decalSize.value = String(state.decalSize = p.decalSize)
  if (p.decalRelief) el.decalRelief.value = String(state.decalRelief = p.decalRelief)
  if (p.magnetTransparent !== undefined) el.magnetTransparent.checked = p.magnetTransparent
  if (p.logoColor) el.logoColor.value = p.logoColor
  if (p.transformMode) setTransformMode(p.transformMode)
  if (p.gizmoLocked !== undefined) setGizmoLocked(p.gizmoLocked, true)
}

loadPrefs()
for (const type of ['change', 'click', 'keyup']) {
  document.addEventListener(type, () => setTimeout(savePrefs, 0))
}
window.addEventListener('beforeunload', savePrefs)

// Aide au débogage en développement uniquement (retirée du build de production)
if (import.meta.env.DEV) {
  window.__simuDebug = {
    getState: () => ({
      models: models.map((m) => ({
        id: m.id,
        name: m.name,
        type: m.source.type,
        pos: m.mesh.position.toArray(),
        quat: m.mesh.quaternion.toArray(),
        pivotLocal: m.pivotLocal.toArray(),
        visible: m.mesh.visible,
        decals: m.decals.map((d) => ({
          faceIndex: d.faceIndex, size: d.size,
          thickness: d.thickness, hasRelief: Boolean(d.reliefMesh),
        })),
        sharedLogoTriangles: m.sharedLogoMesh
          ? m.sharedLogoMesh.geometry.attributes.position.count / 3 : 0,
      })),
      sharedLogo: state.sharedLogo,
      gizmoLocked: state.gizmoLocked,
      pivotWorld: pivot.position.toArray(),
      faceA: state.faceA && { model: state.faceA.model.name, faceIndex: state.faceA.faceIndex },
      faceB: state.faceB && { model: state.faceB.model.name, faceIndex: state.faceB.faceIndex },
      magnets: state.magnets.map((g) => ({ ...g })),
      pickMode: state.pickMode,
      pendingMagnetA: Boolean(state.pendingMagnetA),
      pendingMagnetB: Boolean(state.pendingMagnetB),
      gizmoAttached: Boolean(transform.object),
      gizmoMode: transform.mode,
      gizmoShow: [transform.showX, transform.showY, transform.showZ],
      gizmoOnMagnet: transform.object === magnetPivot,
      magnetGizmoActive: isMagnetGizmoActive(),
      magnetGizmoPos: magnetPivot.position.toArray(),
      magnetGizmoScreen: (() => {
        const rect = renderer.domElement.getBoundingClientRect()
        const p = magnetPivot.position.clone().project(camera)
        return {
          x: rect.left + ((p.x + 1) / 2) * rect.width,
          y: rect.top + ((-p.y + 1) / 2) * rect.height,
        }
      })(),
      gizmoScreen: (() => {
        const rect = renderer.domElement.getBoundingClientRect()
        const p = pivot.position.clone().project(camera)
        return {
          x: rect.left + ((p.x + 1) / 2) * rect.width,
          y: rect.top + ((-p.y + 1) / 2) * rect.height,
        }
      })(),
      magnetPreviews: magnetGroup.children.length,
      transparency: models.filter((m) => m.source.type === 'stl')
        .map((m) => ({ transparent: m.material.transparent, opacity: m.material.opacity })),
    }),
    getGizmoHandles: () => {
      const rect = renderer.domElement.getBoundingClientRect()
      const picker = transform._gizmo.picker[transform.mode]
      picker.updateMatrixWorld(true)
      const out = []
      picker.traverse((o) => {
        if (!o.isMesh || !o.name) return
        o.geometry.computeBoundingBox()
        const p = o.geometry.boundingBox.getCenter(new THREE.Vector3())
          .applyMatrix4(o.matrixWorld).project(camera)
        out.push({
          name: o.name,
          x: rect.left + ((p.x + 1) / 2) * rect.width,
          y: rect.top + ((-p.y + 1) / 2) * rect.height,
        })
      })
      return out
    },
    getGizmoRingPoints: () => {
      const rect = renderer.domElement.getBoundingClientRect()
      const picker = transform._gizmo.picker[transform.mode]
      picker.updateMatrixWorld(true)
      const out = []
      picker.traverse((o) => {
        if (!o.isMesh || !o.name) return
        const radius = o.geometry.parameters?.radius || 0.5
        for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const p = o.localToWorld(new THREE.Vector3(
            Math.cos(angle) * radius, Math.sin(angle) * radius, 0,
          )).project(camera)
          out.push({
            name: o.name,
            x: rect.left + ((p.x + 1) / 2) * rect.width,
            y: rect.top + ((-p.y + 1) / 2) * rect.height,
          })
        }
      })
      return out
    },
    getProjectData: () => buildProjectData(),
    loadProjectData,
    getExportObjects: () => collectExportObjects(),
    getExportStlBlob: async () => {
      const objects = await collectExportObjects()
      const merged = mergePositionGeometries(objects.map((o) => o.geometry))
      const blob = buildBinaryStl([merged], 'Simu Rendu')
      merged.dispose()
      objects.forEach((o) => o.geometry.dispose())
      return blob
    },
    getExport3mfBlob: async () => {
      const objects = await collectExportObjects()
      const blob = build3mf(objects)
      objects.forEach((o) => o.geometry.dispose())
      return blob
    },
    importSvgText: (name, text, sizePercent = 100) => {
      const parsed = parseSvgShapes(text)
      const geometry = buildExtrudedSvgGeometry(
        parsed.shapes, parsed.width, parsed.height, svgTargetSize() * sizePercent / 100, 0.08,
      )
      return createBaseModel(name, geometry, {
        type: 'svg3d', text, targetSize: svgTargetSize(), thicknessRatio: 0.08, sizePercent,
      })?.name
    },
    faceScreenPos: (modelIndex, faceIndex) => {
      const face = getFaceWorld(models[modelIndex], faceIndex)
      const rect = renderer.domElement.getBoundingClientRect()
      const p = face.center.clone().project(camera)
      return {
        x: rect.left + ((p.x + 1) / 2) * rect.width,
        y: rect.top + ((-p.y + 1) / 2) * rect.height,
        normal: face.normal.toArray(),
        center: face.center.toArray(),
      }
    },
  }
}
