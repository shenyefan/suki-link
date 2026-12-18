const messages: Record<string, string> = {
  kv_sync_failed:
    '边缘存储写入失败，已撤销本次操作。请检查 KV 配置和权限后重试。',
  database_failed:
    '数据库操作失败，请刷新核对数据，并检查数据库连接和写入权限。',
  rollback_failed:
    '写入失败，无法确认数据已恢复。请刷新核对数据库记录，检查存储连接后重建边缘数据。',
  conflict: '记录已被修改，请刷新后重试。',
  slug_taken: '短链已被占用，请换一个短码。',
  reserved_slug: '这个短码已被保留，请换一个短码。',
  not_found: '链接已不存在，请刷新列表。',
  wrong_platform: '当前部署不支持这组统计配置。',
  missing_credentials: '请填写统计服务的访问凭据。',
  invalid_link: '链接格式无效或短码已被保留。',
  insert_failed: '写入数据库失败，请检查连接和写入权限。',
}
export function writeError(code: string) {
  return messages[code] ?? '操作失败，请检查输入并重试。'
}
