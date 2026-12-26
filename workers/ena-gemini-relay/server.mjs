import process from 'node:process'
import { createServer } from 'node:http'
import { createHandler } from './src/handler.mjs'

const port = Number(process.env.PORT || 8080)
const server = createServer(createHandler(process.env))
server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`ENA Gemini relay listening on ${port}\n`)
})
