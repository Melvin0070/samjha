import type { HealthState } from "../SetupScreen";

export function StoreStatus({ health }: { health: HealthState }) {
  if (health.state === "loading") {
    return <p className="muted mb-3 text-sm" role="status">Checking the record store…</p>;
  }
  if (health.state === "error" || !health.health.store) {
    return <p className="alert mb-3" role="alert">Could not check the record store.</p>;
  }
  const { kind, available } = health.health.store;
  if (!available) {
    return (
      <p className="alert mb-3" role="alert">
        The {kind === "redis" ? "Redis" : "memory"} store is unavailable. Checks cannot be saved or released.
      </p>
    );
  }
  return (
    <p className="muted mb-3 text-sm" role="status">
      {kind === "redis" ? "Record store · Redis is available." : "Record store · Memory resets on restart. Phone records stay on the worker."}
    </p>
  );
}
