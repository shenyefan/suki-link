import handler, { createServerEntry } from '@tanstack/react-start/server-entry'
import { documentResponse } from './server/document-response'

export default createServerEntry({
  async fetch(request, options) {
    let response: Response
    try {
      response = await handler.fetch(request, options)
    } catch (error) {
      if (error instanceof Response) response = error
      else {
        console.error(
          '请求处理失败',
          error instanceof Error ? error.name : 'UnknownError',
        )
        response = Response.json(
          { error: 'internal_error' },
          { status: 500, headers: { 'Cache-Control': 'no-store' } },
        )
      }
    }
    return documentResponse(request, response)
  },
})
