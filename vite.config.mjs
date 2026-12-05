import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { designerImages, images, sounds } from './src/game/assets/manifest';

const inventoryName = 'asset-inventory.json';
const paths = [...Object.values(images), ...Object.values(designerImages), ...Object.values(sounds)].map(asset => asset.path);
const scan = () => JSON.stringify(paths.filter(path =>
  statSync(fileURLToPath(new URL(`./public/assets/${path}`, import.meta.url)), { throwIfNoEntry: false })?.isFile(),
));

export default defineConfig({
  base: './',
  plugins: [{
    name: 'optional-public-assets',
    configureServer(server) {
      server.middlewares.use(`/${inventoryName}`, (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(scan());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: inventoryName, source: scan() });
    },
  }],
});
