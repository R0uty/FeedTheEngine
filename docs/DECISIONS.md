# Decisions

Newest last. Add an entry when a choice is not obvious or changes the spec.

## 2026-12-28: revision from spec v1 to v2

The owner asked for this revision after a review. **"Reviewed"** items were recommended in that review. **"Drafted"** items were added while writing, to fill gaps, and the owner has not yet looked at them.

| # | Change | Reason | Origin |
|---|---|---|---|
| 1 | Phaser 4 instead of 3. Replaced by 205 | 4.x is the current line; the last 3.x minor was in May 2025. Checked in Milestones 0 and 1 | Reviewed |
| 2 | A basic Engine in Milestone 2, not 6 | It is the point of the game and must be tested early | Reviewed |
| 3 | Top-down view instead of isometric | Simpler belts, rotation and selection, and far less art. Cost: less natural grandeur, so the Engine must supply it | Reviewed |
| 4 | Milestones 7 to 10 are expansions | Keeps the first game finishable | Reviewed |
| 5 | No advertising; free web demo and a paid version | Ads suit a full-viewport PC-style game poorly | Reviewed |
| 6 | `AGENTS.md` split up, one home per fact | The roadmap existed twice and would drift | Reviewed |
| 7 | Determinism, tick order, belts and power defined | v1 required them without saying how | Reviewed; details drafted |
| 8 | Factory pauses in hidden tabs | Browsers throttle them; catching up risks long freezes | Drafted |
| 9 | Research is paid for by feeding the Engine | v1 had research but no milestone for it. This keeps the Engine central | Drafted |
| 10 | The Core, starting stock and full refunds | Makes a dead end impossible | Drafted |
| 11 | Basic extraction and smelting need no power | Prevents a blackout that cannot be repaired | Drafted |
| 12 | Infernal Energy is power, not an item | v1 listed it as both | Drafted |
| 13 | One Extractor instead of four | The deposit already decides the output | Drafted |
| 14 | Cog, Relay, Arc Furnace and Deep Extractor added | v1 had "components" without naming any, and no source for Crystal | Drafted |
| 15 | Endless deposits | Keeps the focus on throughput and avoids dead ends | Drafted |
| 16 | One sprite per machine, port markers for rotation | Quarter of the machine art | Drafted |
| 17 | Fun gate after Milestone 2 | The cheapest moment to find out | Drafted |
| 18 | Pause and speed belong to the clock, not the simulation; building works while paused | A pause command could not be undone | Drafted |
| 19 | No preparation in code for souls, planets and other later systems. v1 asked to design for them | Unused abstractions cost time and are usually wrong. Risk: multiple planets in Milestone 9 may need refactoring | Drafted |
| 20 | Analytics, SEO pages, the future Supabase database and the optional minimap dropped from the plan | Not needed for Milestones 0 to 6; can return if the owner wants them | Drafted |

The owner approved spec v2 on 2026-12-28 by starting Milestone 0.

## 2026-12-28: Milestone 0

| # | Choice | Reason |
|---|---|---|
| 21 | TypeScript 6.0 instead of 7.1 | `typescript-eslint` 8.77 supports TypeScript below 6.1 only. Upgrade when it supports 7 |
| 22 | `rename_factory` is the first command | Exercises the queue, including a rejection, without starting on gameplay. It has no UI yet |
| 23 | Boundary lint rules have their own unit test | A lint rule that silently stops matching looks the same as clean code |
| 24 | Speed controls scheduled for Milestone 2 | They were specified but in no milestone, and there is nothing to speed up earlier |

## 2026-12-28: Milestone 1

| # | Choice | Reason |
|---|---|---|
| 25 | Conveyor drags draw an L, not the pointer's path | A shaky hand cannot misplace tiles, and fast movement skips none. Several corners take several drags |
| 26 | `place_buildings` takes a list and is all or nothing | A half-built line is harder to repair than a refused one |
| 27 | The tool model is separate from the HUD model | Tools must react at once, while simulation data stays limited to 5 updates per second |
| 28 | `src/game` may import `src/world` | The tools need the belt planner, and the renderer needs the map. Both are pure |
| 29 | Fixed zoom levels | Every level can be tested for pointer accuracy |
| 30 | WebGL only. Replaced by 205 | Phaser's Canvas renderer is deprecated and cannot draw the GPU terrain layer |
| 31 | `rename_factory` removed | It stood in for real commands, which now exist |

## 2026-12-28: Milestone 2

| # | Choice | Reason |
|---|---|---|
| 32 | The Engine stands in the exact centre of the map | Everything is built around it. The Core will stand beside it |
| 33 | Extractors refuse every deposit but iron for now | Ore that nothing can use would only confuse. Milestone 3 adds the recipes |
| 34 | Belt items remember the side they entered by | They can then be drawn round corners and into merges without jumping |
| 35 | Links between buildings are derived, and rebuilt when a building changes | They cannot disagree with the state, and saves stay small |
| 36 | Item counts are always read in a fixed order | A test showed that key order changes when a save is loaded, which could have changed the outcome |
| 37 | Stage sound is synthesised in code | A placeholder without asset files until Milestone 5. Replaced by 60 |
| 38 | The game opens at 0.5x, halfway between the Engine and the first ore, and a refused extractor names the ore | In the first playtest the owner could not place an extractor: the iron was off-screen |

