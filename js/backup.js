// Backups are locked with a passphrase (AES-GCM, PBKDF2). The Google key is never included.
const enc = new TextEncoder(); const dec = new TextDecoder();
const ROUNDS = 310000;

async function keyFrom(pass, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// Layout: "TDB1", uint32 rounds, 16-byte salt, 12-byte iv, ciphertext.
// Inside: uint32 length of the JSON, the JSON, then every file's bytes one after another.
export async function lock({ state, notes }, pass) {
  const files = []; let at = 0;
  const plainNotes = notes.map(({ data, ...n }) => {
    if (!data) return n;
    const bytes = new Uint8Array(data); files.push(bytes);
    const ref = { ...n, at, size: bytes.length }; at += bytes.length; return ref;
  });
  const json = enc.encode(JSON.stringify({ v: 1, state, notes: plainNotes }));
  const plain = new Uint8Array(4 + json.length + at);
  new DataView(plain.buffer).setUint32(0, json.length); plain.set(json, 4);
  let p = 4 + json.length; for (const f of files) { plain.set(f, p); p += f.length; }
  const salt = crypto.getRandomValues(new Uint8Array(16)); const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pass, salt, ROUNDS), plain));
  const out = new Uint8Array(36 + body.length);
  out.set(enc.encode('TDB1')); new DataView(out.buffer).setUint32(4, ROUNDS);
  out.set(salt, 8); out.set(iv, 24); out.set(body, 36);
  return out;
}

export async function unlock(bytes, pass) {
  if (bytes.length < 52 || dec.decode(bytes.subarray(0, 4)) !== 'TDB1') throw new Error('This is not a dashboard backup');
  const rounds = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4);
  if (rounds < 100000 || rounds > 2000000) throw new Error('This backup is damaged');
  let plain;
  try {
    const key = await keyFrom(pass, bytes.subarray(8, 24), rounds);
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(24, 36) }, key, bytes.subarray(36)));
  } catch { throw new Error('Wrong passphrase, or the backup is damaged'); }
  const n = new DataView(plain.buffer).getUint32(0);
  const { state, notes } = JSON.parse(dec.decode(plain.subarray(4, 4 + n)));
  const base = 4 + n;
  return { state, notes: notes.map(({ at, size, ...x }) => (size === undefined ? x : { ...x, data: plain.slice(base + at, base + at + size).buffer })) };
}
