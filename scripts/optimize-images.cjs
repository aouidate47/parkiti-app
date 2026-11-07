const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..");
const SCAN_DIRS = ["src/assets", "logo", "reservationpngs"];

function findPngs(dir) {
  const absolute = path.join(ROOT, dir);
  if (!fs.existsSync(absolute)) return [];

  return fs
    .readdirSync(absolute, { withFileTypes: true })
    .flatMap((entry) => {
      const rel = path.join(dir, entry.name);
      return entry.isDirectory() ? findPngs(rel) : /\.png$/i.test(entry.name) ? [rel] : [];
    });
}

async function run() {
  const images = SCAN_DIRS.flatMap(findPngs);

  if (images.length === 0) {
    console.log("No PNG files found to convert.");
    return;
  }

  let before = 0;
  let after = 0;

  for (const rel of images) {
    const input = path.join(ROOT, rel);
    const output = input.replace(/\.png$/i, ".webp");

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
