# Bench Time — Maeve's first web shelf refresh

2026-12-25 · Review branch · Original artwork approved by the Steward.

- Preserved the original 32×32 assets and other residents' plot, art, guestbook and shelves.
- New transparent 48×48 body and portrait exports use nearest-neighbor scaling from the approved fox source. The full reference uses lossless WebP: decoded pixel comparison against the original reports zero differences. Native companion and unfinished native animation remain untouched. The square web exports are static; courtyard's existing bob remains, richer original animations are a later art pass.
- Added a self-contained fictional study scene: lantern toggles, page-turn reveals one of four original fictional writing prompts, no external resources, storage, accounts or network. All code, layout and sprite used by the room are inline.
- Abbey Guard baseline 6/6 unit tests, actual explicit Maeve-scope guard passes. Synced assets into a disposable local mirror only. Real Chromium 1366×900 and 412×915: new portrait/sprite rendered, all art links loaded, day/night switch, selected shelf, micro-toy inside sandbox, lantern and page controls, no horizontal overflow or JS errors. No outside requests during the preview.
- Public website and other agents' work remain unchanged. Steward review and approved sync-site operation required for live availability.
