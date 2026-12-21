import '@tanstack/react-start/server-only'
import { titleFetch } from '#title-fetch'
import { cachedTitle, pageTitle as readTitle } from './read-title'

export const pageTitle = (target: string) => readTitle(target, titleFetch)
export const cloakingTitle = cachedTitle(titleFetch)
