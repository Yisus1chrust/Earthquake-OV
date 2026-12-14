// Verifies that `vite build` produced exactly one self-contained dist/index.html
// (no external JS/CSS chunks) so it can be embedded as a JUCE BinaryData resource.
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.argv[2] || 'dist');
const indexPath = path.join(distDir, 'index.html');

const fail = (msg) => {
  console.error(`[verify-single-file] FAILED: ${msg}`);
  process.exit(1);
};

if (!fs.existsSync(indexPath)) fail(`${indexPath} does not exist`);

const files = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.push(path.relative(distDir, full));
  }
};
walk(distDir);

if (files.length !== 1) fail(`expected only index.html in dist/, found: ${files.join(', ')}`);

const html = fs.readFileSync(indexPath, 'utf8');
const externalScript = /<script[^>]+src=["'](?!data:)[^"']+["']/i.test(html);
const externalStyle = /<link[^>]+rel=["']stylesheet["'][^>]*>/i.test(html);
if (externalScript) fail('index.html references an external <script src>');
if (externalStyle) fail('index.html references an external stylesheet <link>');
if (!/<script[^>]*>[\s\S]{100,}<\/script>/i.test(html)) fail('no inlined <script> found');
if (!/<style[^>]*>[\s\S]{100,}<\/style>/i.test(html)) fail('no inlined <style> found');

const kb = (fs.statSync(indexPath).size / 1024).toFixed(1);
console.log(`[verify-single-file] OK: dist/index.html is self-contained (${kb} KiB, 1 file).`);
