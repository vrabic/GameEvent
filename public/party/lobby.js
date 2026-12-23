// What the party adds to the page around the games: player cards, avatar
// picker, overall ranking, winner of the evening, reactions, big screen link.
import { offline } from '../net.js';
import { AVATARS, createAvatarPicker } from './avatars.js';
import { createPlayerWall } from './players.js';
import { HOW_POINTS_WORK, finaleView, rankingList } from './ranking.js';
import { createContestSetup, createTeamChoice, teamRanking } from './teams.js';
import { createReactionBar, createReactionLayer } from './reactions.js';

const $ = (id) => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** me: () => id of this player. avatar: { get, set }, remembers the choice on this device. */
export function createParty({ colorOf, send, me, avatar, device, onSecondClick }) {
  let room = null;
  let drawn = ''; // what #evening shows, to redraw it only on a change
  let finaleShown = false;

  const wall = createPlayerWall({ colorOf });
  $('wall').append(wall.root);

  const picker = createAvatarPicker({
    value: null,
    color: colorOf(0),
    onPick(index) { avatar.set(String(index)); send({ t: 'avatar', avatar: index }); },
  });
  $('avatar').append(picker.root);

  let teams = {}; // this player's own choices, contest id => index
  let teamsDrawn = '';
  const choice = createTeamChoice({
    onChoose(contest, team) {
      if (contest.id === 'place') device.set('place', contest.teams[team] ?? '');
      send({ t: 'team', contest: contest.id, team });
    },
  });
  $('team-choice').append(choice.root);
  const setup = createContestSetup({
    onChange(contest, settings) {
      if (contest.id === 'place' && settings.teams) device.set('places', settings.teams.join(', '));
      send({ t: 'contest', contest: contest.id, ...settings });
    },
    remembered: () => device.get('places') ?? '',
  });
  $('contests').append(setup.root);

  function drawTeams() {
    const active = room.contests.filter((c) => c.on);
    $('team-choice').hidden = !active.length;
    choice.update(active, teams);
    $('contests').hidden = room.host !== me();
    setup.update(room.contests);
    const scored = active.filter((c) => c.standings.length);
    const key = JSON.stringify([scored, teams]);
    if (key === teamsDrawn) return;
    teamsDrawn = key;
    $('team-rankings').hidden = !scored.length;
    $('team-rankings').replaceChildren(...scored.map((c) => {
      const box = el('section');
      box.append(el('h2', '', c.title), teamRanking(c, teams[c.id]));
      return box;
    }));
  }

  // Somebody who comes back another day finds their location already picked.
  let offered = false;
  function offerPlace() {
    const place = room.contests.find((c) => c.id === 'place');
    const index = place.teams.indexOf(device.get('place'));
    if (offered || !place.on) return;
    offered = true;
    if (index >= 0 && !('place' in teams)) send({ t: 'team', contest: 'place', team: index });
  }

  const floats = createReactionLayer({ colorOf });
  const bar = createReactionBar({ onReact: (reaction) => send({ t: 'react', reaction }) });
  bar.root.hidden = true;
  document.body.append(floats.root, bar.root);

  const button = (text, act) => {
    const node = el('button', 'pt-button', text);
    node.type = 'button';
    node.addEventListener('click', act);
    return node;
  };

  function drawEvening() {
    const { matches, ranking } = room.evening;
    const isHost = room.host === me();
    const best = room.contests.filter((c) => c.on && c.standings.length);
    const key = JSON.stringify([room.evening, room.finale && best, room.finale, isHost, me()]);
    if (key === drawn) return;
    const opens = room.finale && !finaleShown;
    finaleShown = room.finale;
    drawn = key;
    const box = $('evening');
    box.hidden = !matches || !ranking.length;
    if (box.hidden) return box.replaceChildren();
    const actions = el('div', 'pt-actions');
    if (room.finale) {
      box.replaceChildren(finaleView(ranking, { colorOf, me: me(), contests: best }));
      if (isHost) actions.append(button('Back to the ranking', () => send({ t: 'finale', on: false })));
      if (opens) box.scrollIntoView({ block: 'start' });
    } else {
      box.replaceChildren(
        el('h2', '', 'Overall ranking'),
        el('p', '', `After ${matches} ${matches === 1 ? 'match' : 'matches'}. ${HOW_POINTS_WORK}`),
        rankingList(ranking, { colorOf, me: me() }),
      );
      if (isHost) {
        const reset = el('button', 'pt-button', 'Start over at zero');
        reset.type = 'button';
        onSecondClick(reset, 'Delete all points?', () => send({ t: 'reset-ranking' }));
        actions.append(button('Show the winner of the evening', () => send({ t: 'finale', on: true })), reset);
      }
    }
    box.append(actions);
  }

  return {
    /** The avatar chosen on this device, or undefined to get a free one. */
    avatar() {
      const saved = Number.parseInt(avatar.get(), 10);
      return AVATARS[saved] ? saved : undefined;
    },
    showReaction(from, reaction) {
      floats.show(room?.players.find((p) => p.id === from), reaction);
    },
    setTeams(next) {
      teams = next;
      if (room && !room.playing) drawTeams();
    },
    /** next: the room as the server sent it, or null after leaving. */
    update(next) {
      room = next;
      bar.root.hidden = !room;
      // In a match the button sits in the bar at the top, where no game has controls.
      const place = room?.playing ? document.querySelector('#match header') : document.body;
      if (bar.root.parentNode !== place) { bar.close(); place.append(bar.root); }
      if (!room) { teams = {}; offered = false; drawn = ''; finaleShown = false; bar.close(); return; }
      if (room.playing) return;
      const game = room.games.find((g) => g.id === room.game);
      wall.update(room.players.filter((p) => game.bots || !p.bot), { me: me(), host: room.host, contests: room.contests.filter((c) => c.on) });
      const self = room.players.find((p) => p.id === me());
      if (self) picker.set(self.avatar, colorOf(self.color));
      $('big-screen').hidden = offline;
      $('big-screen').href = `./screen.html#${room.code}`;
      drawEvening();
      drawTeams();
      offerPlace();
    },
  };
}
