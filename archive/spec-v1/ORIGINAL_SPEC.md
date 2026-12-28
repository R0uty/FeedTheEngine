> **Superseded.** Original specification, kept for reference only. The current one is `/AGENTS.md` and `/docs/`; where they differ, those win. Changes and reasons: `/docs/DECISIONS.md`.

# FEED THE ENGINE
## Master Development Specification & AI Agent Instructions

**Project:** Feed The Engine  
**Short name:** FTE  
**Tagline:** THE ENGINE MUST BE FED.  
**Genre:** Grimdark industrial automation / factory simulation  
**Platform:** Desktop-first browser game  
**Primary language:** TypeScript  
**Game engine:** Phaser 3  
**Frontend:** React + Vite  
**Architecture:** Modular, simulation-driven, data-oriented

---

# 1. PROJECT IDENTITY

## 1.1 Concept

Feed The Engine is a dark industrial automation game set in an original grimdark science-fiction universe.

The player is the Overseer of an abandoned planetary manufactorum tasked with awakening and feeding an enormous, mysterious machine: The Engine.

Initially, the player extracts basic minerals and constructs primitive industrial facilities. As the factory expands, the player discovers increasingly forbidden production methods. Resources become energy, souls become fuel, demonic entities become machinery, and eventually entire planets become industrial production systems.

**Core philosophy: Everything is a resource. Everything can be processed. Everything must feed the Engine.**

## 1.2 Design pillars

1. Automation first: production chains and logistics are the primary gameplay.
2. Industrial scale: factories grow from small facilities into enormous complexes.
3. Dark atmosphere: the world feels hostile, ancient and oppressive.
4. Meaningful progression: technologies introduce new production possibilities.
5. Resource obsession: every resource has a purpose in the industrial ecosystem.
6. Player freedom: players design and optimise their own factories.

The game must feel like a serious PC strategy and automation game, not a mobile idle game.

# 2. WORLD AND LORE

## 2.1 The Engine

The Engine is an ancient industrial entity of unknown origin. Nobody knows who built it, why it exists, or what happens when it is fully operational.

It consumes resources through an enormous industrial network. The player constructs the facilities that supply it.

The Engine is an ever-present narrative and progression element. Its requirements become increasingly demanding as the game progresses.

## 2.2 The industrial empire

The player starts with a small abandoned manufactorum on a hostile planet and restores its extraction and manufacturing capabilities.

Long-term infrastructure includes:
- Mining complexes
- Industrial foundries
- Soul-processing facilities
- Infernal energy networks
- Demon-engine production facilities
- Planetary-scale factories
- Interplanetary supply networks

## 2.3 Original intellectual property

Create an entirely original universe. The atmosphere may draw inspiration from grimdark gothic science fiction, dark mechanistic fantasy and industrial horror.

Do not reproduce Warhammer 40,000 factions, characters, proprietary terminology, logos, symbols or copyrighted artwork. All lore, names, machines, entities and visual assets must be original.

# 3. ART DIRECTION

## 3.1 Visual identity

The game should look like a dark industrial strategy game:
- Gothic industrial architecture
- Massive mechanical structures
- Ancient foundries
- Demonic industrial machinery
- Corrupted planets
- Volcanic environments
- Dark metallic construction
- Enormous mechanical engines

The environment should feel monumental rather than decorative.

## 3.2 Colour palette

| Colour | Usage |
|---|---|
| Black iron | Primary structures |
| Charcoal | Terrain and background |
| Dark bronze | Machinery |
| Oxidised copper | Pipes and infrastructure |
| Blood red | Corruption and infernal energy |
| Furnace orange | Heat and production |
| Bone white | Highlights |
| Cold blue | Advanced technology |

Avoid excessive saturation. Red should be meaningful rather than applied indiscriminately.

## 3.3 Environment

Initial planet environment:
- Volcanic terrain
- Ash-covered ground
- Lava channels
- Cracked rock
- Ruined industrial structures
- Mechanical towers and giant chains
- Smoke and atmospheric fog
- Abandoned machinery
- Glowing energy conduits

