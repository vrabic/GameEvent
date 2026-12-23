import { createCometRunView } from './comet-run/view.js';

/**
 * The browser half of every game, by the same id as in src/games/index.js:
 *   about     one or two sentences for the lobby
 *   options   choices for the host: [{ key, label, values }]
 *   scoring   one line shown with the final result
 *   createView({ root, me, room, send }) => { onMessage(message), onRoom(room), destroy() }
 * root is an empty full-window element, me the player's id, room the latest
 * room state (players with id, name, color, bot, online), and send(input)
 * reaches the game's onInput. The view exists only while a match runs.
 */
export const views = new Map([
  ['comet-run', {
    about: 'Steer your comet and leave a trail of light. Hit a trail or the wall and you are out. The last comet flying wins the round.',
    options: [{ key: 'rounds', label: 'Rounds', values: [3, 5, 10] }],
    scoring: 'One point for every comet you outlast, plus two for winning the round.',
    createView: createCometRunView,
  }],
]);
