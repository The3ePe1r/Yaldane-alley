# Yaldane 3D consolidation review

The first draft targets main at baseline `10ab9612`. The second draft targets the first integration branch. Keep both drafts out of production. The 2D project and the isolated 3D prototype remain unchanged.

| Source | Selected behavior | Destination commit |
|---|---|---|
| Yaldane-alley 8ee0c4b5 | Dedicated PWA install prompt | 873001e |
| Existing root ride controller | Monotonic travel time during riding only | a0db92b |
| yalda-room e09a11f6 and b4e49985 | Smaller cinema adapted to 6 + 6 + 5 seats, sign and taxi destination | 4d7cef6, ce3c481 |
| yalda-room b4e49985 | Tehran daylight and shadows | adfd6da |
| yalda-room 73fba489 and 729f93d8 | Home studio, 18 furniture types | f061141 |
| Root regression fixes | Retired item imports, visits and cinema polling | 4f17c41, 247888e |
| yalda-room b992e455 | Anar, library, 16 themes, classic wardrobe, home sofas, snowman, paired actions, photos, mayor revisions and remote interpolation | eeadbec |
| yalda-room a5554693 | Observer and follow modes | 06f5526 |
| yalda-room e09a11f6 and ce75e8f9 | Layered outfits, local slots, preview bounds and classic models | de41a0d |

## Release gate

Use Node 24 in a fresh checkout. Run `npm ci`, `npm test`, `node build-live.js` and `node scripts/check-client-modules.mjs`. The last check is required for the second draft. Repeat installation, tests and build separately inside prototype.

The second draft is source-only pending approval for the browser asset list. A clean dist lacks appearance, community, community-building, home-themes, library-books, mayor, pair-actions, photo-orbit and remote-motion. The local fixture server exposes these files. Browser checks with synthetic account data supplied them directly from source. Never publish this incomplete dist.

Validate real video, frame pacing, simultaneous mobile and desktop clients, voice, storage and existing saves before release. No production writes were used for testing. HTTP presence stays in place. WebSockets, alternative video providers, account recovery, four districts, alternate visit authorization and legacy hand items stay outside this migration.

## Recovery

Before merging, discard the proposed changes by leaving the drafts unmerged. After any separately authorized merge, revert the corresponding PR on a new branch and rerun both suites. Revert the dependent draft first. Preserve all source branches. The previous stable tree still packages the retired smoking item and is unsuitable as a direct rollback target.