**Fun gate for Milestone 2:** one of three players. The owner played on 2026-12-28 and reported that it works and is fun. Record the other two here, and whether they wanted to keep building.

## 2026-12-28: Milestone 3

| # | Choice | Reason |
|---|---|---|
| 39 | The Core stands beside the Engine on the side of the first ore | It is in view from the start, and the first line to it is short, whatever the seed |
| 40 | Belts move first, then all items are handed over | With splitters, no single order puts everything after what it feeds and also keeps merges fair |
| 41 | Pole range is measured along each axis | With a straight-line distance, a building could have belonged to two networks |
| 42 | Drawing across a conveyor builds a junction; conveyors, splitters and junctions replace each other | Otherwise every crossing means demolishing first |
| 43 | `voided` removed from the statistics | Everything demolished now returns to the Core, so nothing is ever lost |
| 44 | Splitters and junctions hide the item inside | It crosses the tile in one tick, which would look like a jump |
| 45 | A scripted game to stage 4 is a test, with and without a browser | It proves the exit criterion, and shows at once if a change of costs or rates breaks the game |
| 46 | The recipe of a furnace may change by itself, that of an assembler may not | The ore already says what a furnace should do; iron plates do not say cog or relay |

## 2026-12-28: Milestone 4

| # | Choice | Reason |
|---|---|---|
| 47 | The shape of Milestone 3 is save version 1 | Nothing was stored before, so there is nothing to migrate yet. The mechanism is tested with invented versions |
| 48 | Three manual slots and three autosaves, one every minute | A minute is little to lose. Three saves are enough to get behind a damaged one, even though switching tabs often can bring them close together |
| 49 | Loading and new games restart the page | Nothing of the old game can linger, and starting and loading are the same path |
| 50 | The current game is autosaved before it is left, and overwriting a slot asks first | No click should cost a factory |
| 51 | The newest save is decided by a counter, not by the clock | The clock of a computer can jump backwards |
| 52 | Unreadable saves leave the rotation and stay in the list | They may be readable again after an update, and nothing is deleted unasked |
| 53 | Saves are committed explicitly | A browser test showed that a save on reload was otherwise aborted with the page |
| 54 | A save on leaving is also written to `localStorage` | Closing the last window of a real browser lost everything since the last autosave; with this copy, three tries out of three kept it |
| 55 | A new game always uses the same map. Replaced by 123 | Choosing a map is not part of Milestone 4 |

## 2026-12-28: Milestone 5

| # | Choice | Reason |
|---|---|---|
| 56 | Sprites are solid shapes in code, drawn by a small renderer of our own | All pictures share one light, angle and palette, each can be changed and drawn again in seconds, and it needs neither a new dependency nor artwork of others |
| 57 | The finished sheets are committed | The game can be built without drawing them, and changes to the art are seen in review |
| 58 | Movement and effects are computed from the tick | A pause freezes them, and a stopped machine looks stopped, without extra code |
| 59 | Only the base ground is a GPU layer. Replaced by 206 | Without a graphics card, three such layers took 54 ms per frame instead of 16 to 19 |
| 60 | Sounds are computed in code, one loop per kind of machine | No recordings to license. Tests can check for silence, clipping and clicks. A hundred furnaces are one roar, not a hundred |
| 61 | Volume belongs to the browser, not to a save | Loading a game should not change how loud it is |
| 62 | No blood red yet | It is kept for corruption, which comes with later milestones |
| 63 | The sheet of the base ground has no smaller copies (mipmaps) | A browser test found thin red lines between tiles: at tile edges the renderer picked a tiny copy, in the average colour of ash, rock and lava |

## 2026-12-28: Milestone 6

| # | Choice | Reason |
|---|---|---|
| 64 | Stages open what is needed, Insight buys only extras (owner) | No order of buying can leave a player stuck |
| 65 | Only the bought technologies are stored; unlocks and Insight are derived | They cannot disagree with the stage, and older saves get theirs without special treatment |
| 66 | Save version 2 adds an empty list of technologies | Buildings of older saves stay, even if they would be locked now |
| 67 | Crystal is generated last, only on free ground that can be reached | The ground under older factories stays as it was |
| 68 | The guide is derived from the factory, not a script | It fits any order of building, also a loaded game, and cannot get out of step |
| 69 | A test player who does only what the guide says must finish the game | It found advice that led nowhere, changed with every craft, or claimed that all was well. It delivers items without conveyors, so the scripted game with real ones was also read hint by hint. Neither shows that people understand the guide |
| 70 | The guide names what is too slow when a stage would take over five minutes | Without it, someone who only follows the guide waits for hours beside one furnace |
| 71 | Settings belong to the browser, like the volume | Loading a game should not change the size of the text |
| 72 | The test of closing a page accepts the copy in `localStorage` | In 1 of 24 closings the browser dropped the write to IndexedDB. The copy was there, and the next start stores it, so nothing was lost |

## 2026-12-28: Milestone 7

