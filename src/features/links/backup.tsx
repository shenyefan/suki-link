import { writeError } from '#/features/write-error'
import { z } from 'zod'
import { Button, Input } from '@heroui/react'
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react'
import { useRef, useState } from 'react'
import { downloadBackup, uploadBackup } from './backup.functions'
import { backupChunk } from './backup-input'

export function Backup({ refresh }: { refresh: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'import' | 'export' | null>(null)
  async function download() {
    setBusy('export')
    try {
      const backup = await downloadBackup()
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup, null, 2)], {
          type: 'application/json',
        }),
      )
      const a = document.createElement('a')
      a.href = url
      a.download = 'suki-link-' + backup.exportedAt.slice(0, 10) + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      refresh('导出失败。')
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      <Input
        className="hidden"
        hidden
        ref={input}
        type="file"
        accept=".json"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          setBusy('import')
          let ok = 0,
            fail = 0,
            skip = 0,
            reason = ''
          try {
            const backup = backupChunk
              .extend({ links: z.array(z.unknown()) })
              .parse(JSON.parse(await file.text()))
            for (let i = 0; i < backup.links.length; i += 100) {
              const res = await uploadBackup({
                data: {
                  ...backup,
                  offset: i,
                  links: backup.links.slice(i, i + 100),
                },
              })
              ok += res.success.length
              fail += res.failed.length
              skip += res.skipped.length
              if ('error' in res) {
                reason = '导入已停止。' + writeError(res.error)
                break
              }
              if (res.failed[0])
                reason =
                  '第 ' +
                  res.failed[0].index +
                  ' 条：' +
                  writeError(res.failed[0].reason ?? 'invalid_link')
            }
            refresh(
              '导入 ' +
                ok +
                ' 条，跳过 ' +
                skip +
                ' 条，失败 ' +
                fail +
                ' 条。' +
                reason,
            )
          } catch {
            refresh('导入中断，已成功 ' + ok + ' 条。请检查备份和网络。')
          } finally {
            setBusy(null)
          }
        }}
      />
      <div className="actions">
        <Button
          isDisabled={!!busy}
          isPending={busy === 'import'}
          variant="outline"
          onPress={() => input.current?.click()}
        >
          <ArrowUpFromLine />
          {busy === 'import' ? '导入中…' : '导入链接'}
        </Button>
        <Button
          isDisabled={!!busy}
          isPending={busy === 'export'}
          variant="outline"
          onPress={() => void download()}
        >
          <ArrowDownToLine />
          {busy === 'export' ? '导出中…' : '导出备份'}
        </Button>
      </div>
    </>
  )
}