Future environments may include corrupted industrial planets, frozen machine worlds, toxic mining worlds, dead planets, artificial worlds and infernal environments.

## 3.4 Machinery and assets

Every machine must have a recognizable industrial purpose and silhouette. Extractors have drilling mechanisms; furnaces show combustion; assemblers contain moving components; generators show energy systems; soul forges have containment chambers; demon engines are enormous and intimidating.

Use Aseprite, Krita and Blender where appropriate. Maintain consistent scale, perspective, lighting and visual language. AI-generated concept images are not functional sprite sheets without proper asset preparation.

# 4. CORE GAMEPLAY

## 4.1 Primary loop

1. Explore the environment.
2. Identify resource deposits.
3. Build extraction facilities.
4. Extract raw materials.
5. Transport resources.
6. Process materials.
7. Manufacture industrial components.
8. Generate and distribute power.
9. Research technologies.
10. Expand production.
11. Feed the Engine.
12. Unlock advanced industrial systems.

Players should spend most of their time designing and improving production networks.

## 4.2 Initial resources

Implement progressively:

| Resource | Purpose |
|---|---|
| Iron Ore | Basic construction |
| Copper Ore | Electrical systems |
| Coal | Energy and smelting |
| Stone | Structural materials |
| Iron Plates | Industrial components |
| Copper Plates | Electrical components |
| Steel | Advanced machinery |
| Crystal | Advanced technology |
| Soul Essence | Forbidden production |
| Infernal Energy | Advanced power |
| Soulsteel | Demonic machinery |

Define resources centrally with unique ID, display name, description, icon reference, stack size, category and processing information where applicable. Do not hardcode resource behavior in individual machines.

## 4.3 Initial buildings

| Building | Function |
|---|---|
| Iron Extractor | Extract iron |
| Copper Extractor | Extract copper |
| Coal Extractor | Extract coal |
| Stone Extractor | Extract stone |
| Conveyor Belt | Transport items |
| Furnace | Smelt ores |
| Assembler | Manufacture components |
| Storage | Store items |
| Generator | Produce power |
| Power Pole | Distribute power |

Every building must have a unique ID, construction cost, footprint, rotation, operational state, power requirements, input/output inventories, production recipe and visual asset reference. Definitions must be data-driven.

# 5. ADVANCED INDUSTRIAL SYSTEMS

Design for future integration, but do not implement before the basic factory simulation is stable.

## 5.1 The Engine

The Engine is the central progression system. It consumes specific resources and manufactured products, potentially including iron plates, steel, advanced components, energy, Soul Essence, Infernal Energy and Soulsteel.

Display:
- Current requirements
- Resource delivery
- Consumption rates
- Operational status
- Progression stage
- Next unlocks

The Engine should be represented as an actual industrial structure in the world, not merely a static quest panel.

## 5.2 Soul Forges

Soul forges process Soul Essence into Refined Essence, Infernal Energy, Soulsteel and advanced components. They require specialised machinery and infrastructure.

## 5.3 Demon Engines

Demon engines are enormous autonomous industrial constructs used for specialised extraction, manufacturing, energy generation and planetary operations. They require complex production chains and substantial resources.

## 5.4 Corruption

Corruption is a planetary environmental system that can affect resource availability, hazards, production efficiency, machinery stability and research opportunities. It must have meaningful gameplay consequences.

## 5.5 Planetary expansion

Future planets have unique terrain, resource distribution, environmental conditions, production opportunities, hazards and independent factory infrastructure. Support multiple worlds without requiring a simulation rewrite.

## 5.6 The Feeding

The Feeding is the delivery of resources to The Engine. It becomes a major progression and optimisation system, with increasingly demanding industrial requirements.

# 6. TECHNICAL STACK

Use this stack unless a concrete technical limitation justifies a change.

