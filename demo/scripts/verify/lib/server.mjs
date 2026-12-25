// The server of one run: a `vite preview` of demo/dist on a port of its own (the next free one from 4174), or BASE.
import { preview } from 'vite';
import { demoDir, closers } from './env.mjs';

// BASE=http://localhost:5174/kart3d/ checks a running dev server instead (npm --prefix demo run dev).
const server = process.env.BASE ? null : await preview({ root: demoDir, base: process.env.DEMO_BASE ?? '/kart3d/', preview: { port: 4174, strictPort: false, open: false } });
closers.push(() => server?.close());
export const URL_ = process.env.BASE ?? server.resolvedUrls.local[0];
console.log(`${server ? 'serving demo/dist at' : 'using'} ${URL_}`);
