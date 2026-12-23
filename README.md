# GameEvent

Party games in the browser for teams in different places. Open the link, pick a
nickname, enter the room code, play. No accounts, nothing to install.

```sh
npm install
npm start        # http://localhost:3000, or set PORT
npm test
```

Needs Node 22 or newer. `npm run dev` restarts the server after changes,
`npm run load-test` fills a room with 20 connections and measures the timing, and
`npm run preview` builds a version without a server, with bots as opponents.

## How it is built

- `server/` serves the page and the WebSocket at `/ws`
- `src/platform/` rooms, joining, reconnecting: the same for every game
- `src/games/<id>/` the rules of one game, running on the server
- `public/` the page, with one folder per game in `public/games/`
- `public/party/` avatars, overall ranking, reactions and the big screen

For a projector or TV, open `/screen.html` and enter the room code, or follow
"Open the big screen" in the lobby. Such a screen watches and takes no seat. The
overall ranking gives 100 points for the first place of a match, 10 for the last
and evenly spread points in between. The
host can add team rankings, such as locations: a team counts with the average
points of its people per match. A room with results stays for three hours
after everybody has left.

[Adding a game](docs/adding-a-game.md) describes what a game has to provide.
Rooms live in memory: restarting the server ends all running games and
forgets their rankings.
