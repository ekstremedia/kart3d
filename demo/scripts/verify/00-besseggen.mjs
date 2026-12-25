// Run 0: the demo opens on Besseggen.
import { V } from './lib/env.mjs';
import { URL_ } from './lib/server.mjs';
import { check } from './lib/report.mjs';
import { launch } from './lib/browser.mjs';

// ------------------------------------------------------------------------------------------- run 0
console.log('\n== 0. The demo as it is built: the example is Besseggen ==');
{
  const { browser, page } = await launch({ walk: false });
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(`window.kart3dDemo?.viewer?.getFlyover()?.hasRoute`, null, { timeout: 30000 });
  const example = await page.evaluate(`(() => { const r = ${V}.getRoute(); const c = r.segments.flatMap((s) => s.coords); return { title: r.title, length: Math.round(${V}.getFlyover().length_m), from: c[0].slice(0, 2), to: c.at(-1).slice(0, 2) }; })()`);
  check('the demo opens on Besseggen, 13.5 km, from Memurubu in the west to Gjendesheim in the east', example.title === 'Besseggen' && Math.abs(example.length - 13536) < 100 && example.from[0] < 8.64 && example.to[0] > 8.8, JSON.stringify(example));
  await browser.close();
}
