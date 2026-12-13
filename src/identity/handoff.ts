const KEY = "samjha.identity";

/** Holds the signed identity result between the camera step and the session that carries it. */
export function keepIdentity(signed: string): void {
  try {
    sessionStorage.setItem(KEY, signed);
  } catch {
    // Storage blocked: the session starts without an identity result, which a person follows up.
  }
}

export function takeIdentity(): string | null {
  try {
    const signed = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return signed;
  } catch {
    return null;
  }
}
