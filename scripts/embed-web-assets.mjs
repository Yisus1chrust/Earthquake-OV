import fs from 'node:fs';
import path from 'node:path';

/**
 * Generates self-contained C++ embedded web asset files (EmbeddedWebAssets.h / .cpp)
 * from the Vite production build output (`dist/`) while preserving exact relative paths.
 *
 * Usage:
 *   node scripts/embed-web-assets.mjs <distDir> <outputDir>
 */

const distDir = path.resolve(process.argv[2] || 'dist');
const outDir = path.resolve(process.argv[3] || 'build/generated');

if (!fs.existsSync(distDir)) {
  console.error(`[embed-web-assets] dist directory not found: ${distDir}`);
  console.error('Run "npm run build" before configuring CMake.');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

function walkFiles(dir, baseDir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, baseDir, results);
    } else if (entry.isFile()) {
      if (entry.name.startsWith('Screenshot_') || entry.name === '.DS_Store') {
        continue;
      }
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      results.push({ rel, fullPath });
    }
  }
  return results;
}

const files = walkFiles(distDir, distDir).sort((a, b) => a.rel.localeCompare(b.rel));

const headerContent = `#pragma once

#include <cstddef>

namespace EarthquakeWebAssets
{
    struct AssetEntry
    {
        const char* path;
        const unsigned char* data;
        std::size_t size;
    };

    const AssetEntry* findAsset (const char* relativePath) noexcept;
}
`;

const cppChunks = [
  '#include "EmbeddedWebAssets.h"',
  '#include <cstring>',
  '',
  'namespace EarthquakeWebAssets',
  '{',
  'namespace',
  '{',
];

const tableEntries = [];

files.forEach((file, index) => {
  const buf = fs.readFileSync(file.fullPath);
  const varName = `kAsset_${index}`;
  const bytes = [];
  for (let i = 0; i < buf.length; i++) {
    bytes.push(buf[i].toString());
  }

  // Format cleanly in lines of 24 bytes so MSVC/Clang/GCC compile rapidly without line-length issues
  const lines = [];
  for (let i = 0; i < bytes.length; i += 24) {
    lines.push('    ' + bytes.slice(i, i + 24).join(','));
  }

  cppChunks.push(`// ${file.rel} (${buf.length} bytes)`);
  if (buf.length === 0) {
    cppChunks.push(`static const unsigned char ${varName}[1] = { 0 };`);
  } else {
    cppChunks.push(`static const unsigned char ${varName}[${buf.length}] = {`);
    cppChunks.push(lines.join(',\n'));
    cppChunks.push('};');
  }
  cppChunks.push('');

  const escapedPath = file.rel.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  tableEntries.push(`    { "${escapedPath}", ${varName}, ${buf.length}u }`);
});

cppChunks.push('static const AssetEntry kAssetTable[] = {');
cppChunks.push(tableEntries.join(',\n'));
cppChunks.push('};');
cppChunks.push('');
cppChunks.push('} // namespace');
cppChunks.push('');
cppChunks.push('const AssetEntry* findAsset (const char* relativePath) noexcept');
cppChunks.push('{');
cppChunks.push('    if (relativePath == nullptr)');
cppChunks.push('        return nullptr;');
cppChunks.push('');
cppChunks.push('    for (const auto& entry : kAssetTable)');
cppChunks.push('    {');
cppChunks.push('        if (std::strcmp (entry.path, relativePath) == 0)');
cppChunks.push('            return &entry;');
cppChunks.push('    }');
cppChunks.push('');
cppChunks.push('    return nullptr;');
cppChunks.push('}');
cppChunks.push('} // namespace EarthquakeWebAssets');
cppChunks.push('');

fs.writeFileSync(path.join(outDir, 'EmbeddedWebAssets.h'), headerContent, 'utf8');
fs.writeFileSync(path.join(outDir, 'EmbeddedWebAssets.cpp'), cppChunks.join('\n'), 'utf8');

console.log(`[embed-web-assets] Embedded ${files.length} files from ${distDir} -> ${outDir}`);
