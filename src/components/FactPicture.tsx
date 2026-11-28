import Image from "next/image";
import type { FactId } from "@/core/types";

// Rendered once by `npm run art:render` and committed, so the app needs no key to show them.
const ART_SIZE = 1024;

function Art({ name, className }: { name: string; className: string }) {
  return (
    <Image
      className={className}
      src={`/art/${name}.webp`}
      width={ART_SIZE}
      height={ART_SIZE}
      alt=""
      unoptimized
      draggable={false}
    />
  );
}

/** Setup-screen picture: the loan as a locked object. */
export function LockPicture() {
  return <Art name="lock" className="hero-art" />;
}

export function FactPicture({ factId }: { factId: FactId }) {
  return <Art name={factId} className="fact-picture" />;
}