| Layer | Technology |
|---|---|
| Language | TypeScript |
| Game engine | Phaser 3 |
| Frontend | React |
| Build system | Vite |
| UI styling | Tailwind CSS |
| UI state | Zustand |
| Validation | Zod |
| Testing | Vitest |
| Browser testing | Playwright |
| Local persistence | IndexedDB using idb |
| Future database | PostgreSQL / Supabase |
| Version control | Git |
| Asset editing | Aseprite / Krita |
| 3D asset creation | Blender |

Use compatible stable versions, pin dependencies through the package lockfile and avoid unnecessary dependencies.

# 7. SOFTWARE ARCHITECTURE

Separate rendering, simulation, world management, UI, persistence and gameplay systems.

React owns menus, HUD, research, inventory, building inspector and settings.

Phaser owns world rendering, camera, mouse input, building sprites, animation and particle effects.

The simulation owns production, transportation, machines, power, inventory and factory logic.

The world system owns grid, terrain, resource deposits, buildings, chunks and world generation.

Persistence owns save files, world snapshots, progression and settings.

React must not directly manipulate simulation internals. The simulation must not depend on Phaser rendering objects. Use explicit interfaces and commands between systems.

## 7.1 Suggested repository structure

```text
feed-the-engine/
├── public/
│   ├── assets/
│   │   ├── terrain/
│   │   ├── buildings/
│   │   ├── machines/
│   │   ├── demon-engines/
│   │   ├── effects/
│   │   ├── ui/
│   │   └── audio/
│   └── maps/
├── src/
│   ├── app/
│   ├── game/
│   │   ├── scenes/
│   │   ├── camera/
│   │   ├── rendering/
│   │   ├── input/
│   │   └── entities/
│   ├── simulation/
│   │   ├── engine/
│   │   ├── machines/
│   │   ├── logistics/
│   │   ├── production/
│   │   ├── resources/
│   │   ├── power/
│   │   └── inventory/
│   ├── world/
│   │   ├── grid/
│   │   ├── terrain/
│   │   ├── chunks/
│   │   └── generation/
│   ├── systems/
│   │   ├── research/
│   │   ├── engine/
│   │   ├── soul-forges/
│   │   ├── demon-engines/
│   │   ├── corruption/
│   │   └── progression/
│   ├── ui/
│   │   ├── hud/
│   │   ├── construction/
│   │   ├── inspector/
│   │   ├── research/
│   │   └── menus/
│   ├── saves/
│   ├── data/
│   └── shared/
├── tests/
├── docs/
├── AGENTS.md
├── README.md
└── package.json
```

Adjust structure when technically justified, while maintaining architectural boundaries.

# 8. FACTORY SIMULATION

The simulation is the most important technical subsystem. Implement it as an independent TypeScript system.

## 8.1 Simulation clock

Initial targets:
- Simulation: 20 ticks per second
- Rendering: independent, ideally 60 FPS
- Fixed timestep
- Deterministic production calculations
- Configurable simulation speed
- Rendering interpolation where appropriate

Production must never depend on browser rendering frame frequency.

## 8.2 Grid

Implement integer grid coordinates, building footprints, occupancy tracking, rotation, placement validation, collision prevention, building removal, construction previews and snap-to-grid placement. Support large expandable maps.

## 8.3 Machine state

Use typed machine definitions and serializable machine state.

```typescript
interface MachineState {
  id: string;
  type: string;
  x: number;
  y: number;
  rotation: number;
  active: boolean;
  operational: boolean;
  inputInventory: Record<string, number>;
  outputInventory: Record<string, number>;
  progress: number;
  powerConsumption: number;
}
```

Machines operate through production recipes.

## 8.4 Logistics

Implement conveyor belts as a dedicated simulation system:
- Item transportation
- Directional movement
- Belt connections
- Junctions
- Merging and splitting
- Machine input/output connections
- Throughput limits
- Item spacing
- Backpressure

Items must genuinely move through the production network. Conveyors must not be decorative animations.

## 8.5 Power

