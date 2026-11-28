# Guardian of the Grassland: Food Web Rescue Mission

An HTML5 educational game for **Class 11–12 Biology (NCERT, Chapter: Ecosystem)**.
Set 14 · Option 4 (Biology, Game #10: Food Web Rescue Mission) · Candidate: Rohan Pawar

You are the guardian spirit of a grassland. You lift creatures with divine light and offer them to other creatures, and each one answers *"Yes, I eat it"* or *"No, I don't eat that."* You rebuild the food web level by level, recycle dead matter through decomposers, and then test how the ecosystem reacts when a species disappears.

## How to run

No install and no internet needed. **Double-click `index.html`** to open it in any modern browser (Chrome, Edge, Firefox, Safari).
It works on laptops (mouse), tablets and phones (touch).

## Controls

| Action | Mouse | Touch |
|---|---|---|
| Lift a creature | Press and drag | Tap once (it follows your finger) |
| Offer it to another creature | Drop it on the creature | Tap the creature |
| Put it back | Drop on empty ground | Tap empty ground |
| Remove a species (Level 5) | Click any creature or map card | Tap |

Buttons: **How to Play**, **Hint**, **Sound On/Off**, **Restart**. If the player is idle for about 6 seconds, a reminder appears, and it gets more specific each time (goal → circled creature → exact move).

## Levels

| Level | Stage | What the player does | Concept taught in play |
|---|---|---|---|
| 1 · The Producers | Stage 1 | Find who eats the Grass (2 links) | Producers, photosynthesis, primary consumers |
| 2 · The Predators | Stage 1 | Find who hunts whom (3 links) | Lindeman's 10% law, food web (snake at two levels) |
| 3 · The Apex Predator | Stage 1 | Find what the Eagle hunts (2 links) | Apex predator, why food chains are short, upright energy pyramid |
| 4 · The Recyclers | Stage 1 (extra) | Carry 4 pieces of dead matter to the decomposers | Detritus; Fragmentation → Leaching → Catabolism → Humification → Mineralisation; nutrient cycling |
| 5 · Disturbance Event | Stage 2 | Remove a few / many / all of any species, then remove all Snakes and predict | Trophic cascade (top-down), bottom-up collapse |

**Valid links (adjacency array `VALID_EDGES`, food → consumer):** Grass → Grasshopper, Grass → Rabbit, Grasshopper → Frog, Frog → Snake, Rabbit → Snake, Rabbit → Eagle, Snake → Eagle.

**Stage 2 scenario (as in the brief):** remove the Snake → Frog and Rabbit increase → Grass decreases. The Eagle is shown as *unclear* (it loses snakes but gains rabbits), so it is not a required prediction.

**Removing decomposers** gives a slow, bottom-up collapse: dead matter piles up, soil nutrients fall, the grass declines first, then the herbivores, then the frogs and snakes, and finally the eagle.

## Scoring (as specified in the brief)

| Event | Points |
|---|---|
| Correct new feeding link | +10 |
| Reversed arrow (e.g. Rabbit → Grass), with the hint *"Arrows show the direction of energy flow: from food to consumer!"* | −3 |
| No feeding relationship | 0 (counted as an error) |
| Correct Stage 2 prediction | +30 |
| **Maximum** | **100** |

## What's included

- Canvas game loop: `requestAnimationFrame → update(dt) → draw()`, with animated creatures (hopping, slithering, soaring)
- **Food Web Map:** SVG arrows with arrow markers behind clickable HTML organism cards; valid arrows glow green with flowing dots
- **Ecosystem Health meter** (0–100%), soil-nutrient meter and population bars (High / Rising / Normal / Falling / Crash / Unclear)
- **Live Energy Pyramid:** 10,000 → 1,000 → 100 → 10 kJ, with the formula Eₙ = E₁ × (0.1)ⁿ⁻¹
- In-play teaching: energy gained and heat lost at every meal, trophic level and energy shown on hover, speech-bubble feedback, short science notes at the moment each concept appears
- Start screen with How to Play, level intro screens, final Guardian Report
- Responsive layout (desktop, tablet, phone), mouse and touch via Pointer Events, sound effects via the Web Audio API (no files)
- Fully offline: no libraries, no images, no external files

## Code structure

| File | Purpose |
|---|---|
| `index.html` | Page layout: top bar, field canvas, map, monitor, pyramid, overlays |
| `style.css` | Dark field-guide theme, animations, responsive rules |
| `art.js` | Hand-drawn SVG illustrations of each organism (reused on canvas and map) |
| `data.js` | All content: species, valid links, levels, science notes, prediction question |
| `game.js` | Game logic in commented sections: state, teaching (pyramid, reminders), creatures, game loop, input, levels, food-web map, cascade model, prediction, report |

### Cascade model (`simulate` in game.js)
- **Top-down (removing a consumer):** step 1, its prey rise and its predators fall; step 2, each changed species pushes the opposite change onto its own food and the same change onto its predators. A species pushed both ways is marked *unclear* and passes nothing on.
- **Bottom-up (removing decomposers):** decline spreads upward one trophic level at a time, slowly.
- The removal amount (25% / 60% / 100%) scales the size of every change.

## Built with

HTML, CSS and vanilla JavaScript. AI tools were allowed in this test. The code was generated and refined with Claude Code, then reviewed, played and tested in the browser (desktop and phone sizes) before submission.
