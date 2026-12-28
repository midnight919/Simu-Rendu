// Palette des filaments en stock, conservée dans le navigateur.
const KEY = 'simu-rendu-filaments'
const DEFAULTS = [
  { name: 'Blanc', color: '#f2f2f2' },
  { name: 'Noir', color: '#1a1a1a' },
  { name: 'Gris', color: '#8a8d91' },
]

// Fenêtre de saisie d'un filament (création ou modification)
function createDialog() {
  const dialog = document.createElement('dialog')
  dialog.innerHTML = `
    <form method="dialog" style="display:flex;flex-direction:column;gap:10px;min-width:260px">
      <strong></strong>
      <label>Nom<input name="label" type="text" placeholder="PLA rouge" style="width:100%"></label>
      <label>Fabricant<input name="maker" type="text" style="width:100%"></label>
      <label>Référence<input name="reference" type="text" style="width:100%"></label>
      <label>Couleur <input name="color" type="color">
        <input name="hex" type="text" maxlength="7" pattern="#?[0-9a-fA-F]{6}" required
          title="6 caractères, ex. #E53935" style="width:7em;font-family:monospace"></label>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn" value="cancel" formnovalidate>Annuler</button>
        <button class="btn primary" value="save">Enregistrer</button>
      </div>
    </form>`
  // mêmes couleurs que le panneau latéral
  const sidebar = getComputedStyle(document.getElementById('sidebar'))
  dialog.style.cssText = `border:1px solid #8886;border-radius:12px;padding:18px;color:${sidebar.color};background:${sidebar.backgroundColor}`
  // les raccourcis du logiciel (Suppr, G, R…) ne doivent pas agir derrière la fenêtre
  dialog.addEventListener('keydown', (e) => e.stopPropagation())
  // Entrée dans un champ enregistre (sinon le premier bouton, Annuler, serait activé)
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault()
      dialog.querySelector('[value="save"]').click()
    }
  })
  // le code hex et le sélecteur de couleur restent identiques
  const form = dialog.querySelector('form')
  const picker = form.elements.namedItem('color')
  const hex = form.elements.namedItem('hex')
  picker.addEventListener('input', () => { hex.value = picker.value.toUpperCase() })
  hex.addEventListener('input', () => {
    const match = hex.value.trim().match(/^#?([0-9a-f]{6})$/i)
    if (match) picker.value = '#' + match[1].toLowerCase()
  })
  document.body.appendChild(dialog)

  return function open(title, filament, onSave) {
    const field = (name) => form.elements.namedItem(name)
    dialog.querySelector('strong').textContent = title
    field('label').value = filament.name || ''
    field('maker').value = filament.maker || ''
    field('reference').value = filament.reference || ''
    field('color').value = filament.color
    field('hex').value = filament.color.toUpperCase()
    dialog.returnValue = ''
    dialog.onclose = () => {
      if (dialog.returnValue !== 'save') return
      const color = field('color').value
      onSave({
        name: field('label').value.trim() || color,
        maker: field('maker').value.trim(),
        reference: field('reference').value.trim(),
        color,
      })
    }
    dialog.showModal()
  }
}

export function createPalette({ list, addButton, getColor, onPick }) {
  let filaments = DEFAULTS
  try { filaments = JSON.parse(localStorage.getItem(KEY)) || DEFAULTS } catch { /* stockage indisponible */ }
  const openDialog = createDialog()

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(filaments)) } catch { /* idem */ }
  }

  const iconButton = (text, title, action) => {
    const button = document.createElement('button')
    button.className = 'icon-btn'
    button.title = title
    button.textContent = text
    button.addEventListener('click', action)
    return button
  }

  const render = () => {
    list.replaceChildren(...filaments.map((f, i) => {
      const row = document.createElement('div')
      row.style.cssText = 'display:flex;gap:6px;align-items:center;margin-bottom:4px'
      const pick = document.createElement('button')
      pick.className = 'btn ghost'
      pick.style.cssText = 'flex:1;min-width:0;display:flex;gap:8px;align-items:center;text-align:left'
      const dot = document.createElement('span')
      dot.style.cssText = `flex:none;width:14px;height:14px;border-radius:50%;border:1px solid #888;background:${f.color}`
      const text = document.createElement('span')
      text.textContent = f.name
      const details = [f.color.toUpperCase(), f.maker, f.reference && `réf. ${f.reference}`].filter(Boolean).join(' · ')
      if (details) {
        const small = document.createElement('small')
        small.style.cssText = 'display:block;opacity:0.65'
        small.textContent = details
        text.appendChild(small)
      }
      pick.append(dot, text)
      pick.addEventListener('click', () => onPick(f.color))
      row.append(
        pick,
        iconButton('✎', 'Modifier', () => openDialog('Modifier le filament', f, (next) => {
          filaments = filaments.map((old, k) => (k === i ? next : old))
          save()
          render()
        })),
        iconButton('✕', 'Retirer de la palette', () => {
          filaments = filaments.filter((_, k) => k !== i)
          save()
          render()
        }),
      )
      return row
    }))
  }

  addButton.addEventListener('click', () => {
    openDialog('Nouveau filament', { color: getColor() }, (filament) => {
      filaments = [...filaments, filament]
      save()
      render()
    })
  })
  render()
}
