export function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export function base64ToArrayBuffer(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export async function downloadBlob(blob, filename) {
  // Dans l'application de bureau : boîte de dialogue « Enregistrer sous »
  if (window.simuDesktop?.saveBlob) {
    const buffer = await blob.arrayBuffer()
    const result = await window.simuDesktop.saveBlob({
      name: filename,
      base64: arrayBufferToBase64(buffer),
    })
    if (result?.error) throw new Error(result.error)
    return result || { canceled: true }
  }
  // Repli dans le navigateur (mode développement web)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = filename
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { canceled: false, name: filename }
}

export function downloadJson(data, filename) {
  return downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), filename)
}
