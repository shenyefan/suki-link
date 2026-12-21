import { useEffect, useState } from 'react'

// Keep the action pending during document navigation, but unlock on browser Back.
export function usePagePending() {
  const [pending, setPending] = useState(false)
  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) setPending(false)
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [setPending])
  return [pending, setPending] as const
}
