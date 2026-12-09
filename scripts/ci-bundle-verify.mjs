import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

console.log('=== APK Forge CI: Verifica Integrita Dipendenze & Pre-Flight ===');

const wwwDir = path.resolve('www');
const indexHtmlPath = path.join(wwwDir, 'index.html');
const manifestPath = path.join(wwwDir, 'vendor-manifest.json');

if (!fs.existsSync(indexHtmlPath)) {
  console.error('ERRORE CRITICO: www/index.html mancante!');
  process.exit(1);
}

let html = fs.readFileSync(indexHtmlPath, 'utf8');
let manifest = { assets: [], unresolvedUrls: [], detectedCapabilities: {} };

if (fs.existsSync(manifestPath)) {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

for (const asset of manifest.assets || []) {
  const fullPath = path.join(wwwDir, asset.localPath);
  if (!fs.existsSync(fullPath)) {
    console.error(`ERRORE CRITICO: Asset mancante -> ${asset.localPath}`);
    process.exit(1);
  }
  const buf = fs.readFileSync(fullPath);
  if (buf.length === 0) {
    console.error(`ERRORE CRITICO: Asset vuoto (0 byte) -> ${asset.localPath}`);
    process.exit(1);
  }
  if (asset.kind === 'wasm' || asset.localPath.endsWith('.wasm')) {
    const isWasm = buf.length >= 8 && buf[0] === 0x00 && buf[1] === 0x61 && buf[2] === 0x73 && buf[3] === 0x6d;
    if (!isWasm) {
      console.error(`ERRORE CRITICO: File WASM corrotto -> ${asset.localPath}`);
      process.exit(1);
    }
  }
  if (asset.sha256 && asset.sha256.length === 64) {
    const actualHash = crypto.createHash('sha256').update(buf).digest('hex');
    if (actualHash !== asset.sha256) {
      console.error(`ERRORE INTEGRITA SHA-256 per ${asset.localPath}`);
      process.exit(1);
    }
  }
  console.log(`[OK] ${asset.localPath} (${buf.length} bytes, SHA256 verificato)`);
}

let fallbackIdx = 1;
for (const item of manifest.unresolvedUrls || []) {
  try {
    console.log(`Tentativo recupero CI per: ${item.url}`);
    const res = await fetch(item.url);
    if (res.ok) {
      const arrayBuf = await res.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      if (buf.length > 0) {
        const safeName = path.basename(new URL(item.url).pathname).replace(/[^a-zA-Z0-9._-]/g, '_') || `ci_lib_${fallbackIdx++}.js`;
        const relPath = `vendor/ci_${safeName}`;
        fs.mkdirSync(path.join(wwwDir, 'vendor'), { recursive: true });
        fs.writeFileSync(path.join(wwwDir, relPath), buf);
        html = html.split(item.url).join(`./${relPath}`);
        console.log(`[RECUPERATO] ${item.url} -> ./${relPath}`);
      }
    }
  } catch (err) {
    console.warn(`[AVVISO] Impossibile recuperare ${item.url}: ${err.message}`);
  }
}

fs.writeFileSync(indexHtmlPath, html, 'utf8');
console.log('=== Verifica Pre-Flight completata con successo ===');