Implement generators, power poles, network connections, production, consumption, power shortages, machine operational states and independent power networks.

# 9. WORLD AND CAMERA

## 9.1 Camera

Provisional direction: isometric 2.5D.

Requirements:
- Smooth camera movement
- Mouse-wheel zoom
- Drag-to-pan
- Keyboard navigation
- Camera bounds
- Building selection
- Grid-aligned placement
- Correct screen-to-world conversion

Validate construction precision before committing to the complete isometric architecture. If it creates unacceptable complexity, evaluate top-down orthographic rendering before substantial asset production.

## 9.2 Rendering

Use Phaser for efficient sprite rendering, layered environments, building and conveyor animations, particles, lighting, smoke, environmental effects and selection indicators.

Keep rendering independent of simulation calculations.

# 10. USER INTERFACE

The interface must resemble a professional desktop strategy and automation game.

The factory occupies most of the viewport.

Design rules:
- Compact resource counters
- Minimal permanent interface elements
- Functional desktop controls
- High information density
- Context-sensitive building inspector
- Keyboard shortcuts
- Mouse-driven construction
- Optional minimap

Avoid:
- Oversized resource cards
- Mobile-style buttons
- Huge rounded panels
- Permanent quest panels
- Excessive decorative borders
- Mobile-game navigation
- Unnecessary popups

The world provides the atmosphere. The interface provides information.

Main layout:
- Top: resource quantities, production rates, energy and simulation controls.
- Main viewport: factory, terrain, machinery, conveyors and environmental effects.
- Bottom: construction hotbar, building categories and keyboard shortcuts.
- Context panel: selected building, inventory, production, power and configuration.

The Engine itself should be visible in the world as an enormous industrial structure.

# 11. PERSISTENCE

Implement local saves before cloud accounts. Use IndexedDB.

Requirements:
- World state
- Machine states
- Resource inventories
- Research progress
- Planet information
- Settings
- Versioned save format
- Autosave
- Manual save
- Save migration
- Corruption recovery

Never serialize Phaser objects. Save simulation data only.

# 12. PERFORMANCE

Initial engineering targets:
- 1,000 active buildings
- 10,000 simulated logistics items
- Large expandable maps
- Efficient camera culling
- Minimal unnecessary object allocation
- No React rerendering on every simulation tick
- No expensive full-world calculations every frame

These are targets to benchmark, not guaranteed performance. Profile before optimizing. Use Web Workers when justified by measured performance.

# 13. TESTING

Use Vitest for simulation tests and Playwright for browser workflows.

Test:
- Resource extraction
- Production recipes
- Item transportation
- Belt throughput
- Machine input requirements
- Full output inventories
- Power shortages
- Building rotation
- Placement validation
- Save/load
- Simulation consistency at different rendering frame rates

The simulation must be independently testable without launching Phaser.

# 14. DEVELOPMENT RULES

The AI agent must:
1. Inspect the repository before modifying files.
2. Read AGENTS.md.
3. Respect existing architecture.
4. Plan substantial features before implementation.
5. Implement incrementally.
6. Write relevant tests.
7. Run TypeScript checks.
8. Run tests.
9. Run production builds.
10. Update documentation.

Never claim untested functionality works. Never introduce fake functionality. Never replace working systems without explaining why. Never implement the entire game in a single pass.

Every milestone must leave the project in a working state.

A feature is done only when implementation exists, it integrates with existing architecture, relevant tests pass, TypeScript reports no errors, no major browser console errors occur, documentation is updated when necessary and the feature can be demonstrated.

# 15. DEVELOPMENT ROADMAP

## Milestone 0 — Foundation
- Vite, React, TypeScript and Phaser
- Tailwind and Zustand
- Vitest and Playwright
- Initial documentation
- React/Phaser integration

Deliverable: Working development environment.

## Milestone 1 — The World
- Terrain and grid
- Camera, zoom and pan
- Mouse interaction
- Building placement and selection

Deliverable: Navigable world with precise construction.

