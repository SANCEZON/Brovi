import { Readable } from 'node:stream'
import { handleRequest } from '../../server.mjs'

export const config = { path: '/*', preferStatic: true }

export default async function site(request, context) {
  const incoming = new URL(request.url)
  const stream = request.body ? Readable.fromWeb(request.body) : Readable.from([])
  Object.assign(stream, {
    url: incoming.pathname + incoming.search,
    method: request.method,
    headers: Object.fromEntries(request.headers.entries()),
    socket: { remoteAddress: context?.ip || 'netlify' }
  })
  let status, headers, body
  await handleRequest(stream, {
    writeHead(code, values) {
      status = code
      headers = values
    },
    end(value) {
      body = value
    }
  }, incoming)
  return new Response(body, { status, headers })
}
