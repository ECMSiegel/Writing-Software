const WA = 16.5; // the S leans at the angle of the W's own right stroke
const legLeft = (y) => 942 - 22 - (y + 755) * 0.271; // the inner edge of the W's right leg, carried down through the foot
const front = (y0, y1) => `${legLeft(y0)},${y0} 2600,${y0} 2600,${y1} ${legLeft(y1)},${y1}`;
module.exports = [
  { id: "10", mode: "S-behind", S: { x: 700, y: 395, lean: WA }, note: "Your 01, redrawn: S tucked behind the W's leg, one hairline" },
  { id: "11", mode: "S-front", S: { x: 700, y: 395, lean: WA }, note: "Same placement, S in front of the leg" },
  { id: "12", mode: "S-behind", S: { x: 740, y: 360, lean: 0 }, note: "Upright S behind the leg (near your large right-hand picture)" },
  { id: "13", mode: "S-behind", S: { x: 498, y: 470, lean: WA }, note: "Your 06 direction: S lower and further under the W" },
  { id: "14", mode: "weave-S-top-front", S: { x: 386, y: 419, lean: WA }, clip: front(-460, 80), note: "Your 09, woven as asked: the S's top comes over the leg, its bowl goes under the W" },
  { id: "15", mode: "weave-S-top-front", S: { x: 535, y: 435, lean: 0 }, clip: front(-460, 80), note: "The same weave with an upright S" },
  { id: "16", mode: "S-front", S: { x: 386, y: 419, lean: WA }, note: "Your 07/08 direction: S wholly in front" },
  { id: "17", mode: "none", S: { x: 917, y: 0, lean: WA }, note: "No crossing: W and a leaning S nested on one baseline" },
  { id: "18", mode: "none", S: { x: 770, y: 395, lean: WA }, note: "No crossing: the S dropped and tucked under the leg" },
  { id: "19", mode: "S-behind", S: { x: 650, y: 280, lean: WA }, note: "Your 01 again with the S riding higher and tucked further in, closer to your drawing" },
];
