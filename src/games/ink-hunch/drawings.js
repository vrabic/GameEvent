// What bots can draw, on the 300 × 200 sheet. Colors and pens are indexes into
// the lists in public/games/ink-hunch/raster.js.
const [BLACK, GREY, , RED, ORANGE, YELLOW, GRASS, GREEN, SKY, BLUE, PINK, BROWN] = Array(12).keys();
const [FINE, MEDIUM, BROAD, HUGE] = Array(4).keys();

const line = (c, w, ...p) => ({ c, w, p });
const fill = (c, x, y) => ({ c, fill: [x, y] });
const box = (c, w, x, y, x2, y2) => line(c, w, x, y, x2, y, x2, y2, x, y2, x, y);
/** Part of an ellipse, from one angle to another, in degrees clockwise from the right. */
function arc(c, w, x, y, rx, ry = rx, from = 0, to = 360) {
  const steps = Math.max(6, Math.ceil(Math.abs(to - from) / 15));
  const p = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    p.push(Math.round(x + rx * Math.cos(a)), Math.round(y + ry * Math.sin(a)));
  }
  return { c, w, p };
}

export const drawings = {
  balloon: [
    arc(BLACK, MEDIUM, 150, 70, 42, 50), fill(RED, 150, 70),
    line(BLACK, MEDIUM, 150, 120, 143, 130, 157, 130, 150, 120),
    line(BLACK, FINE, 150, 130, 158, 145, 144, 160, 153, 175, 148, 192), line(2, BROAD, 130, 50, 134, 42),
  ],
  snowman: [
    arc(BLACK, MEDIUM, 150, 142, 44), arc(BLACK, MEDIUM, 150, 72, 27), line(BLACK, HUGE, 138, 34, 162, 34),
    line(BLACK, BROAD, 122, 46, 178, 46), line(BLACK, BROAD, 140, 66, 140, 66), line(BLACK, BROAD, 160, 66, 160, 66),
    line(ORANGE, BROAD, 150, 76, 172, 80), line(BROWN, MEDIUM, 108, 128, 72, 98), line(BROWN, MEDIUM, 192, 128, 228, 98),
    line(BLACK, BROAD, 150, 118, 150, 118), line(BLACK, BROAD, 150, 138, 150, 138), line(BLACK, BROAD, 150, 158, 150, 158),
  ],
  umbrella: [
    arc(BLACK, MEDIUM, 150, 100, 80, 70, 180, 360), line(BLACK, MEDIUM, 230, 100, 70, 100), fill(BLUE, 150, 60),
    line(BLACK, MEDIUM, 150, 100, 150, 168), arc(BLACK, MEDIUM, 138, 168, 12, 14, 0, 180),
    line(SKY, MEDIUM, 40, 40, 34, 56), line(SKY, MEDIUM, 60, 14, 54, 30), line(SKY, MEDIUM, 250, 40, 244, 56), line(SKY, MEDIUM, 270, 84, 264, 100),
  ],
  ghost: [
    line(BLACK, MEDIUM, 100, 170, 100, 80), arc(BLACK, MEDIUM, 150, 80, 50, 50, 180, 360),
    line(BLACK, MEDIUM, 200, 80, 200, 170, 183, 152, 167, 170, 150, 152, 133, 170, 117, 152, 100, 170),
    arc(BLACK, BROAD, 134, 78, 4), arc(BLACK, BROAD, 166, 78, 4), arc(BLACK, MEDIUM, 150, 108, 10, 14), fill(GREY, 20, 20),
  ],
  ladder: [
    line(BROWN, BROAD, 118, 190, 130, 12), line(BROWN, BROAD, 182, 190, 170, 12), line(BROWN, BROAD, 129, 35, 171, 35),
    line(BROWN, BROAD, 127, 65, 173, 65), line(BROWN, BROAD, 125, 95, 175, 95), line(BROWN, BROAD, 122, 127, 178, 127), line(BROWN, BROAD, 120, 160, 180, 160),
  ],
  cactus: [
    line(GREEN, HUGE, 150, 180, 150, 40), line(GREEN, HUGE, 150, 120, 105, 120, 105, 75), line(GREEN, HUGE, 150, 100, 195, 100, 195, 58),
    line(YELLOW, HUGE, 10, 190, 290, 190), line(BLACK, FINE, 146, 60, 140, 56), line(BLACK, FINE, 154, 80, 160, 76), line(BLACK, FINE, 146, 140, 140, 136),
    arc(ORANGE, MEDIUM, 250, 40, 18), fill(ORANGE, 250, 40),
  ],
  'traffic light': [
    box(BLACK, MEDIUM, 120, 15, 180, 150), arc(BLACK, MEDIUM, 150, 40, 16), arc(BLACK, MEDIUM, 150, 82, 16), arc(BLACK, MEDIUM, 150, 124, 16),
    fill(RED, 150, 40), fill(YELLOW, 150, 82), fill(GRASS, 150, 124), fill(GREY, 125, 20), line(BLACK, BROAD, 150, 152, 150, 195),
  ],
  pizza: [
    line(BLACK, MEDIUM, 150, 185, 80, 45), arc(BLACK, MEDIUM, 150, 45, 70, 25, 180, 360), line(BLACK, MEDIUM, 220, 45, 150, 185),
    arc(BLACK, MEDIUM, 150, 58, 62, 20, 180, 360), fill(BROWN, 150, 29), fill(YELLOW, 150, 100),
    line(RED, HUGE, 130, 70, 130, 70), line(RED, HUGE, 172, 78, 172, 78), line(RED, HUGE, 148, 118, 148, 118), line(GREEN, MEDIUM, 150, 90, 156, 94),
  ],
  boat: [
    line(BLACK, MEDIUM, 70, 130, 230, 130, 200, 165, 100, 165, 70, 130), fill(BROWN, 150, 150), line(BLACK, MEDIUM, 150, 130, 150, 25),
    line(BLACK, MEDIUM, 158, 30, 215, 118, 158, 118, 158, 30), fill(RED, 175, 100), line(BLACK, MEDIUM, 142, 45, 95, 118, 142, 118, 142, 45),
    line(BLUE, HUGE, 0, 180, 299, 180),
  ],
  mushroom: [
    arc(BLACK, MEDIUM, 150, 100, 75, 70, 180, 360), line(BLACK, MEDIUM, 225, 100, 75, 100), fill(RED, 150, 60),
    line(2, HUGE, 120, 70, 120, 70), line(2, HUGE, 165, 55, 165, 55), line(2, BROAD, 195, 82, 195, 82),
    line(BLACK, MEDIUM, 128, 100, 122, 175, 178, 175, 172, 100), line(GRASS, BROAD, 60, 180, 240, 180),
  ],
  'light bulb': [
    arc(BLACK, MEDIUM, 150, 75, 42, 42, 125, 415), line(BLACK, MEDIUM, 126, 109, 132, 130, 168, 130, 174, 109), fill(YELLOW, 150, 60),
    line(GREY, BROAD, 134, 138, 166, 138), line(GREY, BROAD, 136, 150, 164, 150), line(BLACK, BROAD, 145, 160, 155, 160),
    line(ORANGE, MEDIUM, 92, 75, 72, 75), line(ORANGE, MEDIUM, 208, 75, 228, 75), line(ORANGE, MEDIUM, 108, 32, 94, 18), line(ORANGE, MEDIUM, 192, 32, 206, 18),
  ],
  tent: [
    line(BLACK, MEDIUM, 50, 160, 150, 35, 250, 160, 50, 160), fill(ORANGE, 90, 145), line(BLACK, MEDIUM, 150, 70, 122, 160), line(BLACK, MEDIUM, 150, 70, 178, 160),
    fill(BLACK, 150, 140), line(GRASS, BROAD, 10, 168, 290, 168), line(BROWN, BROAD, 272, 164, 272, 120), line(GREEN, HUGE, 262, 112, 282, 112), line(GREEN, HUGE, 272, 96, 272, 96),
  ],
  rocket: [
    line(BLACK, MEDIUM, 125, 140, 125, 65, 150, 20, 175, 65, 175, 140, 125, 140), fill(GREY, 150, 120), arc(BLACK, MEDIUM, 150, 78, 12), fill(SKY, 150, 78),
    line(BLACK, MEDIUM, 125, 105, 98, 150, 125, 138), fill(RED, 116, 130), line(BLACK, MEDIUM, 175, 105, 202, 150, 175, 138), fill(RED, 184, 130),
    line(ORANGE, HUGE, 150, 155, 150, 170), line(YELLOW, BROAD, 150, 152, 150, 185),
  ],
  cherry: [
    arc(BLACK, MEDIUM, 110, 140, 30), fill(RED, 110, 140), arc(BLACK, MEDIUM, 190, 145, 30), fill(RED, 190, 145),
    line(GREEN, MEDIUM, 112, 110, 125, 70, 155, 30), line(GREEN, MEDIUM, 188, 115, 178, 70, 155, 30),
    arc(BLACK, MEDIUM, 190, 32, 32, 12), fill(GRASS, 190, 32), line(2, BROAD, 100, 128, 100, 128), line(2, BROAD, 180, 133, 180, 133),
  ],
  lollipop: [
    line(GREY, BROAD, 150, 110, 150, 195), arc(BLACK, MEDIUM, 150, 65, 48), fill(PINK, 150, 65),
    line(RED, MEDIUM, 150, 65, 160, 60, 162, 74, 146, 80, 134, 66, 144, 46, 168, 46, 182, 66, 172, 92, 146, 98, 120, 84, 116, 56, 134, 32),
  ],
  goldfish: [
    arc(BLACK, MEDIUM, 135, 100, 70, 38), fill(ORANGE, 135, 100), line(BLACK, MEDIUM, 200, 96, 250, 65, 250, 135, 200, 104),
    fill(ORANGE, 235, 100), line(BLACK, BROAD, 95, 90, 95, 90), arc(BLACK, MEDIUM, 88, 104, 34, 30, -40, 40),
    arc(BLUE, MEDIUM, 45, 70, 6), arc(BLUE, MEDIUM, 38, 45, 8), arc(BLUE, MEDIUM, 50, 20, 10),
  ],
};
