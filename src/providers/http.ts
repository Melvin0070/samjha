export const PROVIDER_TIMEOUT_MS = 8000;

export async function fetchProvider(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
  if (!res.ok) {
    // Status only: bodies can echo request content.
    throw new Error(`${new URL(url).host} responded ${res.status}`);
  }
  return res;
}

export async function firstSuccess<P, R>(
  providers: readonly P[],
  run: (provider: P) => Promise<R>,
): Promise<R> {
  let lastError: unknown = new Error("no provider available");
  for (const provider of providers) {
    try {
      return await run(provider);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("provider failed");
}
