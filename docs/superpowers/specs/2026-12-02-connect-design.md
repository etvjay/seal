# Connect spec — landing page hero CTA tests on the page (style reverted)

## Status

The round/weighty style pass (capsules, pills, cards, buttons) was
REVERTED at Jason's request: the sharp Noir look stays. Only the
connection in this spec applies. The earlier connect spec was deleted
by that revert; this file replaces it, connection-only.

## Connection: the hero CTA tests on the page

- The landing page's hero CTA reads "Test it on this page" and
  scrolls to the in-page tester: the test panel on the Verifier
  Space (payload check + flip-one-character test), the verify
  section (`#verify`, the receipt-check commands) on the repo page.
  The secondary link ("See the live receipts") stays as it is.
- History: the CTA previously read "Open Seal Test" and tried to
  open the Seal Test in-app artifact by slug. That tap did nothing:
  the runtime exposes no artifact-to-artifact navigation API and no
  host message for opening another artifact (both artifact builders
  confirmed from the SDK). Jason chose "Test it on this page"
  instead on 2026-12-02; the dead openArtifact wiring was removed
  from both surfaces. No back-link from Seal Test to the landing
  page exists for the same reason, and none is fabricated. Seal
  Test is still opened from the user's artifacts list.

## Mobile menu: solid overlay, not blended

- Bug: on mobile, opening the menu blends it into the page and the
  links are too faint to read.
- Cause: the nav uses `mix-blend-mode: difference`, which blends
  the fullscreen black menu overlay with the page behind it, so on
  light sections the overlay renders light and the white links vanish.
- Fix: when the menu opens, switch the nav to `mix-blend-mode:
  normal` with a solid black background (a `menu-open` class toggled
  in JS alongside the existing `open` class), and make the open menu
  links bold. When closed, the nav keeps its difference blend.

## Surfaces

- `verifier/index.html` (repo) and the Verifier Space (slug `verifier`):
  same CTA, same menu fix, no drift. No style changes on either.
- Seal Test (slug `seal-test`): no change. Its back-link stays
  unbuilt until the runtime offers a navigation mechanism.
