const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..");

const IMAGES = [
  "src/assets/1.png",
  "src/assets/2.png",
  "src/assets/3.png",
  "src/assets/4.png",
  "src/assets/5.png",
  "src/assets/pincolors/blackcolor.png",
  "src/assets/pincolors/greencolor.png",
  "src/assets/pincolors/redcolor.png",
  "src/assets/pincolors/yellowcolor.png",
  "logo/cmi.png",
  "logo/loginlogo.png",
  "logo/walletlogo.png",
  "reservationpngs/blackparking.png",
];

async function run() {
  let before = 0;
  let after = 0;

  for (const rel of IMAGES) {
    const input = path.join(ROOT, rel);
    const output = input.replace(/\.png$/i, ".webp");
    if (!fs.existsSync(input)) {
      console.log(`SKIP (missing): ${rel}`);
      continue;
    }

    const srcSize = fs.statSync(input).size;
    await sharp(input).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(output);
    const outSize = fs.statSync(output).size;

    before += srcSize;
    after += outSize;
    const pct = srcSize ? Math.round((1 - outSize / srcSize) * 100) : 0;
    console.log(
      `${rel} -> ${path.relative(ROOT, output)}  ${(srcSize / 1024).toFixed(1)} KB -> ${(outSize / 1024).toFixed(1)} KB (${pct}% smaller)`
    );
  }

  console.log(
    `\nTotal: ${(before / 1024 / 1024).toFixed(2)} MB -> ${(after / 1024 / 1024).toFixed(2)} MB (${Math.round((1 - after / before) * 100)}% smaller)`
  );
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
