import type { TurnInput } from "@/client/api";

/**
 * Her answers held on the phone while there is no signal, sealed with AES-GCM (R-OFF-4).
 * The key is generated on the device as non-extractable: the browser can use it, but no
 * script can read it out, and it is stored only as that opaque CryptoKey.
 */

const IV_BYTES = 12;
const HEADER_LENGTH_BYTES = 4;

export interface Sealed {
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

export function newKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

interface Header {
  kind: TurnInput["kind"];
  text?: string;
  id?: string;
  type?: string;
  overSamjha?: boolean;
}

/** Header length, the JSON header, then any audio bytes. */
async function pack(input: TurnInput): Promise<Uint8Array<ArrayBuffer>> {
  let header: Header;
  let body = new Uint8Array(0);
  if (input.kind === "audio") {
    header = { kind: "audio", type: input.blob.type, overSamjha: input.overSamjha };
    body = new Uint8Array(await input.blob.arrayBuffer());
  } else if (input.kind === "text") {
    header = { kind: "text", text: input.text };
  } else {
    header = { kind: "sample", id: input.id };
  }
  const head = new TextEncoder().encode(JSON.stringify(header));
  const out = new Uint8Array(HEADER_LENGTH_BYTES + head.length + body.length);
  new DataView(out.buffer).setUint32(0, head.length);
  out.set(head, HEADER_LENGTH_BYTES);
  out.set(body, HEADER_LENGTH_BYTES + head.length);
  return out;
}

function unpack(bytes: Uint8Array): TurnInput {
  const headLength = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  const headEnd = HEADER_LENGTH_BYTES + headLength;
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(HEADER_LENGTH_BYTES, headEnd))) as Header;
  if (header.kind === "audio") {
    const blob = new Blob([bytes.slice(headEnd)], { type: header.type ?? "" });
    return { kind: "audio", blob, ...(header.overSamjha && { overSamjha: true }) };
  }
  if (header.kind === "text") {
    return { kind: "text", text: header.text ?? "" };
  }
  return { kind: "sample", id: header.id ?? "" };
}

export async function seal(key: CryptoKey, input: TurnInput): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plain = await pack(input);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  return { iv, data };
}

export async function unseal(key: CryptoKey, sealed: Sealed): Promise<TurnInput> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.iv }, key, sealed.data);
  return unpack(new Uint8Array(plain));
}
