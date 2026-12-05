import { createProxyServer, resolveConfig } from "./server.ts"

const config = resolveConfig(process.env)
const server = createProxyServer(config)

// Loopback only: this proxy must never be reachable from other machines.
server.listen(config.port, "127.0.0.1", () => {
  console.log(`Forma LLM proxy listening on http://127.0.0.1:${config.port}`)
  console.log(`  upstream:      ${config.upstreamBaseUrl}`)
  console.log(`  allowed hosts: ${config.allowedHosts.join(", ")}`)
  console.log(
    `  server key:    ${config.apiKey ? "set (FORMA_LLM_API_KEY)" : "not set (browser must send a key)"}`,
  )
  console.log(`  origins:       ${config.allowedOrigins.join(", ")}`)
})
