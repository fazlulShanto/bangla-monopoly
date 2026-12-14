# UNO design brief

Route: `/games/uno`. The home game catalogue also uses the UNO card artwork.

The user's latest reference requests a blue card table with opponents around centered piles and an overlapping local hand. This supersedes the earlier rejection of overlap. Keep the existing charcoal welcome and waiting screens. `DESIGN.md` records scoped UNO tokens alongside the unchanged Deshi Tycoon direction.

## Visual choices

- Use the scoped table palette during play. Preserve the lobby's charcoal panels and lavender controls.
- Keep Space Grotesk and DM Sans. Center turn status above the piles. Show direction with curved arrows around the piles, without a visible direction label.
- Give cards vivid faces, white rims, dark inset borders, and light central diamonds. Use four-color diamonds on Wild cards and black backs.
- Arrange up to five opponents around the north and side seats. Rotate side hands toward the center.
- Keep the deck count on the draw pile. Use one row below both piles for the named color and the matching number or action.
- Overlap the local hand without rotating it. Let the hand scroll horizontally when needed and show the swipe hint only when it overflows.
- Open the newest five moves through Recent moves at the table's lower edge. Show the latest move below the hand.

## Responsive layout

The table content allows a 1600px container. The play layout caps at 1440px. Local cards are about 108×159px. The local hand caps at 890px. Overlap increases to fit more cards before the hand scrolls.

At 1050px and narrower, opponent hands shrink and the local hand caps at 780px. At 760px and narrower, the table height ranges from 386px to 490px, opponent avatars hide, and local cards become 86×126px. At 400px and narrower, local cards become 80×118px.

Desktop windows at most 889px tall use a shorter table, smaller opponent cards, 82×120px piles, and 94×138px local cards. Reserve space for the north seat above the turn message.

## Interaction

Mint outlines and a small lift identify playable cards. Hover and keyboard focus lift available cards above their neighbors. Opponents show card counts and at most seven card backs. Only the player's own hand appears as card faces.

A gold arrow points to the current player's mint nameplate or the local avatar. It bobs three times at the start of the turn and stays still with reduced motion. Keep the turn heading above moving cards.

The Wild picker shows the card being played and the number of cards of each color in the local hand. All four choices stay available. Selecting **Say UNO** changes it to **UNO ready** until the player cancels or plays.

A confirmed play sends the card from the local hand or opponent seat into the discard pile over 560ms. The server supplies the actor and play ID; duplicate snapshots and reconnects do not replay old cards. The previous discard remains until landing. Reverse flips the arrows. Reduced-motion mode updates the pile immediately.

Draws send card backs to the recipient in sequence. The receiving seat shows a temporary gold badge with the number of cards drawn. The badge remains available with reduced motion. Only the recipient sees the card faces.

The welcome screen provides create, join, and bot practice controls. The host can enable **Stack +2 cards** at setup or in the waiting room. A pending stack shows the total over the deck and on the draw button. The waiting room shows actual seats, readiness, bot controls, and an invite. During play, the server supplies legal actions. The browser sends play, draw, pass, UNO, and catch commands through the shared room client.

UNO components and CSS live in `apps/web/src/games/uno`. `uno.css` owns lobby styles, `uno-table.css` owns the active table, and `uno-cards.css` owns shared card artwork. Shared preferences, room access, and UI components stay in `apps/web/src`. Preserve keyboard focus and reduced-motion styles.

## Verification history

The integrated browser verified the optional +2 rule in isolated rooms. Red, green and blue +2 cards passed a six-card draw to a bot. The test showed card backs in flight, a +6 badge and the new hand total. A guest saw the host change the rule in the lobby. Chrome verified the final avatar badge, card reveal and subsequent play at 375px, plus heading spacing at 1024×720.

### Earlier table redesign

Typecheck, production build, and all 154 Bun tests pass for this redesign. Chrome checks at 1440×900, 1280×740, and 390×844 confirmed readable seats, center controls, and the local hand. The short-window overlap is resolved. Checks covered mobile hand scrolling, card play, Wild color selection, drawing, Recent moves, and rules. Pass was not checked because the sampled draws were unplayable. The integrated browser was unavailable and was not checked. A natural win, six-human play, and live MongoDB persistence remain unverified in this browser pass.

The card-flight update was observed in Chrome on desktop and mobile, including local and bot plays, an overflowing mobile hand, and a Reverse that flipped the board arrows. Reduced-motion behavior was reviewed in source; browser emulation was unavailable.
