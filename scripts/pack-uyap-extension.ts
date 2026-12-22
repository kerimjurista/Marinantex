// extensions/uyap klasörünü uygulamadan indirilen ZIP dosyasına paketler: npx tsx scripts/pack-uyap-extension.ts
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { buildZipArchive } from '../apps/web/lib/editor/udf/zip';

const source = 'extensions/uyap';
const files = readdirSync(source).sort();
writeFileSync('public/assets/uyap-eklentisi.zip', buildZipArchive(files.map((name) => ({ name, data: new Uint8Array(readFileSync(`${source}/${name}`)) }))));
console.log(`${files.length} dosya paketlendi.`);
