import { app, BrowserWindow, Menu, dialog, shell, session } from 'electron'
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

function createWindow() {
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
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(path.join(rootDir, 'dist', 'index.html'))
  }

  mainWindow.on('closed', () => { mainWindow = null })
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
