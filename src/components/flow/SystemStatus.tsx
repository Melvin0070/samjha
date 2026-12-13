import { LAYERS, providerName } from "../providerLabels";
import { StoreStatus } from "../compliance/StoreStatus";
import type { HealthState } from "../SetupScreen";

function summaryOf(health: HealthState): string {
  if (health.state === "loading") return "Checking the voice services…";
  if (health.state === "error") return "Voice services: status did not load";
  const missing = LAYERS.filter(({ layer }) => health.health.providers[layer].keyNotSet).length;
  if (missing === 0) return "Voice services ready";
  return `Voice services: key not set for ${missing} of ${LAYERS.length}`;
}

/** Every provider layer and the record store, folded to one line (R-RUN-3, R-STORE-3). A store fault stays in the open. */
export function SystemStatus({ health }: { health: HealthState }) {
  const fault = health.state === "error" || (health.state === "ready" && !health.health.store?.available);
  return (
    <>
      {fault && <StoreStatus health={health} />}
      <details className="system">
        <summary>{summaryOf(health)}</summary>
        {health.state === "ready" && (
          <ul className="checks" aria-label="Providers">
            {LAYERS.map(({ layer, title, fallback }) => {
              const status = health.health.providers[layer];
              return (
                <li key={layer} className="check" data-keyless={status.keyNotSet ? "yes" : "no"} title={status.keyNotSet ? fallback : status.note}>
                  {title}: {status.keyNotSet ? "key not set" : providerName(status.active)}
                </li>
              );
            })}
          </ul>
        )}
        {!fault && <StoreStatus health={health} />}
      </details>
    </>
  );
}
