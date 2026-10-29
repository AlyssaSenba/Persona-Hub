import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'out', 'renderer');
mkdirSync(out, { recursive: true });

copyFileSync(path.join(root, 'src', 'pet', 'pet.html'), path.join(out, 'pet.html'));
copyFileSync(path.join(root, 'src', 'pet', 'bubble.html'), path.join(out, 'bubble.html'));
copyFileSync(
  path.join(root, 'src', 'renderer', 'src', 'assets', 'pet.webp'),
  path.join(out, 'pet.webp'),
);

console.log('[copy-pet] copied pet.html, bubble.html and pet.webp to out/renderer');
