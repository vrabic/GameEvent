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
`npm run preview` builds a version without a server, with bots as opponents
(`npm run preview -- comet-run` for a single game).

## Quiz questions

Team Quiz takes its questions from the team first, then from the
[Open Trivia Database](https://opentdb.com) (CC BY-SA 4.0), and from a small
built-in set when that cannot be reached.

People hand in their own questions at `/questions.html#<key>`. The server prints
the whole link when it starts; only people who have it can add questions.

| Variable | What | Default |
| --- | --- | --- |
| `DATA_DIR` | folder for the questions and the key, keep it across updates | `data` |
| `QUIZ_KEY` | your own key, at least 12 characters | made up once and kept |
| `PUBLIC_URL` | address people open, for the links in the log | `http://localhost:PORT` |
| `TRIVIA` | `off` to never contact the Open Trivia Database | on |

## Map data

The map of Atlas Astray is made from [Natural Earth](https://www.naturalearthdata.com)
(public domain) and part of this repository, so playing needs no map service.
`node scripts/build-atlas-map.js` makes it anew.

## Hosting

Every change on `main` that passes the tests is published as the container image
`ghcr.io/vrabic/gameevent:latest`. Set `PUBLIC_URL` in `docker-compose.yml`, then:

```sh
docker compose up -d
docker compose logs     # shows the link for handing in quiz questions
docker compose pull && docker compose up -d     # update, ends running games
```

The portal then answers on port 8480. Put a reverse proxy with HTTPS in front of
it that passes WebSockets on (`Upgrade` and `Connection` headers). The questions
and the key are in the volume `data`.

Running it on a Synology, step by step in German: [docs/synology.md](docs/synology.md).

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
forgets their rankings. Only quiz questions are kept on disk.
