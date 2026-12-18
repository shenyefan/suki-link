import { CatchBoundary, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Link } from '@heroui/react'
import { errorReason } from './reason'
import { ErrorDocument } from './error-document'

export function RouteError({ error }: { error: unknown }) {
  const status =
    error instanceof Response && error.status >= 400 ? error.status : 500
  return <StatusPage status={status} />
}

export function AppBoundary({ children }: { children: ReactNode }) {
  const router = useRouter()
  return (
    <CatchBoundary
      getResetKey={() => router.state.location.href}
      errorComponent={FatalError}
    >
      {children}
    </CatchBoundary>
  )
}

function FatalError() {
  return <ErrorDocument status={500} />
}

export function NotFound() {
  return <StatusPage status={404} />
}
function StatusPage({ status }: { status: number }) {
  return (
    <main className="text-center">
      <strong className="text-8xl font-light tracking-tight">{status}</strong>
      <h1>{errorReason(status)}</h1>
      <Link href="/" className="justify-self-center">
        返回首页
      </Link>
    </main>
  )
}
