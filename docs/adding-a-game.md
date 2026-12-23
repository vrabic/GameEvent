# Adding a game

The platform (`server/`, `src/platform/`, `public/app.js`) owns rooms, codes,
nicknames, colours, reconnecting, the host's choices, the clock and the final
ranking. A game owns its rules and its screen. Plain ES modules, no build step.

A game with the id `my-game` consists of

| File | What |
| --- | --- |
| `src/games/my-game/game.js` | the server half, a class |
| `public/games/my-game/view.js` | the browser half, exports `view` |
| `public/games/my-game/cover.jpg` | a picture from the game, 960 × 600, under 100 KB, for the host's choice and the preview |
| one import and one line in `src/games/index.js` | registers it |

Everything else can live in those two folders. Browser code cannot import from
`src/`. Rules that both halves need go in `public/games/my-game/`, and the
server half imports them from there (`../../../public/games/my-game/rules.js`). Tests go in `test/my-game*.test.js` and run with `npm test`.
Code in `src/` must not use Node-only modules, because the offline preview runs
it in the browser.

## Server half

```js
export class MyGame {
  static id = 'my-game';          // same as both folder names
  static title = 'My Game';
  static minPlayers = 2;
  static bots = false;            // true if the game can steer bots itself
  static defaults = { rounds: 5 };
  static cleanOptions(options) {} // returns valid options, whatever comes in

  stepMs = 50;                    // step() is called at this rate, per game

  constructor({ players, isHost, contests, options, broadcast, sendTo, finish }) {}
  step() {}
  onInput(playerId, input) {}
  onPlayerConnected(playerId) {}
  onPlayerRemoved(playerId) {}
}
```

One instance is one match, from "Start" to the final ranking.

- `players()` returns who is present right now, as `{ id, name, color, bot }`.
  Call it at the start of each round, so late joiners get in. `bot` seats have
  no person behind them; they are only listed if `static bots` is true.
  `teams` holds what a person picked in the lobby, such as `{ place: 1 }`, an
  index into the names below. It is `{}` for bots and people who picked nothing.
- `contests()` returns the team rankings that are switched on and public, as
  `[{ id: 'place', teams: ['North', 'South'] }]`, for games in which these teams
  play against each other. The private men/women choice is never in here.
- `isHost(playerId)` tells whether this player leads the room right now. The view
  finds the same in `room.host`.
- `broadcast(message)` sends an object to everyone in the room.
- `sendTo(playerId, message)` sends to one person. Use it for anything that
  others must not see, such as the word in a drawing game: whatever is
  broadcast can be read in the browser's developer tools.
- `finish(standings)` ends the match. Pass `[{ id, score }]`, best first,
  higher is better. People who share a place, such as a team, get the same
  score; the room turns places into points for the ranking of the evening. List
  everyone who played, also people whose connection is down at that moment.
- `onInput` gets what the view sent, unchecked: validate every field.
- `onPlayerConnected` is called when somebody joins late, or comes back after a
  reload. Send that person the complete state with `sendTo`. It is not called
  for those present at the start, so broadcast the first state from the
  constructor.
- `onPlayerRemoved` is called when somebody left for good, 45 seconds after a
  lost connection.

- `onScreenConnected(screenId)` is optional. A big screen, such as a projector,
  is open at the start or joins while the match runs: send it the complete public state with `sendTo`,
  never a secret. The id is not a player. `broadcast` reaches screens as well.
  Without this method the big screen shows the players and the ranking instead.

There is no snapshot method: the game decides what to send and when. Send large
things such as a map once, and only changes per step. Connections keep messages
in order and lose none. The server runs behind a home connection, so aim for
well under 1 KB per step.

Messages are plain JSON objects. The room adds `t: 'game'`, so use another key,
such as `k`, for your own message type. A connection that sends more than 60
messages a second is closed, so send inputs when they change, not every frame.

## Browser half

```js
export const view = {
  about: 'One or two sentences for the lobby.',
  scoring: 'One line shown with the final ranking.',
  options: [{ key: 'rounds', label: 'Rounds', values: [3, 5, 10] }],
  createView({ root, me, room, send }) {
    return { onMessage(message) {}, onRoom(room) {}, destroy() {} };
  },
};
```

- `root` is an empty element that fills the window below a slim bar with the
  game's title, "Leave", the emoji button and, for the host, "End match". The
  platform puts nothing on top of `root` until somebody opens the emojis. Put your styles in a
  `<style>` inside it, or build them on the variables in `public/style.css`.
- `me` is the player's id, or `null` on a big screen: then show the whole field,
  no controls and no "you". `room.players` has everyone with `id`, `name`,
  `color` (an index for `colorOf` in `public/palette.js`), `bot` and `online`.
- `send(input)` reaches `onInput`. `onMessage` gets every message of the game.
- `destroy` must remove timers, animation frames and listeners on `window`.
- Names come from other people: use `textContent`, never `innerHTML`.

The app is in English. Games should work for about 20 people at once, with
keyboard and touch.

The look is modern: dark ground, glass panels, light and depth, built on the
variables in `public/style.css`, in Albert Sans 400 and 600. The retro part is
how a game plays.
