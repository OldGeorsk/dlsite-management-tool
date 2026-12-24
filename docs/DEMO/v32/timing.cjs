const {spring, Easing} = require('remotion');
const frames = Array.from({length: 61}, (_, frame) => {
  const t = frame / 60;
  const soft = Easing.bezier(.42, 0, .22, 1)(t);
  const settle = spring({frame, fps: 60, config: {mass: 1, stiffness: 112, damping: 15}});
  return [soft, .7 * settle + .3 * soft];
});
frames[60] = [1, 1];
console.log(JSON.stringify(frames));