## Milestone 2 — The First Foundry
- Iron deposit
- Extractor
- Conveyor
- Furnace
- Iron plate recipe
- Production ticks
- Machine inventories

Deliverable: Fully functional automated production chain.

## Milestone 3 — Industrialisation
- Additional resources and buildings
- Storage
- Power and electricity distribution
- Production statistics
- Construction costs

Deliverable: Functional small factory.

## Milestone 4 — Persistence
- IndexedDB
- Autosave and manual save
- Load
- Save versioning

Deliverable: Persistent factory.

## Milestone 5 — Grimdark World
- Original terrain and industrial assets
- Machinery sprites
- Smoke, sparks and furnace lighting
- Atmospheric effects and sound

Deliverable: Distinctive visual identity.

## Milestone 6 — The Feeding
- The Engine structure
- Resource requirements and delivery
- Consumption
- Progression stages and unlocks

Deliverable: Central progression system.

## Milestone 7 — Infernal Industry
- Soul Essence
- Soul extraction
- Soul forges
- Infernal Energy
- Soulsteel
- Advanced recipes

Deliverable: First demonic production chains.

## Milestone 8 — Demon Engines
- Demon engine construction
- Advanced production chains
- Specialised machinery
- Corruption mechanics
- Industrial consequences

Deliverable: Advanced industrial gameplay.

## Milestone 9 — Planetary Expansion
- Procedural terrain
- Multiple planets
- Resource differences
- Environmental hazards
- Planetary infrastructure
- Interplanetary logistics

Deliverable: Expandable industrial empire.

## Milestone 10 — Commercial Release
- Tutorial and settings
- Balancing
- Performance profiling
- Analytics
- SEO landing pages
- AdSense integration
- Privacy and cookie requirements
- Production deployment

Ads must never obstruct gameplay or essential controls.

# 16. DOCUMENTATION

Maintain:
- README.md — overview, installation, commands and stack
- docs/ARCHITECTURE.md — systems, dependencies, simulation and data flow
- docs/GAME_DESIGN.md — gameplay, resources, buildings, production and progression
- docs/LORE.md — universe, Engine, planets and entities
- docs/ART_DIRECTION.md — visual identity, palette, environment and asset standards
- docs/ROADMAP.md — milestones, progress and outstanding tasks
- docs/DECISIONS.md — technical decisions, alternatives and trade-offs

# 17. AI AGENT WORKING PROTOCOL

For every task:
1. Understand the requirement.
2. Inspect relevant files.
3. Identify dependencies.
4. Describe the implementation plan.
5. Make the smallest coherent implementation.
6. Test the result.
7. Update documentation.
8. Report completion.

For substantial tasks, do not modify unrelated systems.

If requirements conflict with this specification, explain the conflict and recommend a solution.

The agent may make routine technical decisions independently but must not silently change fundamental game design or architecture.

Maintain a working, playable project at all times.

# 18. FIRST ASSIGNMENT

Start by inspecting the Git repository. Do not immediately implement gameplay.

1. Report the repository structure.
2. Identify existing files and dependencies.
3. Compare the repository against this specification.
4. Identify missing infrastructure.
5. Propose the initial implementation plan.
6. Initialize the project if the repository is empty.
7. Implement Milestone 0.
8. Run type checking.
9. Run tests.
10. Run a production build.
11. Update README.md and docs/ROADMAP.md.

Do not begin Milestone 1 until Milestone 0 is working.

At completion, report files created and modified, architecture established, dependencies installed, tests performed, build results, known limitations and remaining work.

# FINAL OBJECTIVE

Build FEED THE ENGINE into a polished, scalable, desktop-first browser automation game.

The player must be able to construct complex production networks, process increasingly exotic resources, develop soul-powered industrial infrastructure, manufacture autonomous demon engines and eventually expand operations across entire planets.

The Engine must always remain central to the game's identity and progression.

**THE ENGINE MUST BE FED.**

**ORE. ENERGY. SOULS. WORLDS.**
