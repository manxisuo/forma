/** Matches the descriptor id contract in validate.ts. */
export const OBJECT_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789"

function randomIndex(max: number): number {
  const c = globalThis.crypto
  if (c && typeof c.getRandomValues === "function") {
    const buf = new Uint32Array(1)
    c.getRandomValues(buf)
    return buf[0] % max
  }
  return Math.floor(Math.random() * max)
}

/** Generate a unique-enough instance id such as `obj-a91c72x0`. Instance ids are minted by Forma, never the LLM. */
export function generateObjectId(): string {
  let suffix = ""
  for (let i = 0; i < 8; i += 1) suffix += ALPHABET[randomIndex(ALPHABET.length)]
  return `obj-${suffix}`
}
