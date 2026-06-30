// One-off script to convert the SVG icon to PNG sizes for PWA manifest.
// Run: node scripts/render-pwa-icons.cjs
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const SVG = path.join(__dirname, "..", "public", "icons", "icon.svg");
const OUT = path.join(__dirname, "..", "public", "icons");

const sizes = [
  { name: "icon-192.png", size: 192 },
  { name: "icon-512.png", size: 512 },
  { name: "icon-512-maskable.png", size: 512, maskable: true },
  { name: "apple-touch-icon.png", size: 180 },
  { name: "favicon-32.png", size: 32 },
  { name: "favicon-16.png", size: 16 },
];

(async () => {
  const svg = fs.readFileSync(SVG);
  for (const { name, size, maskable } of sizes) {
    let pipeline = sharp(svg, { density: 384 }).resize(size, size, {
      fit: "contain",
      background: { r: 13, g: 15, b: 20, alpha: 1 },
    });
    if (maskable) {
      // Pad the icon into a 512x512 with the icon at 80% (Android maskable safe zone)
      const inner = Math.round(size * 0.8);
      const offset = Math.round((size - inner) / 2);
      const resized = await sharp(svg, { density: 384 })
        .resize(inner, inner, { fit: "contain", background: { r: 13, g: 15, b: 20, alpha: 1 } })
        .png()
        .toBuffer();
      pipeline = sharp({
        create: {
          width: size,
          height: size,
          channels: 4,
          background: { r: 13, g: 15, b: 20, alpha: 1 },
        },
      })
        .composite([{ input: resized, top: offset, left: offset }]);
    }
    await pipeline.png({ compressionLevel: 9 }).toFile(path.join(OUT, name));
    console.log("wrote", name);
  }
})();
