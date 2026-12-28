import { useState, useEffect } from 'react'
import { Download } from 'lucide-react'
import { Dialog, useTracker } from './ui'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// The browser can offer installation before IndexedDB has finished loading the journal.
let pending: InstallPrompt | undefined
const standalone = window.matchMedia('(display-mode: standalone)')
let installed = standalone.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  pending = event as InstallPrompt
  installed = false
})
window.addEventListener('appinstalled', () => {
  installed = true
  pending = undefined
})

export function InstallButton({ closeMenu }: { closeMenu: () => void }) {
  const { open } = useTracker()
  const [hidden, setHidden] = useState(installed)
  const [prompting, setPrompting] = useState(false)
  useEffect(() => {
    const refresh = () => setHidden(installed || standalone.matches)
    window.addEventListener('appinstalled', refresh)
    window.addEventListener('beforeinstallprompt', refresh)
    standalone.addEventListener('change', refresh)
    return () => {
      window.removeEventListener('appinstalled', refresh)
      window.removeEventListener('beforeinstallprompt', refresh)
      standalone.removeEventListener('change', refresh)
    }
  }, [])

  async function install() {
    closeMenu()
    const invitation = pending
    if (!invitation) return open({ type: 'install' })
    pending = undefined
    setPrompting(true)
    try {
      await invitation.prompt()
      const choice = await invitation.userChoice
      if (choice.outcome === 'accepted') setHidden(true)
    } catch {
      open({ type: 'install' })
    } finally {
      setPrompting(false)
    }
  }
  if (hidden) return null
  return (
    <button className="installApp" disabled={prompting} onClick={install}>
      <Download /> Installer l’application
    </button>
  )
}

export function InstallGuide() {
  const appleMobile =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const android = navigator.userAgent.includes('Android')
  return (
    <Dialog title="Installer Minary Tracker">
      <div className="stack">
        {appleMobile ? (
          <p>
            Dans Safari, ouvre <b>Partager</b>, puis <b>Sur l’écran d’accueil</b>. Active{' '}
            <b>Ouvrir comme app web</b> si cette option est proposée, puis touche <b>Ajouter</b>.
          </p>
        ) : android ? (
          <p>
            Dans Chrome ou Edge, ouvre le menu du navigateur, puis choisis{' '}
            <b>Ajouter à l’écran d’accueil</b> ou <b>Installer l’application</b>. Confirme avec{' '}
            <b>Installer</b>.
          </p>
        ) : (
          <>
            <p>
              Dans <b>Edge</b>, ouvre le menu <b>…</b>, puis{' '}
              <b>Applications → Installer ce site en tant qu’application</b>. Selon ta version,
              Applications se trouve dans <b>Autres outils</b>.
            </p>
            <p>
              Dans <b>Chrome</b>, clique sur l’icône d’installation dans la barre d’adresse ou ouvre{' '}
              <b>⋮ → Caster, enregistrer et partager → Installer la page en tant qu’application</b>.
            </p>
            {navigator.platform.startsWith('Mac') && (
              <p>
                Dans <b>Safari</b>, choisis <b>Fichier → Ajouter au Dock</b>.
              </p>
            )}
          </>
        )}
        <small>
          Sur un nouvel appareil, connecte-toi avec ton compte Google pour retrouver ton journal
          Firebase.
        </small>
      </div>
    </Dialog>
  )
}