| # | Choice | Reason |
|---|---|---|
| 73 | More milestones follow, before the exit criterion of Milestone 6 is met (owner) | It still needs a new player. The owner chose to go on meanwhile |
| 74 | Souls are those of the buried dead (owner) | Grim without cruelty, and a deposit fits the conveyors and distances the game has |
| 75 | Infernal power has its own network (owner) | Mining graves plays like mining Crystal, so the new challenge is a second power system |
| 76 | The kind of power belongs to the recipe | One Soul Forge makes Refined Essence with normal power and Soulsteel with infernal power |
| 77 | The player chooses the recipe of a Soul Forge | If the first item decided, steel could choose a recipe that is not open yet |
| 78 | Soul Forge and Infernal Generator are 3 x 3, the Infernal Pole is 1 x 1 with the range of the Power Pole. Keys F, G and T | The design left it open. They follow the other large machines, and a known range needs no learning |
| 79 | The two technologies are Swifter Rites and Long Vigil. Slow Burning now names coal as its fuel | Each fuel has a technology of its own, so neither replaces the other |
| 80 | A Deep Extractor on a mass grave is refused until stage 6 is complete, with a text that says so | The building opens earlier, for Crystal. Without this, stages could be prepared out of order |
| 81 | Save version 3 changes nothing in the state | Older versions of the game do not know graves or the new buildings, and must not call such a save damaged |
| 82 | The browser test of a whole game runs in two halves, the second from `save-v2.json` | Both run at once, and the second is the exit criterion itself: a finished game of Milestone 6 played on |
| 83 | The bars at the top take a second line when they are full | With three more items and a second kind of power, texts were squeezed into each other at 1024 pixels with the largest text |
| 84 | A shortage of power keeps its place in the bar, and its hint stays for ten seconds | Demand changes with every craft, so a small shortage comes and goes within seconds. The bar jumped and the hint could not be read |

## 2026-12-28: Milestone 8

| # | Choice | Reason |
|---|---|---|
| 85 | Demon Engines, corruption and Wards as designed, before the exit criterion of Milestone 6 is met (owner) | As in #73 |
| 86 | A Ward covers 12 x 12 tiles, not 11 x 11. Replaced by 228 | It is 2 x 2, so 11 x 11 could not lie evenly around it |
| 87 | A Ward costs 20 steel and 2 Fettered Cores, and holds with any power above zero. What it does is replaced by 228 | The design left it open. Soulsteel goes into Fettered Cores and the Engine, so the Core rarely has any. With a limit, a shortage that comes and goes would make the ground flicker |
| 88 | The Soul Forge has a third input | Fettered Cores need three items. Two of them on one conveyor can block each other for good |
| 89 | A Maw makes five items at a time | A craft takes whole ticks. One item at a time could not become 25% faster |
| 90 | One corrupted tile slows an ordinary machine. A Demon Engine gains only when all its ground is corrupted. Replaced by 227 | The border is easy to understand, and the gain has to be waited for |
| 91 | Corruption belongs to the ground and is stored as discs, not as tiles | Demolishing and building anew must not clean it. Discs are small in a save and need no second map |
| 92 | It stays while a Demon Engine waits, and recedes only when it starves or is gone | A full conveyor would otherwise clean the ground, and the player would see it come and go |
| 93 | Generators and conveyors are not affected | Halved generators could black out a whole factory, which comes close to stopping it. Corruption never stops anything |
| 94 | The technologies are Containment Order, which is Broken Seals since 228, and Rationing. Long Vigil is for generators only | Each has one clear effect |
| 95 | Save version 4 adds the list of corruption, empty in older saves | Older versions of the game cannot read what a Demon Engine holds |
| 96 | The browser test of a whole game runs in three parts, the third from `save-v3.json` | As in #82: it is the exit criterion itself |
| 97 | The stage demands are those of the approved design | The scripted player needs about 14 minutes for each of the three new stages, the test player that only follows the guide 17, 22 and 32 |
| 98 | A list of technologies too long for the screen scrolls | Ten do not fit at 1024 x 768 with the largest text |

## 2026-12-28: Milestone 9

| # | Choice | Reason |
|---|---|---|
| 99 | One new planet with a complete loop, before the exit criterion of Milestone 6 is met (owner) | As in #73. Several planets would each have been thin |
| 100 | The planets are called Cinder and Rime | They needed names to be told apart in the interface |
| 101 | A Barge Pad costs 100 steel, 50 cogs and 50 relays, a Heater 20 iron and 10 copper plates. Keys C, H, and M for the other planet | The design left it open. A pad is a large step, a Heater must be affordable on Rime |
| 102 | A pad on Cinder has a port for fuel alone | The test player that only follows the guide got stuck: with mixed ports, surplus Refined Essence travelled as cargo, piled up on Rime and blocked the route for good. Refined Essence must still be able to travel, for Maws on Rime |
| 103 | The landing is refused unless the starting stock of a new game would remain | The invariant that there is no dead end holds on both planets |
| 104 | The pad that comes with the landing cannot be demolished | It is the way out of any trouble on Rime |
| 105 | A machine must lie in the square of one Heater as a whole | The same rule as for deposits, and easy to see in the preview |
| 106 | A Heater burns all the time | Otherwise heating would cost nothing while machines wait, and a cold start could not be planned |
| 107 | The cold stops machines, while corruption only slows them. The second part is replaced by 227 | It is what makes Rime different. It cannot lock anyone out: conveyors, power and barges go on |
| 108 | Pads link themselves, the oldest first | Choosing partners needs an interface of its own, and with one other planet it decides little |
| 109 | The simulation has two fixed places for planets, not a list of any length | There are two. A list would be a preparation for something nobody has asked for, see #19 |
| 110 | The renderer and the tools see only the planet in view, through one object | Neither had to learn about planets, and both stay testable with a plain simulation |
| 111 | Save version 5 moves buildings and corruption under `planets.home` | This is the refactoring that #19 expected |
| 112 | The guide no longer reports a blocked conveyor at the Engine while the item behind it arrives another way | The finished factory of Milestone 8 has two such dead ends, which hid all other advice |
| 113 | The guide names the planet of a hint if the other one is in view | A hint about home, read on Rime, sent the player looking in the wrong place |
| 114 | The browser test of a whole game has a fourth part, from `save-v4.json` | As in #82: it is the exit criterion itself |
| 115 | The stage demands are those of the approved design | The scripted player needs about 60 minutes for the three new stages, most of it waiting for Fettered Cores, of which it makes 11 a minute. The test player that only follows the guide takes 28, 11 and 44 |
| 116 | The guide names an item that is stuck for good, and where. Only if the building never takes it and something it needs waits behind | The owner chose this (2026-12-29). One piece of coal on an essence line stopped a whole test game, and the guide spoke of steel. An item that only waits for room is not a jam |
| 117 | One headless test plays the last chapters with a slow hand | With the mouse, coal ran into a line that was only half drawn. The fast script never saw it |

