#!/usr/bin/env node
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const sharp = require('sharp');

const FORMATS = {
  png: { ext: 'png', encode: img => img.png() },
  jpg: { ext: 'jpg', encode: img => img.flatten({ background: '#ffffff' }).jpeg({ quality: 92 }) },
  jpeg: { ext: 'jpg', encode: img => img.flatten({ background: '#ffffff' }).jpeg({ quality: 92 }) },
  webp: { ext: 'webp', encode: img => img.webp({ quality: 92 }) },
};

const USAGE = `Usage: image-resizer <input> [options]

Resize an image and write the result next to the input (or to --out).

Options:
  -w, --width <px>      Target width in pixels
  -h, --height <px>     Target height in pixels
  -f, --format <fmt>    png | jpg | webp  (default: same as input, or png)
  -o, --out <path>      Output file path (default: <name>_<W>x<H>.<ext>)
      --no-keep-ratio   Stretch to exactly --width and --height
  -?, --help            Show this help

If only one of --width / --height is given, the other is computed from the
aspect ratio (unless --no-keep-ratio is set, which requires both).
Example: image-resizer photo.jpg -w 800 -o small.jpg
`;

function fail(msg) {
  console.error(`error: ${msg}`);
  console.error(`Run "image-resizer --help" for usage.`);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { input: null, width: null, height: null, format: null, out: null, keepRatio: true };
  const needValue = (arg, i) => {
    if (i + 1 >= argv.length) fail(`${arg} requires a value`);
    return argv[i + 1];
  };
  const positiveInt = (arg, value) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0) fail(`${arg} must be a positive whole number, got "${value}"`);
    return n;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '-h': // -h is height here; help is --help / -?
      case '--height':
        opts.height = positiveInt(arg, needValue(arg, i)); i++; break;
      case '-w':
      case '--width':
        opts.width = positiveInt(arg, needValue(arg, i)); i++; break;
      case '-f':
      case '--format':
        opts.format = needValue(arg, i).toLowerCase(); i++; break;
      case '-o':
      case '--out':
        opts.out = needValue(arg, i); i++; break;
      case '--no-keep-ratio':
        opts.keepRatio = false; break;
      case '--help':
      case '-?':
        process.stdout.write(USAGE); process.exit(0); break;
      default:
        if (arg.startsWith('-')) fail(`unknown option ${arg}`);
        if (opts.input) fail('only one input file is supported');
        opts.input = arg;
    }
  }
  return opts;
}

async function main() {
  if (process.argv.length <= 2) {
    process.stdout.write(USAGE);
    process.exit(0);
  }

  const opts = parseArgs(process.argv.slice(2));
  if (!opts.input) fail('no input file given');
  if (!fs.existsSync(opts.input)) fail(`file not found: ${opts.input}`);
  if (!opts.width && !opts.height) fail('give --width, --height, or both');
  if (opts.format && !FORMATS[opts.format]) fail(`unsupported format "${opts.format}" (use png, jpg, or webp)`);

  const image = sharp(opts.input, { failOn: 'error' });
  const meta = await image.metadata();
  const srcW = meta.width;
  const srcH = meta.height;
  const ratio = srcW / srcH;

  let W = opts.width;
  let H = opts.height;
  if (opts.keepRatio) {
    if (W && !H) H = Math.max(1, Math.round(W / ratio));
    else if (H && !W) W = Math.max(1, Math.round(H * ratio));
  } else if (!W || !H) {
    fail('--no-keep-ratio needs both --width and --height');
  }

  const formatKey = opts.format
    || (meta.format === 'jpeg' ? 'jpg' : ['png', 'webp'].includes(meta.format) ? meta.format : 'png');
  const { ext, encode } = FORMATS[formatKey];

  const parsed = path.parse(opts.input);
  const outPath = opts.out || path.join(parsed.dir, `${parsed.name}_${W}x${H}.${ext}`);

  // 'fill' produces exactly W x H (stretching only by rounding error when the ratio is kept).
  const resized = image.clone().resize({ width: W, height: H, fit: 'fill', kernel: sharp.kernel.lanczos3 });
  const info = await encode(resized).toFile(outPath);

  console.log(`Original: ${srcW} x ${srcH} px`);
  console.log(`Saved ${outPath} (${info.width} x ${info.height} px, ${(info.size / 1024).toFixed(1)} KB)`);
}

main().catch(err => {
  console.error(`error: ${err.message}`);
  process.exit(1);
});
