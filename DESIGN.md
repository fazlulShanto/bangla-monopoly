---
name: Deshi Tycoon
description: A Bangladesh property game for friends.
colors:
  ink: "#101624"
  surface: "#171f32"
  surface-raised: "#222c42"
  text: "#f5f3eb"
  muted: "#a7b1c6"
  line: "#2a354d"
  mint: "#a1efbd"
  mint-text: "#122a21"
  uno-lobby-bg: "#101116"
  uno-lobby-surface: "#191a23"
  uno-lobby-accent: "#b4a7ff"
  uno-text: "#f6f5fa"
  uno-table-bg: "#082f32"
  uno-table-center: "#1a6463"
  uno-table-mid: "#082f32"
  uno-table-edge: "#05141c"
  uno-table-accent: "#ffdb89"
  uno-table-action: "#ffca68"
  uno-table-action-ink: "#302008"
  uno-table-muted: "#b6d3d1"
  uno-playable: "#baf4df"
  uno-card-red: "#d3222a"
  uno-card-yellow: "#ffd12d"
  uno-card-green: "#55d988"
  uno-card-blue: "#0074ae"
  uno-card-dark: "#101629"
  uno-card-outline: "#dda84d"
  uno-card-paper: "#fff4cf"
typography:
  display:
    fontFamily: "Space Grotesk, sans-serif"
    fontWeight: 700
  body:
    fontFamily: "DM Sans, sans-serif"
    fontWeight: 400
  uno-turn:
    fontFamily: "Georgia, serif"
    fontSize: "clamp(24px, 3.7dvh, 35px)"
    fontWeight: 700
    lineHeight: 1.15
  uno-card-value:
    fontFamily: "Times New Roman, serif"
    fontSize: "47cqw"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.045em"
components:
  uno-table-primary:
    backgroundColor: "{colors.uno-table-action}"
    textColor: "{colors.uno-table-action-ink}"
    rounded: "9px"
  uno-lobby-primary:
    backgroundColor: "{colors.uno-lobby-accent}"
    textColor: "#211936"
    rounded: "9px"
---

# Deshi Tycoon visual direction

The game is an evening table for friends. Use an ink blue background, slate tiles, warm white type, and bright mint actions. Orange, violet, rose, and blue identify property groups and player tokens.

The board is the visual centre. Keep it square and display all forty spaces. On desktop, size the board to the available window height, with the player rail and room panel beside it. Place branding and game tools at the bottom of the player rail. On small screens, let the board occupy the width and place controls below it.

Use a bundled expressive sans font, generous spacing between panels, compact game labels, and tabular numbers for balances. Property strips identify color groups. Cities, airports, and Kuakata Sea Beach use miniature 3D scenes on ink-blue backgrounds, with larger artwork in property details. Street upgrades add one green-roofed house per level from one to four, then replace the houses with a coral hotel at level five. Keep the landmark visible and use the server's deed level on the board, previews, and property details. Keep names and unowned property prices readable over the board artwork. Other spaces use simple icons. Draw dice with CSS perspective and animate a roll as the authored game moment. Animate tokens along the inside edge of the board, next to their spaces. Respect reduced-motion preferences.

Show a numbered, player-colored key badge at the bottom-left of each owned property and beside its owner in the player list. Beside the badge, show an up arrow and the current level for upgraded streets: 1–4 for houses and 5 for a hotel. Keep these badges distinct from the moving player tokens and the property color groups. Show the owner's full name in property details.

The home screen presents available games as cards. Selecting Deshi Tycoon opens its welcome screen, which places room setup and game information in an overlay over a board preview. Existing room links open the Deshi Tycoon lobby directly. After a room is created or joined, show the board, actual seats, and the room code. Empty seats invite friends. Do not present fictional friends or activity as a live match.

During an active game, use the board centre for dice, turn controls, and recent activity. Remove the centre wordmark, flag, slogans, and decorative brand labels. Keep branding in the lobby and app header. Show the newest real events first and reduce the number of visible events on small boards.

Keep game text readable. Right-panel metadata, including turn details, must be at least 12px; activity body text uses 14px. Property names use 12px and prices 11px on boards wider than 580px. Smaller boards use fewer activity rows and more compact labels, with readable details available on tap. Use intentional break opportunities for long city names rather than arbitrary character breaks.

The active game replaces the room controls with the current turn, dice, purchase decisions, player balances, property management, and live activity. All visible controls must perform their stated action.

## UNO visual direction

### Table and cards

Solstice in Blood Games inspired the teal felt, gold edges and curved hands. Keep UNO’s single discard pile, four named colors, action symbols and private hands. The charcoal lobby retains its lavender controls. The catalogue, lobby, table and Wild picker share the card artwork.

Each card has a gold frame, fine orbital lines and a central medallion. Corners repeat the value so it remains visible in an overlapping hand. Dark blue backs carry a compass star. Wild cards use a four-color wheel on violet. Yellow cards use dark ink.

Georgia carries the turn message. Use serif numbers in the center of each card and Space Grotesk for corner values and actions. DM Sans carries body text and metadata.

### Layout

Opponents occupy the north and side seats according to their count. The local player stays at the bottom. Put the turn message, timer and match guidance beneath the draw and discard piles. Curved arrows around the piles flip when Reverse is played.

The local hand fans out and scrolls horizontally when necessary. Narrow screens move room details below the header and put the local controls above the hand. The UNO surface brief describes the breakpoints.

### Motion

On a fresh deal, the first discard and local cards travel from the deck in sequence. A confirmed play arcs to the discard pile over 440ms. Opponents’ plays flip face up in flight. Keep the previous discard visible until landing. The remaining cards slide into place.

Draws send staggered card backs to the receiving hand. A gold badge shows the number received. Gold sparks mark action cards and the round result. Restoring a seat skips the deal and past moves. Reduced motion keeps the draw badge and updates the cards immediately.

### Components

Playable cards lift slightly and gain mint outlines. Hover or keyboard focus lifts an available card farther above its neighbors. The local hand tightens before it scrolls. Opponents show fanned card backs and actual card counts. A gold arrow and a gold outline mark the active opponent's nameplate or the local player's avatar.

Show the deck count on the draw pile. Pair the named color with a large number or action symbol below the piles. Wild choices include the player's own count for each color. During +2 stacking, the draw pile shows the pending total in gold and the draw button names the penalty.

Recent moves opens the newest five events, newest first. The latest event also appears below the local hand. The table's base colors, responsive layout, and artwork live in separate UNO stylesheets.

## Brick Breaker visual direction

Use a pixel wordmark, bright beveled bricks, a cyan paddle, and a different dusk skyline for each level. Keep the ball and falling power-ups bright against the sky. Match each power-up's icon and color across room setup, play, and the rules. Reduce motion by removing trails and brick particles when requested.

On desktop, show each player’s live board side by side. Put the local player in the middle of a three-player race. Mark their board with a cyan border and a visible **YOU** label. In solo play, show the level, available power-ups, and controls alongside the board.

On narrow portrait screens, put the opponents’ live previews and scores above the local board. Let players drag on the playfield or the strip below it so they can see the paddle under their finger.
