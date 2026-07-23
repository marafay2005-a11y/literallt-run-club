// Copies non-TypeScript static assets into dist/ after tsc runs,
// since tsc only emits compiled .ts -> .js files.
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');

// Top-level static files/folders that need to be served at runtime.
const STATIC_ITEMS = [
  'index.html',
  '404.html',
  '500.html',
  'wah-run-club_7.html',
  'wah-run-club-integration.js',
  'admin',
  'assets',
];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

for (const item of STATIC_ITEMS) {
  const src = path.join(ROOT, item);
  if (fs.existsSync(src)) {
    copyRecursive(src, path.join(DIST, item));
    console.log(`Copied ${item} -> dist/${item}`);
  } else {
    console.warn(`Skipped missing: ${item}`);
  }
}