## 2026-12-29: A darker look

| # | Choice | Reason |
|---|---|---|
| 118 | The world is dark and lit by its fires, and every building is redrawn in black iron and rust (owner, after a sample of three) | The mood of the owner's concept images. Only the mood: the hooded figure, the walking giant and cog emblems in them are too close to an existing universe (rule 11) |
| 119 | The light is a small picture, one pixel for eight of the screen, multiplied over the world. No library and no other engine. The reason is replaced by 205 | Phaser can do it already. With a graphics card, a frame takes about 0.2 ms longer |
| 120 | Banks of smoke are part of that picture and not images of their own | As images they took 8 ms of a frame without a graphics card. Such computers still draw more slowly than before |
| 121 | Lights are combined so that they never add up to more than white | Added up, three furnaces side by side turned yellow-green |
| 122 | Browser tests that compare single pixels pause the game first | Ash moves through the picture |

## 2026-12-29: Planets and a start menu

| # | Decision | Reason |
|---|---|---|
| 123 | Every new game has a random round planet with its own kind of ground and ore (owner) | With only the seed changed, the square maps all looked alike |
| 124 | The state says which kind of map it has. Older saves stay square, and that generator gives exactly what it always did | Factories stand on that ground |
| 125 | If lava leaves no place for something that every game needs, the planet is made again with less lava | 9,000 planets were tried, and none failed. Without this, some seas of lava would |
| 126 | On round planets the basic ores take turns instead of being drawn by lot | By lot, a planet could have nearly no coal, and then no room for the Maws that the guide asks for |
| 127 | The menu comes before there is a game, and the way back to it restarts the page | Nothing runs, sounds or saves behind it. Decision 49 stays true |
| 128 | When another game starts, the last autosave of each earlier one moves to a slot of its own, for five games. A game in which nothing was built gets none | Before, a new game overwrote the old one within three minutes. One slot would not do: two new games in a row would overwrite a long one |
| 129 | The globe shows ground and lava, but no ore | Finding it is part of the game |
| 130 | Tests with fixed places play on the old square map, which they store as a save before the page opens | The game needs no hidden way in for tests |

## 2026-12-29: Globe and fog of war

| # | Decision | Reason |
|---|---|---|
| 131 | The planet is a globe from afar, and the factory stays flat (owner). Replaced by 207, and since then true of older games only | A grid of squares does not fit on a ball, and conveyors need the grid |
| 132 | The globe is a shader of about a hundred lines, not a 3D library | One ball needs no library. With a graphics card it keeps up with the screen. Without one, a frame takes about 24 ms at 1920 x 1080, half as long as the ground |
| 133 | Ground has to be uncovered by building, and stays uncovered (owner) | Exploring becomes part of building the factory. There are no units to send |
| 134 | The start uncovers 34 tiles, not the 30 first proposed | On round planets the first ores reach 33.2 tiles from the centre, measured on 250 of them |
| 135 | The hint counts from the edge of the dark, along the way over land | Straight directions ended at the shore of a lava sea on three of twelve planets, and the hint never changed |
| 136 | The fog is part of the small picture of the light | As a layer over the whole screen it seemed to cost much time without a graphics card. This way it costs nothing measurable |
| 137 | Tests with fixed places mark everything as seen in their own save. The scripted player explores like a person | The game needs no switch to turn the fog off |

## 2026-12-29: Painted pictures

| # | Decision | Reason |
|---|---|---|
| 138 | Pictures made by ChatGPT Astra may be used in the game (owner) | The owner likes them better than what the code draws. Before, generated images were reference only |
| 139 | The menu no longer shows the planet as a globe (owner). Its kind of ground and ore are given in words | The painted Engine shows on its own, with the ball in its maw |
| 140 | The originals are not in the repository, only what the game shows | They weigh 12 MB, the results 500 KB. A new pack is turned into game files with one command |
| 141 | That command needs ImageMagick, which is not a package of the project | It is used only when a new pack arrives. Nothing in the game or its tests needs it |
| 142 | About half of all new games are on a green planet, chosen by the planet number (owner) | Planets differ more at a glance, and the same number still always gives a new game the same planet |
| 143 | The look is part of the save, although the number gives it | Otherwise older games would change their look, and so would all others whenever a look is added |
| 144 | Water is lava to the simulation. Only pictures, light and words differ | The maps, the guide and every test of them stay valid |
| 145 | Painted ground is shown at half its size and repeats every eight tiles. Its water is lighter than painted | At full size the sheet would take four times the memory. Water as dark as delivered looked like ground that nobody has seen |

