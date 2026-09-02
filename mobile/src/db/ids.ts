/**
 * Identifier generation.
 *
 * Prefers the platform's own UUID generator, then its CSPRNG, and only falls
 * back to `Math.random` if neither exists. The fallback still prefixes a
 * millisecond timestamp, so ids stay roughly time-ordered and collisions
 * within a single user's data remain vanishingly unlikely.
 *
 * Written this way because Hermes, Node and web browsers each expose a
 * different subset of the crypto API, and a hard dependency on any one of them
 * would break somewhere.
 */
export function newId(): string {
  const cryptoRef = globalThis.crypto as Crypto | undefined;

  if (typeof cryptoRef?.randomUUID === 'function') {
    return cryptoRef.randomUUID();
  }

  if (typeof cryptoRef?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoRef.getRandomValues(bytes);
    // Set the version and variant bits so this is a well-formed v4 UUID.
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  const time = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 12);
  return `${time}-${random}`;
}
