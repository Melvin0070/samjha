import Link from "next/link";

export function Wordmark() {
  return (
    <Link href="/" className="wordmark">
      <span className="wordmark-hi" lang="hi">समझा</span>
      <span>Samjha</span>
    </Link>
  );
}

/** The officer side's top bar. The borrower's own screen has none: nothing there needs reading. */
export function AppHeader({ current }: { current?: "check" | "compliance" | "lender" | "break" }) {
  return (
    <header className="topbar">
      <Wordmark />
      <nav className="topbar-nav" aria-label="Officer">
        <Link href="/demo" aria-current={current === "check" ? "page" : undefined}>Check</Link>
        <Link href="/compliance" prefetch={false} aria-current={current === "compliance" ? "page" : undefined}>Compliance</Link>
        <Link href="/lender" prefetch={false} aria-current={current === "lender" ? "page" : undefined}>Letters</Link>
      </nav>
    </header>
  );
}
