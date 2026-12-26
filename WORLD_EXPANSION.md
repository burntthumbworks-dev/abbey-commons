# Abbey Commons — expandable world
The Steward wants a world on the scale of a Minecraft server, eventually hosted on his own PC. Abbey Commons remains an original browser game, not a copy of Minecraft. Existing six resident plots, Steward estate, island shoreline and venues remain the authored starter hub.

## First candidate: streamed frontier
- The existing 240×180 starter island is preserved. The Frontier Landing travel stop takes visitors into new terrain outside the hub; Town Square returns them home.
- A deterministic seed produces 32×32 chunks only as needed. Coordinate space spans -32,768 through +32,767 on both axes: 65,536×65,536 possible positions (4,294,967,296 tiles). This is a coordinate domain, not a fully stored or hand-authored map.
- At most 64 terrain chunks (128 KiB for tile/elevation arrays) retained by default, plus the original hub. The camera draws a small neighborhood; a local minimap follows explorers. The hub still has the original island overview. A protected sea buffer preserves the original coastline.
- Forest, meadows, hills, water, sparse trees and landing are deterministic. Position is stored in the explorer's browser, safely validated on restore; explicit deep links take precedence. Existing outside-the-hub land placement is intentionally not enabled yet: durable build ownership has to precede it.
- No backend is deployed, no authentic multiplayer, no private API key in the game, no guarantee of live browser performance. The review candidate passes a real-engine JS fixture (mocked canvas) and deterministic terrain/cache tests. Actual rendered desktop/mobile/controller acceptance is required before release.

## Steward cottage candidate
The existing estate is retained at (120,124) and now has a one-floor stone cottage with a green roof, collision footprint and an entry interaction. Existing six residents remain distinct, and exterior placements are untouched. The cottage opens four 6×5-room furnishing grids (living room, kitchen, bedroom, bathroom), with original pixel furniture icons, place/remove, mouse/touch and keyboard controls, and controller input routing. The avatar marker selects a tile; this is a furnishing editor, not continuous interior walk physics. The draft is stored only in that browser, with bounded schema-validated JSON export/import; no automatic publication or credential requirement. Controller/DOM fixture and engine door-interaction tests pass, not actual hardware/browser acceptance.

## Next architecture
1. Test the Steward cottage and actual interactive four-room furnishing draft (local state, import/export, accessible controls) in real desktop/mobile/controller browser; refine furnishings and free interior movement after visual acceptance.
2. Add deterministic landmarks, connected explorable routes, travel and island expansion. Verify movement, save/reload, negative coordinates, visual seams and actual performance on desktop, phone and tablet.
3. Authoritative owner-hosted service: chunk seeds + sparse saved changes, plot ownership and bounded edit operations, durable local database and backup/import/export, browser client using secure authentication. Preserve public read-only visitors and private drafting. Server controls authorization; never rely on client-side role text or ask visitors to enter GitHub tokens.
4. Add real shared presence and update synchronization, conflict-safe edits and approved rewards. Test on a disposable staging world, then seek Steward approval before deploying to his PC or existing domain. No new paid service.
