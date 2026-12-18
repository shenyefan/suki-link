import { I18nProvider, Toast, toast } from '@heroui/react'
import { MotionConfig } from 'motion/react'
import type { QueryClient } from '@tanstack/react-query'
import {
  HeadContent,
  ScriptOnce,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import appCss from '../styles.css?url'

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      {
        title: 'SUKI Link',
      },
    ],
    links: [
      { rel: 'icon', href: '/favicon.svg' },
      {
        rel: 'stylesheet',
        href: appCss,
      },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <ScriptOnce
          children={`try{const mode=localStorage.getItem("theme");document.documentElement.dataset.theme=(!mode||mode==="system")?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):mode}catch{}`}
        />
        <HeadContent />
      </head>
      <body
        onInvalidCapture={(event) => {
          const field = event.target
          if (!(
            field instanceof HTMLInputElement ||
            field instanceof HTMLTextAreaElement
          ))
            return
          event.preventDefault()
          if (field.form?.querySelector(':invalid') === field) {
            field.focus()
            toast.danger(field.validationMessage || '请检查输入内容')
          }
        }}
      >
        <I18nProvider locale="zh-CN">
          <MotionConfig reducedMotion="user">
            {children}
            <Toast.Provider placement="top" width={360} />
          </MotionConfig>
        </I18nProvider>
        <Scripts />
      </body>
    </html>
  )
}
