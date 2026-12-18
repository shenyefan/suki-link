import { Link } from '@heroui/react'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { ThemeMenu } from '../theme'

export function PublicStage({
  caption,
  children,
}: {
  caption: string
  children: ReactNode
}) {
  return (
    <main className="public-stage">
      <motion.div
        className="stage-inner"
        initial={{ y: 9, opacity: 0.6 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.35 }}
      >
        <img alt="" src="/favicon.svg" width={54} height={54} />
        <span className="eyebrow">{caption}</span>
        {children}
      </motion.div>
      <footer>
        <Link href="/">SUKI Link</Link>
        <ThemeMenu />
      </footer>
    </main>
  )
}
