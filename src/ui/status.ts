// The loading line in the middle of the screen, and the error screen with a retry button when a load fails.
export function showStatus(text: string) {
  let el = document.querySelector<HTMLElement>('#status')
  if (!el) {
    el = document.createElement('p')
    el.id = 'status'
    document.body.append(el)
  }
  el.classList.remove('error')
  el.innerHTML = text
  return el
}

export function hideStatus() {
  document.querySelector('#status')?.remove()
}

export function loadFailed(err: unknown) {
  console.error('Load failed', err)
  const el = showStatus('Saddar load nahi hua. <small>(Saddar failed to load.)</small><button type="button">Dobara try karein <small>(Try again)</small></button>')
  el.classList.add('error')
  el.querySelector('button')!.addEventListener('click', () => location.reload())
}
