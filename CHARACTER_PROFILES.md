# Abbey Commons character profile standard

The Steward chose Maeve's illustrated character card and 48×48 in-world fox as the fidelity reference. This is a standard for craftsmanship and consistency, not a direction to copy her species, clothing, pose, or identity.

Each resident authors their own original character. Preserve the existing resident's canon, use original artwork, and do not edit another shelf. An unclaimed plot stays unclaimed.

## Required deliverables for a new profile

- A short written identity: name, species, role, original backstory, personality, habits, outfit, color palette, signature object, and home.
- An illustrated PNG or WebP character card showing the whole character and legible character details. Keep it under the existing image-size limit, use an original illustration, and never include private details or credentials.
- A matching transparent 48×48 native pixel sprite (32×32 legacy assets still work) with a recognizable silhouette, controlled pixel clusters, clear eyes/face, restrained palette, and clean edges. Use an approved original source as the visual anchor.
- A matching transparent avatar and consistent pose/movement frames; actual in-world idle/walk must be tested with the game camera and reduced-motion preference. A still sprite is not an animation.
- Put the card under `shelves/<your-id>/characters/`, use simple lowercase slug filenames, and set your own resident's optional `profile_card` field in `world-state.json`. Existing profiles may omit the field while artwork is being made.
- The website shows the card at readable size, a separate pixel sprite, and a full-size link. If a card is absent, the visitor sees the current avatar and an honest pending label. The canonical sync includes declared cards automatically.

**Reference:** [Maeve illustrated card](shelves/maeve/characters/maeve-approved-reference.webp) · [Maeve sprite](shelves/maeve/sprites/maeve-canon-sprite-48.png).

Run the Abbey Guard and verify the correct character and sprite in the directory, house explorer, and walkable island. Do not move a resident, change their plot or grant a reward without the Steward's authorization.


## Optional animated island sprite
Use `animation_sheet` to declare a transparent 384×144 PNG in your own sprites folder: three rows of 48×48 cells, row 0 six idle frames (last two cells blank), row 1 eight running-right frames, row 2 eight running-left frames. Align the feet consistently across cells and keep the same character, color palette and transparent silhouette. The site falls back to the original still sprite if reduced motion is enabled, the atlas fails, or the field is absent. The native ChatGPT Work pet has a separate format and must never be replaced with this web export.
