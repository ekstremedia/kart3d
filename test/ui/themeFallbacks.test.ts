import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { THEME_FALLBACKS } from '../../src/ui/profile.js';

// The profile canvas cannot use CSS `var(--x, fallback)`, so it carries its own copy of the
// colours the stylesheet falls back to. They must stay the same.
const css = readFileSync(fileURLToPath(new URL('../../src/ui/kart3d.css', import.meta.url)), 'utf8');

describe('the profile canvas has the stylesheet\'s theme fallbacks', () => {
  it.each([
    ['--kart3d-accent', THEME_FALLBACKS.accent],
    ['--kart3d-fg', THEME_FALLBACKS.fg],
    ['--kart3d-muted', THEME_FALLBACKS.muted],
    ['--kart3d-border', THEME_FALLBACKS.border],
  ])('%s falls back to %s in kart3d.css too', (name, value) => {
    expect(css).toContain(`var(${name}, ${value})`);
  });
});
