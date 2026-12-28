# Definition of done

A change is done when all of these hold:

- [ ] Acceptance criteria were written before the work and are met.
- [ ] `npm run typecheck`, `lint`, `test` and `build` pass.
- [ ] `npm run test:e2e` passes if the change is visible in the browser.
- [ ] The feature was used in a running browser with no console errors.
- [ ] Simulation changes have headless tests, including the blocked cases (full output, missing input, no power).
- [ ] The determinism and save round-trip tests pass (from Milestone 2).
- [ ] Bug fixes started from a failing test.
- [ ] Tests use no network.
- [ ] Changed state shapes have a save-version bump and a migration (from Milestone 4).
- [ ] Canonical docs match the new behaviour; non-obvious choices are in `DECISIONS.md`.
- [ ] The report separates verified live, verified by tests and not verified.
