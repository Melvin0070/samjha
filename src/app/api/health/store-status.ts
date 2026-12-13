import type { HealthResponse } from "@/lib/api-types";
import { probeStore, storeKind, type Store } from "../_lib/store";

export async function readStoreStatus(store?: Store): Promise<HealthResponse["store"]> {
  try {
    return { kind: await probeStore(store), available: true };
  } catch {
    return { kind: storeKind(), available: false };
  }
}
