const fs = require("node:fs");
const path = require("node:path");

const sampleRate = 22050;
const directory = path.resolve(__dirname, "../apps/web/public/audio");
fs.mkdirSync(directory, { recursive: true });
for (const [name, frequencies, duration] of [
  ["tap", [660], 0.08],
  ["pop", [440, 880], 0.16],
  ["success", [523.25, 659.25, 783.99], 0.42],
]) {
  const samples = Math.ceil(sampleRate * duration);
  const wave = Buffer.alloc(44 + samples * 2);
  wave.write("RIFF", 0);
  wave.writeUInt32LE(36 + samples * 2, 4);
  wave.write("WAVEfmt ", 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(sampleRate, 24);
  wave.writeUInt32LE(sampleRate * 2, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write("data", 36);
  wave.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) {
    const time = index / sampleRate;
    const phase = Math.min(
      frequencies.length - 1,
      Math.floor((time / duration) * frequencies.length),
    );
    const envelope = Math.min(1, time * 120) * Math.pow(1 - time / duration, 2);
    const value =
      Math.sin(2 * Math.PI * frequencies[phase] * time) * envelope * 0.3;
    wave.writeInt16LE(Math.round(value * 32767), 44 + index * 2);
  }
  fs.writeFileSync(path.join(directory, `khel-${name}.wav`), wave);
}
console.log("Generated three local Khel sounds.");
