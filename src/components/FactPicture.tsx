import Image from "next/image";
import type { FactId } from "@/core/types";

// Rendered once by `npm run art:render` and committed, so the app needs no key to show them.
const ART_SIZE = 800;

/** One painting per term, so she knows which one is being asked without reading. */
export function FactPicture({ factId }: { factId: FactId }) {
  return (
    <Image
      className="fact-picture"
      src={`/art/${factId}.webp`}
      width={ART_SIZE}
      height={ART_SIZE}
      alt=""
      unoptimized
      loading="eager"
      draggable={false}
    />
  );
}
