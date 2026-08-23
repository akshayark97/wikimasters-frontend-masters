/**
 * Yjs speaks Uint8Array; JSON and Redis speak text. These carry updates
 * between the two, and run unchanged in the browser and on the server.
 */

// String.fromCharCode is applied to a whole chunk at a time; too large a chunk
// blows the argument limit on some engines.
const CHUNK = 0x8000;

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
