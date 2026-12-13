export type AfterView = "result" | "ask" | "cases";

const VIEWS: readonly { id: AfterView; label: string }[] = [
  { id: "result", label: "Result" },
  { id: "ask", label: "Ask Samjha" },
  { id: "cases", label: "Report an extra charge" },
];

/** The three things a finished check leads to, one tap from each other. */
export function AfterNav({ current, onGo }: { current: AfterView; onGo: (view: AfterView) => void }) {
  return (
    <nav className="after-nav" aria-label="After the check">
      {VIEWS.map(({ id, label }) => (
        <button key={id} type="button" aria-current={current === id ? "page" : undefined} onClick={() => onGo(id)}>
          {label}
        </button>
      ))}
    </nav>
  );
}
