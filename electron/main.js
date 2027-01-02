import { app, BrowserWindow, Menu, dialog, shell, session, ipcMain } from 'electron'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.join(__dirname, '..')
const iconPath = path.join(rootDir, 'build', 'icon.png')
const devUrl = process.env.VITE_DEV_SERVER_URL

// Une seule instance : un second lancement ramène la fenêtre existante au premier plan
if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

let mainWindow = null
let splashWindow = null

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 380,
    height: 280,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    center: true,
    show: false,
    icon: iconPath,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  splashWindow.loadFile(path.join(__dirname, 'splash.html'), {
    query: { version: app.getVersion() },
  })
  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.show()
  })
  splashWindow.on('closed', () => { splashWindow = null })
}

function closeSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close()
  splashWindow = null
}

function createWindow() {
  createSplash()
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'Simu Rendu',
    icon: iconPath,
    show: false,
    backgroundColor: '#12141a',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    // Laisse la fenêtre principale se peindre avant de retirer le splash
    setTimeout(closeSplash, 250)
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('did-fail-load', () => closeSplash())

  if (devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(path.join(rootDir, 'dist', 'index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
    closeSplash()
  })
}

function buildMenu() {
  const template = [
    {
      label: 'Fichier',
      submenu: [
        { role: 'reload', label: 'Recharger' },
        { type: 'separator' },
        { role: 'quit', label: 'Quitter' },
      ],
    },
    {
      label: 'Édition',
      submenu: [
        { role: 'undo', label: 'Annuler' },
        { role: 'redo', label: 'Rétablir' },
        { type: 'separator' },
        { role: 'cut', label: 'Couper' },
        { role: 'copy', label: 'Copier' },
        { role: 'paste', label: 'Coller' },
        { role: 'selectAll', label: 'Tout sélectionner' },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { role: 'resetZoom', label: 'Taille normale' },
        { role: 'zoomIn', label: 'Agrandir' },
        { role: 'zoomOut', label: 'Réduire' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Plein écran' },
        { role: 'toggleDevTools', label: 'Outils de développement' },
      ],
    },
    {
      label: 'Aide',
      submenu: [
        {
          label: 'Dossier des exports',
          click: () => shell.openPath(app.getPath('downloads')),
        },
        {
          label: 'À propos de Simu Rendu',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Simu Rendu',
              message: 'Simu Rendu',
              detail: `Version ${app.getVersion()}\nAssemblage STL, logos 3D et rendu client — 100 % local.`,
              icon: iconPath,
            })
          },
        },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// Boîte de dialogue « Enregistrer sous » pour tous les exports
const exportFilters = [
  { name: 'STL', extensions: ['stl'] },
  { name: '3MF', extensions: ['3mf'] },
  { name: 'Archive STL', extensions: ['zip'] },
  { name: 'Projet Simu Rendu', extensions: ['json'] },
  { name: 'Image PNG', extensions: ['png'] },
  { name: 'Vue 3D HTML', extensions: ['html'] },
  { name: 'Tous les fichiers', extensions: ['*'] },
]

ipcMain.handle('save-file', async (event, { name, base64 }) => {
  const clean = String(name || 'export').replace(/[<>:"|?*\x00-\x1f]/g, '_')
  const ext = path.extname(clean).toLowerCase().slice(1)
  const filters = exportFilters.filter((f) => f.extensions.includes(ext))
  // Mode automatique (tests uniquement) : dépôt direct dans un dossier fourni par l'environnement
  const autoDir = process.env.SIMU_EXPORT_DIR
  let target
  if (autoDir) {
    fs.mkdirSync(autoDir, { recursive: true })
    target = path.join(autoDir, clean)
  } else {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Enregistrer le fichier',
      defaultPath: path.join(app.getPath('downloads'), clean),
      filters: filters.length ? filters : exportFilters,
    })
    if (result.canceled || !result.filePath) return { canceled: true }
    target = result.filePath
  }
  try {
    await fs.promises.writeFile(target, Buffer.from(base64 || '', 'base64'))
    return { canceled: false, filePath: target, name: path.basename(target) }
  } catch (err) {
    return { error: err.message }
  }
})

app.whenReady().then(() => {
  // Sécurité : interdire la navigation vers des sites externes depuis l'application
  session.defaultSession.on('will-navigate', (event, url) => {
    const allowed = devUrl
      ? url.startsWith(devUrl)
      : url.startsWith('file://')
    if (!allowed) event.preventDefault()
  })

  // Les exports (STL, 3MF, PNG, ZIP, .simu.json, HTML) sont enregistrés dans le
  // dossier Téléchargements avec leur vrai nom, sans fichier .tmp résiduel.
  session.defaultSession.on('will-download', (event, item) => {
    const dir = app.getPath('downloads')
    const raw = item.getFilename() || ''
    const ext = /^[0-9a-f-]{36}\.tmp$/i.test(raw) ? '.bin' : (path.extname(raw) || '.bin')
    let name = path.basename(raw)
    if (!name || /^[0-9a-f-]{36}\.tmp$/i.test(name)) {
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      name = `simu-rendu-${stamp}${ext}`
    }
    name = name.replace(/[<>:"|?*\x00-\x1f]/g, '_')
    let target = path.join(dir, name)
    let i = 1
    while (fs.existsSync(target)) {
      const base = path.basename(name, path.extname(name))
      target = path.join(dir, `${base} (${i++})${path.extname(name)}`)
    }
    item.setSavePath(target)
  })

  buildMenu()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.on('window-all-closed', () => app.quit())