## 2026-12-29: Painted buildings

| # | Decision | Reason |
|---|---|---|
| 146 | Buildings are painted by ChatGPT Astra. This replaces 56 for them | The owner made a pack of them. Items, effects and conveyors stay drawn from shapes |
| 147 | Conveyors, splitters and junctions of the pack are not used | It has one straight conveyor, and the game needs 28 kinds. At 64 pixels the arrows of the splitter cannot be read, and both leave gaps to the conveyors |
| 148 | Frames are made from the painted stills in code, under the names used before | The pack has no movement, and a machine has to show whether it works. The rules for which picture is shown did not change |
| 149 | Small copies of the painted buildings are in the repository, 8 MB. This changes 140 for them | Otherwise nobody without the pack could draw the sheets again |
| 150 | The Infernal Generator has no smoke any more | The painted one has no chimney. Its red core shows that it works |
| 151 | Conveyors are laid in code from parts of the paintings: tread, rail and grain (owner). This adds to 147 | They match the painted machines, join on every side, and need no new pictures |
| 152 | Items, ore, corruption and the ground of Cinder and Rime are painted too. This replaces 56 for them, and adds to 146 | The owner made a second pack. Next to painted machines, the drawn ones looked like another game |
| 153 | Ore is one field across all tiles of a deposit, cut off exactly at its border | Whole clusters on each tile showed the grid. A softer edge would hide where an Extractor finds ore |
| 154 | Colours of some items are changed on the way: iron paler, steel bluer, the light of Refined Essence pale green. Snow is darker and rock lighter than painted | At 24 pixels, coal, iron and steel were alike. Snow as bright as painted would outshine every fire |

## 2026-12-29: The manual

| # | Decision | Reason |
|---|---|---|
| 155 | A manual in the game explains the loop and every tool (owner). It is not the tutorial of Milestone 10 | It is there to look things up. The line above the build bar still names the next step |
| 156 | It is called the manual | "The guide" is that line above the build bar, in the code and in these documents |
| 157 | It opens in the menu and during a game, where the game goes on behind it | Questions come up while building. The other panels do not stop the game either |
| 158 | It shows everything from the start, with what opens it | The build bar shows every building from the start as well. Hiding them in one place only would be odd |
| 159 | It does not say how much a conveyor carries | That number is in the simulation, not in `src/data`, and a copy in the text could go out of date |
| 160 | Its key in a game is F1 | It is the usual key for help, and most letters have a use |

## 2026-12-29: Advice for a journey

| # | Decision | Reason |
|---|---|---|
| 161 | With every field of Cinder empty from the start, the test player that only follows the guide leaves with the starter kit and some cargo after 3.5 to 4.5 hours of game time, on seven planets | It proves that there is no dead end. It draws no conveyors, which a person has to pay for as well, so this is no measure of how long a person takes |
| 162 | Where ore runs out, the guide keeps the price of an Extractor until something makes what it costs | Without that, the test player spent its last stone in the tenth minute and had to demolish something |
| 163 | After stage 6 the guide says that the Engine takes parts it no longer needs | The Engine competes with the Gate. Before the guide said so, building it up took the test player up to three hours |
| 164 | The manual in the menu tells of a journey, although new games there are still linked until the departure is complete | New games will be journeys. The manual inside a game always follows the rules of that game |
| 165 | The question before the overload stands on its button, and adds "Click again to overload the Engine" | The other questions are a few words. This one is three sentences, and nothing else says what answers it |

## 2026-12-29: From one planet to the next

| # | Decision | Reason |
|---|---|---|
| 166 | New games are journeys. This ends what 164 describes | The departure is complete, so the manual in the menu and the game agree |
| 167 | Each game has one save from before its last departure, and no game replaces that of another. There is no limit on their number | The choice to leave can be undone by loading, whatever else is played in between. A limit would break that without a word. Such a save is small, and a game takes long to get there |
| 168 | If that save fails, the overload is held and the player asked once more: the save failed, and this departure cannot be undone. The next confirmation tries to save again and goes ahead either way. Without storage, or in a second tab, one question is enough | The step cannot be undone, so nobody takes it without knowing. With a full storage, Cinder would otherwise be a dead end. Without storage, a standing notice has said so from the start |
| 169 | The page starts again on the next planet, with its state in `history.state` | The renderer never has to swap a planet, and it works where nothing can be stored |
| 170 | During the farewell there are no controls, and it cannot be skipped | Nothing would do anything any more. It lasts 9 seconds, once for each planet |
| 171 | A question on a button takes no answer for half a second | The second click of a double click answered it, unread |

## 2026-12-29: The first departure

What is built is in `GAME_DESIGN.md`. The alternatives that were weighed are in the approved design, `superpowers/specs/2026-12-29-planet-journey-design.md`.

