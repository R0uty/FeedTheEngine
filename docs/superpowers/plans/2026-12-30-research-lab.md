# The Research Lab and the tech tree: plan

**Goal:** Slice 2 of the [design](../specs/2026-12-30-star-system-and-research-design.md): records, the Research Lab and a tech tree take the place of the Insight shop.

**Architecture:** Records are ordinary items with recipes. The Lab is a building with a state of its own, not a machine, as it has no recipe. What is known about research lies in the state beside `technologies`. One module, `src/simulation/research.ts`, is the only one that changes it.

**Global constraints:** the rules of `AGENTS.md`; all numbers from the design; nothing is merged or pushed; pictures are drawn in code until Astra's arrive.

## State

```ts
interface LabState extends Base<'research_lab'> {
  enabled: boolean;
  input: ItemCounts;
  /** What it uses a set of records for now. Their work counts there, whatever is chosen by then. */
  work: { technology: TechnologyId; progress: number } | null;
}
interface ResearchState {
  chosen: TechnologyId | null;
  /** Sets of records used so far, of those that are begun but not known. */
  done: Partial<Record<TechnologyId, number>>;
  /** Sets that earlier games paid for with Insight. */
  credit: number;
}
// State: + research: ResearchState
```

## Tasks

1. **Data.** Items, recipes, Lab, technologies with `branch`, `after`, `cost: { sets, records }` and the four new effects; stages without Insight. `progression.ts`: `isChoosable`, `orePercent`, `emptyPercent`, `gateCargo`, `groundPercent`.
2. **Simulation.** `research.ts` (choose, credit, accept, step, learn, status); power, cold, corruption, contents, logistics, inspection; the effects in fields, Gate and ground. Tests in `tests/unit/research.test.ts`.
3. **Scripted games** without their purchases, then with a Lab. The obedient players show that no research is needed.
4. **Save version 11.** The values of Insight are frozen in the migration. `openSave` refuses impossible research. A fixture of version 11 with research under way.
5. **Interface.** `TechTree.tsx` takes the place of `InsightPanel.tsx`; the Lab in the inspector and the build bar; pictures, light and sound.
6. **Guide, manual, documents.** One hint during stage 4 as long as there is no Lab; pages for the Lab and the records; canonical docs and decisions.
7. **All checks**, with the long playthrough.

## Review focus

Each has a test in the task that owns the code.

- Several Labs and one set left: only one starts, and no record is wasted. (2)
- The choice changes, the Lab is demolished or the planet explodes while a Lab works: the work counts for the old technology, or the records come back, or they count as lost. (2)
- Deeper Seams on a field that is empty, and a save with more taken than the field once held: it gives ore again and the save opens. (2, 4)
- Credit is enough for a whole technology, in a pause and without any Lab: it is known at once. (2)
- A belt with records that the chosen technology does not ask for: the Lab says which one it misses. The guide gives no wrong advice. (2, 6)
