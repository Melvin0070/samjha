import { afterEach, describe, expect, it, vi } from "vitest";
import { formatTakeHomeNumber, takeHomeNumber } from "./take-home-number";
import { GET } from "@/app/api/take-home/route";

// Made-up number, built from parts so it never reads as a real one.
const FAKE = "11000" + "00000";

describe("take-home number (R-CALL-13)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("R-CALL-13: formats Indian and toll-free numbers for the paper card", () => {
    expect(formatTakeHomeNumber(`+91${FAKE}`)).toBe("+91 11000 " + "00000");
    expect(formatTakeHomeNumber("18001234567")).toBe("1800 123 4567");
    expect(formatTakeHomeNumber("")).toBeNull();
    expect(formatTakeHomeNumber(undefined)).toBeNull();
  });

  it("R-CALL-13: keyless gives null, so the card hides", async () => {
    vi.stubEnv("PLIVO_FROM_NUMBER", "");
    expect(takeHomeNumber()).toBeNull();
    expect(await GET().json()).toEqual({ number: null });
  });

  it("R-CALL-13: the route returns only the display string", async () => {
    vi.stubEnv("MOCK", "");
    vi.stubEnv("PLIVO_FROM_NUMBER", `+91${FAKE}`);
    expect(await GET().json()).toEqual({ number: "+91 11000 " + "00000" });
  });
});