| # | Decision | Reason |
|---|---|---|
| 172 | The game becomes a journey: strip a planet, corrupt it, feed the Engine, leave through a Demon Gate, and the Engine explodes the planet (owner) | It gives the game a rhythm: arrive, grow, use up, leave. Before, nothing was ever used up or left behind |
| 173 | Knowledge and cargo travel along, everything else is lost with the planet (owner) | The next planet starts faster than the last, and packing becomes a task |
| 174 | The present game is spread over several planets, instead of getting a new ending or a mode of its own (owner) | The idea is seen after 6 stages, not after 15 |
| 175 | It is built in slices. New games end with stage 12 on the second planet until Rime is the third | Each slice is played before the next is designed in detail |
| 176 | Ore runs out in a journey. This replaces 15 there | It drives the player outwards, and in the end off the planet |
| 177 | An empty field still gives a tenth, rounded up. In a journey, this and the starter kit take the place of the invariant behind 10 and 103, that Core stock plus buildings never falls | Leaving writes off a whole factory, so that sum has to fall. What has to hold is that there is no dead end: slow is always possible, stuck never |
| 178 | The Engine corrupts its planet, and the Gate stands only on corrupted ground | On the first planet, corruption only slows machines. This way the player also needs it, once, on every planet but the last |
| 179 | The Gate is paid by conveyor, not from the Core | It is the last thing asked of the factory on a planet, like a stage of the Engine |
| 180 | The next planet takes the place of the last one in the state. The two fixed places of 109 stay in the code, but its reason is gone: the owner has now asked for more planets. So 19 no longer speaks against them. The rest of it stands | There is still one Engine that is fed, so the renderer, the tools and the guide keep their view of "home" |
| 181 | Saves from before keep their old rules, all 15 stages and Rime | Nobody loses a game. The price is two sets of rules in the code and in the tests, until the owner ends the old one |
| 182 | Barge Pad, Heater, Deeper Holds and Banked Embers are not offered in a journey | They would do nothing there, see rule 9. The technologies cost 4 Insight and the missing stages give 4, so everything can still be bought |
| 183 | At the end of the countdown every command is refused, also research | There are two ways to the next planet, the tick and the new page. They must give the same state |
| 184 | No value was changed after the scripted player needed 55 to 68 minutes for Cinder, at the lower edge of the 60 to 100 that were aimed at | The script knows the map and makes no mistakes. The range was a first guess, and the owner's own game should decide |
| 185 | Whoever loads a save of another planet keeps the last save of the one that is left: of every planet reached since, and of an earlier one that was played again. The game stays the same one. There is no limit on their number | Three autosaves of one planet would otherwise erase the other. A place among the five for other games would cost one of those. As with 167, each takes a whole departure |
| 186 | Every save can be deleted, also autosaves and those that cannot be opened. The button asks once, and there is no undo | The owner wanted it. Some lists of saves have no limit, so only the player can shorten them |
| 187 | The game screen follows the owner's second UI pack: tools with pictures, signs in the top bar, and the Demonsmith beside the build bar. Its build menu on the left and its categories "Defense" and "Special" were left out | The menu would list the same tools twice and cover the map, and the game has nothing for those categories |
| 188 | The Demonsmith was taken as painted, though a hooded figure with a mask and tubes is not far from what rule 11 forbids | The owner decided it, knowing the risk. He carries none of its symbols. Other pictures of him in the pack, with a red robe and a cog staff, are closer and were not used |
| 189 | Every system has each of the six kinds of planet once, instead of kinds by chance | Every game offers every choice, and none can lack crystal or graves |
| 190 | The stages follow the journey and not the planet | Any planet can then be the first or the second. This replaces the names Cinder and Barrow of 180 as fixed places; both are names among others now |
| 191 | The state holds the whole system, not only its number | A later change of names or kinds would otherwise change games that are being played |
| 192 | At the end of the countdown the simulation waits for a command, and its tick does not go on | The choice is the player's, may take days, and has to be repeatable like any other command |
| 193 | Old corruption is told from other corruption by its middle, which no building can have | It needs no new field in the state, and the Demon Engine that stands nearest cannot take it over |
| 194 | The planets of the map are drawn by the shader of the globe from their real maps | A painted planet could not show the ground that waits there. It takes about as long as making the maps |
| 195 | On the second planet nothing is said about a further departure, because there is none until slice 3 | A button that does nothing is against rule 9 |

## 2026-12-30: The Research Lab

| # | Decision | Reason |
|---|---|---|
| 196 | Technologies are found out in a Research Lab that uses up records, and stand in a tree (owner). This replaces 9 and the part of 64 and 65 about Insight. Stages still open all that is needed | Research becomes a chain of its own that competes with the Engine for ore. Insight was a shop: nothing had to be built for it |
| 197 | One technology at a time, for all Labs on all planets | One decision that is easy to see. More Labs make it faster, not different |
| 198 | The Lab is not a machine in the code, but a building of its own with `lab` values | A machine turns inputs into items by a recipe. A Lab makes none, and what it takes depends on the choice |
| 199 | A set in work counts for the technology it was begun for, and Labs never begin more sets than are left | Records are never used for nothing, whenever the player changes the choice |
| 200 | Each Insight that was left is worth 40 sets without records, whatever records they would be | What was earned stays worth something. The technologies cost 1 or 2 Insight and now 30 to 80 sets |
| 201 | The three technologies for ore and the Gate are for journeys only. This ends the part of 182 that everything can be bought in the end | In a linked game they would do nothing, see rule 9 |
| 202 | The guide suggests a Lab once, after everything else, and never a technology | None is needed. Said earlier, it hid that an ore field was exhausted |
| 203 | Where ore runs out and every generator has gone out, the guide asks for more coal, and for no Demon Engine | Without technologies, the test player sat in the dark on a Burial planet: the coal it was told to bring was too little, and a Maw costs what only a factory with power makes |
| 204 | The test player does no research any more, and its limit rose from 90,000 to 130,000 steps. No number of the game was changed for it | It has to prove that no stage needs research. It bought everything before, so it now takes longer: 294 instead of 249 minutes for all 15 stages of the same game |

