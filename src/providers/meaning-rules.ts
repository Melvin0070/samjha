import { cannedReexplain } from "@/core/script";
import { rulesMeaning } from "@/core/grader";
import type { MeaningProvider } from "./types";

export const rulesProvider: MeaningProvider = {
  name: "rules",
  async grade(input) {
    return rulesMeaning(input.deterministic, input.factId, input.loan);
  },
  async reexplain(input) {
    return cannedReexplain(input.factId, input.lang, input.attempt, input.owed, input.loan);
  },
  async translate() {
    return "";
  },
};
