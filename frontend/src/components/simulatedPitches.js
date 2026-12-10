import { pitchColor } from "./shared.jsx";

// Illustrative parameters. These pitches have no player, game, or league identifiers.
const release = [-0.42, 16.8, 1.78];
const frontOfPlate = 0.432;
const samples = 40;

function makeExample(id, name, duration, endX, endZ, acceleration) {
  const destination = [endX, frontOfPlate, endZ];
  const velocity = release.map((value, i) => (destination[i] - value) / duration - 0.5 * acceleration[i] * duration);
  const points = Array.from({ length: samples + 1 }, (_, index) => {
    const t = duration * index / samples;
    const [x_m, y_m, z_m] = release.map((value, i) => value + velocity[i] * t + 0.5 * acceleration[i] * t * t);
    return { time_s: t, x_m, y_m, z_m };
  });
  return { id, name, color: pitchColor(id), duration, plane: frontOfPlate, velocity, acceleration, zone: [0.48, 1.05], points };
}

export const simulatedPitches = [
  makeExample("FF", "포심 패스트볼", 0.41, 0.05, 0.94, [1.3, 7, -3.2]),
  makeExample("SL", "슬라이더", 0.46, -0.37, 0.59, [-8, 6.4, -7.8]),
  makeExample("CU", "커브", 0.52, -0.15, 0.42, [-2, 5.8, -15]),
  makeExample("CH", "체인지업", 0.49, 0.34, 0.56, [7.5, 6.2, -8.3]),
];