## 2026-12-30: Our own renderer, and the planet as a ball

The alternatives that were weighed are in the approved design, `superpowers/specs/2026-12-30-planet-as-a-ball-design.md`.

| # | Decision | Reason |
|---|---|---|
| 205 | The game draws itself with WebGL 2, without Phaser (owner). This replaces 1, 30 and the reason of 119. The light itself stays as 119 says | Phaser cannot bend its pictures over a ball. Inside it, all of the drawing would have been ours anyway. How it works is in `ARCHITECTURE.md` |
| 206 | All layers of the ground are drawn in one pass that looks up each pixel. This replaces 59 | Without a graphics card it was faster than the layers of 59 at every zoom. With a rectangle for each tile of the upper layers, drawn as instances, the ground took twice as long as those when zoomed out |
| 207 | The factory will stand on the ball itself, on a belt around it, with a wild cap at each pole (owner). This replaces 131 for all planets on which the Engine lands from now on. Older games stay as 131 says | The owner wants to spin the planet inside the game and to choose where to land. A belt of squares that meets itself has no seam, and all artwork fits |
| 208 | A sharp screen gets all its pixels, also without a graphics card, where a large factory is then very slow | Such a screen without a working graphics card is rare. A limit would be a small change if it turns out to be needed |
| 209 | On a belt, the Engine may land on hidden crystal and mass graves. What lies under it, the Core or the first ores is lost, and a field with less than half left does not count (owner) | A refusal on open ground gave hidden fields away, and finding them is part of the game, as 129 says |
| 210 | On a belt, a place stays allowed even if its first iron line needs more than the 90 conveyors that the starting stock pays (owner) | It is so in about 10 of 160,000 allowed places. The longest way was 261 tiles |
| 211 | On a belt, the guide asks first for what a slow machine waits for, and names no ore that only lies across lava. On flat maps its advice stays as it was | One test game asked for more iron for over an hour while the Gate waited for copper, and took 225 minutes instead of 95. In another, the nearest iron lay on an island, where no conveyor leads |
| 212 | While pointing at a planet, the player learns only whether the Engine can land and which rule speaks against it. Crystal, mass graves, room and old corruption are told once a place is marked | The words would change from tile to tile and give hidden fields away. Ore has to be found (129) |
| 213 | A click on a place where the Engine cannot land leaves the earlier mark, and says so | The player compares places, and a slip of the hand should not lose the one already found. The reason stands beside the words of the mark, so it is clear what "Land here" means |
| 214 | At the end of a planet with a belt, its pieces carry one picture of the ball that was played on, and are not drawn anew | Everything on a piece stays on it, down to light and night, and it costs less than the ball itself, also without a graphics card. What was out of sight is not in the picture, so it is shown as dark rock |
| 215 | Nothing of a new game is stored before the Engine has landed, and after a departure the choice stays open until then | A player who only looks at planets should lose no autosave, and one who closes the page on the landing screen no planet |
| 216 | The star map shows planets with a belt as the landing screen does, without their ore, and the round planet of an older game as before | The disc shows the ground that the player will see. Ore has to be found (129) |
| 217 | On a belt, neither bars nor a single notice cover the Engine in the first view, even if the first ore is then out of view. The departure report may, as one click closes it | The player chose the place, so the ore may be far away, and the build bar would cover the Engine in a small window. The guide says where the ore lies |
| 218 | While the planet cannot be seen, no landing begins | The keys would still mark and land, on a place that nobody saw |
| 219 | On a belt, tools rest when a tile is smaller than 8 pixels or the whole planet is in view | In a window 1080 pixels high, a tile still has 8 pixels then, so with the first half alone a drag would never spin the planet |
| 220 | A fifth reason why the Engine cannot land: too little firm ground, if the Core or the first four ores find no room | The design had four, and none of them was true of such a place. The words name no ore, as 212 asks |
| 221 | Without a graphics card, ground and caps of a ball are drawn from the nearest size of their pictures, and with one from a mix of two | It makes each frame shorter, and nobody can tell the pictures apart. See [ARCHITECTURE.md](ARCHITECTURE.md#the-renderer) |
| 222 | Page Up and Page Down tilt the view | Nothing else used them but panels that scroll, and those keep them while they have the focus |
| 223 | Each amount of lava gets two arrangements of fields and old corruption before there is less of it | With one, 3 of 300 Scarred planets did not reach their share of landing places. With two, all of 1,000 did |
| 224 | If no try gives a planet enough landing places, the best one is used, and nothing fails | The player has chosen that planet from the map and must be able to go there. It has not happened on any planet that was tried |
| 225 | The manual lists the kinds of planet with the numbers of a belt, also in an older game on a round one, and adds what that planet has | The list is there to choose the next planet, and that always has a belt. The header of such a game tells of its own planet |
| 226 | Home leads back to the Engine on a planet with a belt, and the hint line names the key where nothing in view was ever uncovered | A click from afar on dark ground left the player in front of a black screen without a way back. H is taken by a building. The flat maps of older games are small and have an edge |
| 227 | Corruption is good: ordinary machines and Research Labs work 50% faster where all of their ground is corrupted (owner). This replaces 90, and what 107 and 178 say about slowing | The player feeds the Engine, gets a faster factory for it, uses up the planet sooner and moves on. One rule holds for all buildings, as Demon Engines needed all of their ground already |
| 228 | The Ward becomes the Blight Beacon, which spreads corruption 12 tiles from its middle (owner). Its price stays, and that any power is enough. With Broken Seals, once Containment Order, the corruption of Beacons and Demon Engines reaches further. This replaces 86, 87 and 94 | Nobody would keep away what is good. It brings the bonus to distant ore |
| 229 | The building, both technologies and their branch keep their old names in the code and in saves | Another name would need a new version of saves and change nothing for the player |
| 230 | The rules of corruption hold in older games too | The owner asked for other rules, not for a second game. Except for corruption, old games go on exactly as before: with the speed on corrupted ground set to 100 and without Wards, old and new code gave the same |
| 231 | Quiet planets hold 200 for each tile, and on Rich ones the Engine corrupts 2 tiles more with each stage instead of 3 | Old corruption and a slow Engine changed sides, so Quiet needed another advantage and Rich another drawback |
| 232 | What the Engine corrupted never shrinks, even where an older version let it reach further | On a Rich planet the limit after six stages went from 25 to 20 tiles. A factory must not lose ground that the manual calls lasting |
| 233 | The Engine still cannot land within 26 tiles of old corruption | The rule decides how planets are made (ARCHITECTURE.md, Persistence), so the ground below old games would change |
| 234 | The guide tells of corruption once, while that of the Engine grows from 6 to 8 tiles on the first planet | So it takes half a minute, comes when the first corrupted ground shows, and needs nothing in the state |
| 235 | The bonus stays at 50%, although stage 6 comes 35% sooner on Rich planets (owner) | It hardly sets the pace: [without any](ROADMAP.md#corruption-is-good-after-milestone-9-asked-for-by-the-owner), stage 6 still comes 32% sooner there. If the game proves too short, the prices of the stages are the better place to change |
| 236 | Buildings get height on a ball, by a height map over the painted pictures, not by 3D models. They sink while a tool is in hand and from afar. Without a graphics card there are only shadows, and a setting turns the height off. Flat maps stay as they are. This replaces a point of the design of the ball, which ruled out real height | The owner found the buildings flat on the ball, and approved the plan after a trial. [Design](superpowers/specs/2027-01-01-raised-buildings-design.md) |
| 237 | Without a graphics card, or with the setting off, poles and items cast no shadow, unlike other buildings. The design promised one for every raised structure | There can be thousands of items, and every shadow costs time where the processor draws |
| 238 | Up to 1x, slices lie at most one pixel of the screen apart, not two | With two, up to twice as many points shimmered in most moves of the view. The slowest benchmark view still takes 4.9 ms a frame, and the limit is 8 |

## Open questions for the owner

1. **Price and platform** of a paid version, and whether there will be a free web demo.
2. **Licence.** The GitHub repository is public. Without a licence file, others may read the code but have no permission to reuse it. Decide whether that is intended, and whether it should be public if the game will be sold.
3. **The first departure, to be judged by playing.** Measured with the scripted player, on one map each and with one way to play. It has not played stages 8 to 12 of a journey.
   - **Is cargo worth it?** Loading 1,000 items took about 10 minutes and saved 1 to 2 on stage 7. It may pay later. Half of it was crystal, which pays for no building, because the Gate takes whatever arrives.
   - **Is it fair that the Core's stock beyond the starter kit is lost?** When the Gate was built up, the Core held 1,936 iron plates, 3,084 copper plates, 763 cogs, 622 relays and 299 steel. The Core has no output, so none of it can become cargo.
   - **Is the Gate too expensive?** Building it up took 11.5 minutes, longer than stage 5 (7.5) or stage 6 (6.3).
   - **Is a planet without any ore bearable?** The test player gets through a wholly empty Cinder (#161), but carries its items for free. No test shows it for a person who also pays for conveyors.
4. **The Research Lab, to be judged by playing.** Measured with the scripted player, which knows the maps.
   - **Is research worth its price?** A linked game took the script 237 minutes instead of 168 with Insight, and a journey to the end of stage 7 took 88 instead of 80. The script builds one Lab and chooses few technologies.
   - **Is the late game too slow without it?** The test player, which never does any, finished stage 15 of a linked game after 294 minutes instead of 249, and stage 12 on a second planet of the kind Burial, the hardest for it, after 400 instead of 345.
5. **The ball, to be judged by playing.** Measured with the test player that follows the guide, on the ordinary planets of systems 1 to 3. It carries items without conveyors, so it does not feel long ways.
   - **Does the place matter?** Stage 6 was complete after 72 to 79 minutes from the place that the game chooses, and after 74 to 78 from the worst one that was found. On round maps of the same planets it took 79 to 81.
   - **Is there too much crystal?** There are twice as many fields as on a round map, but they lie further apart.
