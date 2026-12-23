// Engine and tyre sounds, made from oscillators and noise, no audio files.

import { isMuted } from '../comet-run/sound.js';

// Speeds at which the gearbox shifts. The pitch climbs within a gear and drops
// at the shift, which is what makes it sound like a car and not like a siren.
const GEARS = [0, 130, 250, 370, 500, 700];
const RIVALS = 3; // the nearest cars that can be heard as well
const HEARING = 520; // table units

/** Revs from 0 (idle) to 1 (about to shift up) at a speed in table units per second. */
export function revsAt(speed) {
  const v = Math.min(Math.abs(speed), GEARS.at(-1) - 1);
  const gear = GEARS.findLastIndex((from) => v >= from);
  const within = (v - GEARS[gear]) / (GEARS[gear + 1] - GEARS[gear]);
  return gear === 0 ? within * 0.9 : 0.35 + gear * 0.04 + within * (0.65 - gear * 0.04);
}

export const pitchAt = (speed) => 58 + revsAt(speed) * 132; // Hz

function createMotor(context, output) {
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 2;
  const volume = context.createGain();
  volume.gain.value = 0;
  const side = context.createStereoPanner();
  // A saw for the growl, a square an octave up for the retro rasp, and a slightly
  // detuned saw so that it is not perfectly clean.
  const voices = [['sawtooth', 1, 0.5], ['square', 2, 0.16], ['sawtooth', 1.012, 0.4]].map(([type, ratio, level]) => {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    const gain = context.createGain();
    gain.gain.value = level;
    oscillator.connect(gain).connect(filter);
    oscillator.start();
    return { oscillator, ratio };
  });
  filter.connect(volume).connect(side).connect(output);
  return {
    set(speed, { gas = true, boost = false, level = 1, pan = 0 }) {
      const now = context.currentTime;
      const pitch = pitchAt(speed) * (boost ? 1.12 : 1);
      for (const { oscillator, ratio } of voices) oscillator.frequency.setTargetAtTime(pitch * ratio, now, 0.035);
      filter.frequency.setTargetAtTime(350 + revsAt(speed) * 1100 + speed * 2 + (gas ? 500 : 0) + (boost ? 900 : 0), now, 0.05);
      volume.gain.setTargetAtTime(level * (gas ? 1 : 0.6) * (0.75 + Math.min(1, speed / 470) * 0.75), now, 0.06);
      side.pan.setTargetAtTime(pan, now, 0.06);
    },
    silence() { volume.gain.setTargetAtTime(0, context.currentTime, 0.05); },
    stop() { for (const { oscillator } of voices) oscillator.stop(); },
  };
}

function createTyres(context, output) {
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1500;
  filter.Q.value = 5;
  const volume = context.createGain();
  volume.gain.value = 0;
  source.connect(filter).connect(volume).connect(output);
  source.start();
  return {
    set: (level) => volume.gain.setTargetAtTime(level, context.currentTime, 0.05),
    stop: () => source.stop(),
  };
}

export function createEngineSound(context = newContext()) {
  if (!context) return { update() {}, silence() {}, destroy() {} };
  const output = context.createGain();
  output.gain.value = 0.13;
  output.connect(context.destination);
  const own = createMotor(context, output);
  const rivals = Array.from({ length: RIVALS }, () => createMotor(context, output));
  const tyres = createTyres(context, output);

  function silence() {
    own.silence();
    for (const motor of rivals) motor.silence();
    tyres.set(0);
  }

  return {
    /** Call regularly. me is the own car, others all other cars, gasBit the key for the gas. */
    update(me, others, gasBit) {
      if (isMuted() || document.hidden || !me || me.gone) return silence();
      if (context.state === 'suspended') context.resume().catch(() => {});
      const speed = Math.hypot(me.vx, me.vy);
      if (me.fall) own.silence();
      else own.set(speed, { gas: Boolean(me.bits & gasBit), boost: me.boost > 0 });
      const sliding = Math.abs(me.vy * Math.cos(me.a) - me.vx * Math.sin(me.a));
      tyres.set(me.fall ? 0 : Math.max(0, Math.min(1, (sliding - 90) / 200)) * 1.4);

      const near = others
        .filter((c) => !c.gone && !c.fall)
        .map((c) => ({ c, d: Math.hypot(c.x - me.x, c.y - me.y) }))
        .filter(({ d }) => d < HEARING)
        .sort((a, b) => a.d - b.d);
      rivals.forEach((motor, i) => {
        if (!near[i]) return motor.silence();
        const { c, d } = near[i];
        motor.set(Math.hypot(c.vx, c.vy) * 1.06, {
          gas: Boolean(c.bits & gasBit), boost: c.boost > 0,
          level: 0.3 * (1 - d / HEARING) ** 2, pan: Math.max(-0.8, Math.min(0.8, (c.x - me.x) / 400)),
        });
      });
    },
    silence,
    destroy() {
      own.stop();
      for (const motor of rivals) motor.stop();
      tyres.stop();
      if (context.close) context.close().catch(() => {});
    },
  };
}

function newContext() {
  try { return new AudioContext(); } catch { return null; } // no audio on this device
}
