# specs

The source of truth for behaviour. Code follows these files, not the other way round.

| File | Holds |
|---|---|
| `requirements.md` | What the product must do. `R-` IDs are built and tested. `P-` IDs are planned. |
| `design.md` | How it is built, and where each planned group attaches to the code. |
| `tasks.md` | Build order. Every planned ID appears in one task. |
| `finale.md` | The finish line for 13 December 2026: the story end to end, what finishes each of the seven finale items, the gates for the whole app, and what is left out. It decides finale scope and adds no behaviour of its own. |

- Requirements use EARS phrasing: "When X, Samjha shall Y."
- Never reuse or renumber an ID. Add the next number in its group.
- A new `R-` ID needs a test, an eval case, or a line under "Checked by hand".
- A new `P-` ID needs a task in `tasks.md` and a note in `design.md` on where it attaches.
- When a planned requirement is built, rename `P-` to `R-`, move its row into the built sections, and tick the task.
- `src/specs.test.ts` checks all of the above. Run `npx vitest run src/specs.test.ts` after any edit here.
