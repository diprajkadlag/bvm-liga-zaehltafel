/**
 * SHA-256 and PBKDF2 for the captain PIN.
 *
 * The browser has both functions built in, but only on a safe address (https or
 * localhost). The versions in TypeScript below are the replacement on a plain
 * http address, for example a test with the phone in the local network.
 */

const ROUND_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const START_STATE = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
]);

const BLOCK_BYTES = 64;
/** The slow PBKDF2 gives the page a chance to draw after so many rounds. */
const ROUNDS_WITHOUT_PAUSE = 20_000;

const schedule = new Uint32Array(64);
const rotateRight = (n: number, bits: number) =>
  (n >>> bits) | (n << (32 - bits));

/** Mixes one block (16 words) into the state. */
function mixBlock(state: Uint32Array, words: Uint32Array, offset = 0): void {
  for (let t = 0; t < 16; t++) {
    schedule[t] = words[offset + t]!;
  }
  for (let t = 16; t < 64; t++) {
    const w15 = schedule[t - 15]!;
    const w2 = schedule[t - 2]!;
    const s0 = rotateRight(w15, 7) ^ rotateRight(w15, 18) ^ (w15 >>> 3);
    const s1 = rotateRight(w2, 17) ^ rotateRight(w2, 19) ^ (w2 >>> 10);
    schedule[t] = (schedule[t - 16]! + s0 + schedule[t - 7]! + s1) >>> 0;
  }

  let a = state[0]!;
  let b = state[1]!;
  let c = state[2]!;
  let d = state[3]!;
  let e = state[4]!;
  let f = state[5]!;
  let g = state[6]!;
  let h = state[7]!;

  for (let t = 0; t < 64; t++) {
    const S1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
    const ch = (e & f) ^ (~e & g);
    const temp1 = (h + S1 + ch + ROUND_CONSTANTS[t]! + schedule[t]!) >>> 0;
    const S0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const temp2 = (S0 + maj) >>> 0;

    h = g;
    g = f;
    f = e;
    e = (d + temp1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (temp1 + temp2) >>> 0;
  }

  state[0]! += a;
  state[1]! += b;
  state[2]! += c;
  state[3]! += d;
  state[4]! += e;
  state[5]! += f;
  state[6]! += g;
  state[7]! += h;
}

/** `bytesBefore`: so many bytes are already in `start` (HMAC mixes its key first). */
function digest(
  message: Uint8Array,
  start: Uint32Array = START_STATE,
  bytesBefore = 0,
): Uint32Array {
  const size = Math.ceil((message.length + 9) / BLOCK_BYTES) * BLOCK_BYTES;
  const padded = new Uint8Array(size);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  const bits = (bytesBefore + message.length) * 8;
  view.setUint32(size - 8, Math.floor(bits / 0x1_0000_0000));
  view.setUint32(size - 4, bits >>> 0);

  const words = Uint32Array.from({ length: size / 4 }, (_, i) =>
    view.getUint32(i * 4),
  );
  const state = Uint32Array.from(start);
  for (let offset = 0; offset < words.length; offset += 16) {
    mixBlock(state, words, offset);
  }
  return state;
}

function toBytes(words: Uint32Array): Uint8Array {
  const bytes = new Uint8Array(words.length * 4);
  const view = new DataView(bytes.buffer);
  words.forEach((word, i) => view.setUint32(i * 4, word));
  return bytes;
}

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const encode = (text: string) => new TextEncoder().encode(text);

/** SHA-256 of a text as a hexadecimal string. */
export function sha256Hex(text: string): string {
  return toHex(toBytes(digest(encode(text))));
}

async function slowPbkdf2(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = new Uint8Array(BLOCK_BYTES);
  key.set(
    password.length > BLOCK_BYTES ? toBytes(digest(password)) : password,
  );
  const keyState = (pad: number) => {
    const state = Uint32Array.from(START_STATE);
    const view = new DataView(key.map((byte) => byte ^ pad).buffer);
    mixBlock(
      state,
      Uint32Array.from({ length: 16 }, (_, i) => view.getUint32(i * 4)),
    );
    return state;
  };
  const inner = keyState(0x36);
  const outer = keyState(0x5c);

  const firstMessage = new Uint8Array(salt.length + 4);
  firstMessage.set(salt);
  firstMessage[salt.length + 3] = 1;
  const round = digest(
    toBytes(digest(firstMessage, inner, BLOCK_BYTES)),
    outer,
    BLOCK_BYTES,
  );
  const result = Uint32Array.from(round);

  // From here each message is one hash (32 bytes): the padding stays the same.
  const block = new Uint32Array(16);
  block[8] = 0x80000000;
  block[15] = (BLOCK_BYTES + 32) * 8;
  const state = new Uint32Array(8);
  for (let i = 1; i < iterations; i++) {
    block.set(round);
    state.set(inner);
    mixBlock(state, block);
    block.set(state);
    round.set(outer);
    mixBlock(round, block);
    for (let w = 0; w < 8; w++) result[w]! ^= round[w]!;
    if (i % ROUNDS_WITHOUT_PAUSE === 0) {
      await new Promise((resolve) => setTimeout(resolve));
    }
  }
  return toBytes(result);
}

/**
 * PBKDF2 with HMAC-SHA-256 as a hexadecimal string with 64 characters.
 * Many rounds make each guess of a PIN slow.
 */
export async function pbkdf2Sha256Hex(
  password: string,
  salt: string,
  iterations: number,
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return toHex(await slowPbkdf2(encode(password), encode(salt), iterations));
  }
  const key = await subtle.importKey('raw', encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encode(salt), iterations },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}
