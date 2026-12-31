# UNO design brief

Route: `/games/uno`. The home game catalogue also uses the UNO card artwork.

Use the Solstice table in Blood Games as the reference for the felt, card artwork and movement. Keep the charcoal welcome and waiting screens. `DESIGN.md` records the colors and typography.

## Visual choices

- Place up to five opponents around the north and side seats. Rotate side hands toward the center.
- Keep the deck count on the draw pile. Put the turn, timer and matching guidance below the piles. Curved gold arrows show the direction.
- Use `felt.svg` for the table texture and `foil.svg` for the shared gold frame. Keep the card value visible in both corners. Wild cards have a four-color wheel.
- Fan the local hand along the bottom. Tighten the spacing before allowing horizontal scrolling. Show the swipe hint only when the hand overflows.
- Open the newest five moves through Recent moves at the table’s lower edge. Show the latest move below the hand.

## Responsive layout

The table content allows a 1600px container. The play layout caps at 1440px. The local hand caps at 1100px. Desktop card sizes scale with viewport height.

At 920px and narrower, room details move below the header and the local toolbar gets its own row. At 760px and narrower, hide opponent avatars. At 520px and narrower, reserve space for the side seats and let extra actions wrap.

## Interaction

Mint outlines and a small lift identify playable cards. Hover and keyboard focus lift available cards above their neighbors. Opponents show card counts and at most seven card backs. Only the player's own hand appears as card faces.

A gold arrow points to the current player's gold-outlined nameplate or the local avatar. It bobs three times at the start of the turn and stays still with reduced motion. Keep the turn heading above moving cards.

The Wild picker shows the card being played and the number of cards of each color in the local hand. All four choices stay available. Selecting **Say UNO** changes it to **UNO ready** until the player cancels or plays.

A new round deals the discard and local cards 58ms apart. A confirmed play travels to the discard pile over 440ms. An opponent’s card flips face up in flight. The server supplies the actor and play ID. Duplicate snapshots and reconnects skip past moves. The previous discard remains until landing. Reverse flips the arrows. Reduced-motion mode updates the pile immediately.

Draws send card backs to the recipient in sequence. The receiving seat shows a temporary gold badge with the number of cards drawn. The badge remains available with reduced motion. Only the recipient sees the card faces.

The welcome screen provides create, join, and bot practice controls. The host can enable **Stack +2 cards** at setup or in the waiting room. A pending stack shows the total over the deck and on the draw button. The waiting room shows actual seats, readiness, bot controls, and an invite. During play, the server supplies legal actions. The browser sends play, draw, pass, UNO, and catch commands through the shared room client.

UNO components and CSS live in `apps/web/src/games/uno`. `uno.css` owns lobby styles, `uno-table.css` owns the active table, and `uno-cards.css` owns shared card artwork. Shared preferences, room access, and UI components stay in `apps/web/src`. Preserve keyboard focus and reduced-motion styles.

## Verification history

The integrated browser verified the optional +2 rule in isolated rooms. Red, green and blue +2 cards passed a six-card draw to a bot. The test showed card backs in flight, a +6 badge and the new hand total. A guest saw the host change the rule in the lobby. Chrome verified the final avatar badge, card reveal and subsequent play at 375px, plus heading spacing at 1024×720.

### Earlier table redesign

Typecheck, production build, and all 154 Bun tests pass for this redesign. Chrome checks at 1440×900, 1280×740, and 390×844 confirmed readable seats, center controls, and the local hand. The short-window overlap is resolved. Checks covered mobile hand scrolling, card play, Wild color selection, drawing, Recent moves, and rules. Pass was not checked because the sampled draws were unplayable. The integrated browser was unavailable and was not checked. A natural win, six-human play, and live MongoDB persistence remain unverified in this browser pass.

The card-flight update was observed in Chrome on desktop and mobile, including local and bot plays, an overflowing mobile hand, and a Reverse that flipped the board arrows. Reduced-motion behavior was reviewed in source; browser emulation was unavailable.
