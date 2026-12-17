/**
 * The keyboard shortcuts of the built-in interface. They work only while focus is inside the viewer (on the map or on any control
 * in it), never from the page, and never with Ctrl, Meta or Alt held, while a text field has the key, while a list (a popover)
 * has it, or while the help is open (the help has its own keys). Each one presses the button that does the same thing, so it
 * runs the same code as a click and only when that button is there and enabled.
 *
 * Space is the one key that is also a button's own (it presses the button that has focus): it plays and pauses only while the
 * map itself has focus. MapLibre's own keys are the arrow keys, `+`, `-`, `=` and Shift with the arrows (its `KeyboardHandler`,
 * checked against the installed 6.21, which zooms on keyCode 61, 107, 171, 187 and 189, 109, 173 and looks at Shift only for
 * the arrows): none of the keys below is one of them. But on a Nordic layout (nb, sv, da) `?` is Shift and the `+` key, and
 * MapLibre would zoom on it: there the `?` press, when it opens the help, is kept from the map (a capture listener that stops it).
 */

/** What a shortcut does. */
export type ShortcutId = 'play' | 'stop' | 'follow' | 'fit' | 'mode' | 'profile' | 'layers' | 'fullscreen' | 'slower' | 'faster' | 'help';

/** What the viewer has, which decides the shortcuts that exist. */
export interface ShortcutFeatures {
  /** The viewer has a flyover (play, stop, follow, speed). */
  flyover: boolean;
  /** The viewer has an elevation profile (and so a button that shows and hides it). */
  profile: boolean;
  /** The viewer can fit a route in view. */
  fit: boolean;
  /** The viewer has a full-screen button (the `fullscreen` option is not off). */
  fullscreen: boolean;
  /** The viewer has a button for the list of basemaps (there is more than one). Left out: it has. */
  layers?: boolean;
}

/**
 * The keys of each shortcut as `KeyboardEvent.key` (letters in lower case: Shift or Caps Lock does not matter). Full screen is `e`
 * (expand) and not the usual `f`, which is «show the whole route» (fit).
 */
export const SHORTCUT_KEYS: Readonly<Record<ShortcutId, readonly string[]>> = {
  play: ['k', ' '],
  stop: ['s'],
  follow: ['c'],
  fit: ['f'],
  mode: ['3'],
  profile: ['h'],
  layers: ['l'],
  fullscreen: ['e'],
  slower: [','],
  faster: ['.'],
  help: ['?'],
};

/** The shortcuts a viewer with these features has, in the order the help lists them. */
export function availableShortcuts(features: ShortcutFeatures): ShortcutId[] {
  const ids: ShortcutId[] = [];
  if (features.flyover) ids.push('play', 'stop', 'follow');
  if (features.fit) ids.push('fit');
  ids.push('mode');
  if (features.profile) ids.push('profile');
  if (features.layers !== false) ids.push('layers');
  if (features.fullscreen) ids.push('fullscreen');
  if (features.flyover) ids.push('slower', 'faster');
  ids.push('help');
  return ids;
}

/** What a shortcut presses. A missing target is a shortcut the viewer does not have. */
export interface ShortcutTargets {
  play?: HTMLButtonElement | null;
  stop?: HTMLButtonElement | null;
  /** «Følg»: only there while the flyover plays with the camera detached, and a hidden button is not pressed. */
  follow?: HTMLButtonElement | null;
  fit?: HTMLButtonElement | null;
  mode?: HTMLButtonElement | null;
  profile?: HTMLButtonElement | null;
  layers?: HTMLButtonElement | null;
  fullscreen?: HTMLButtonElement | null;
  help?: HTMLButtonElement | null;
  /** One step down (-1) or up (+1) the flyover's speeds, as the speed list's own choice would do; true if the control is enabled. */
  speed?: { enabled(): boolean; step(direction: -1 | 1): void } | null;
}

export interface ShortcutOptions {
  /** The viewer's element: the keys are heard here, and only here. */
  element: HTMLElement;
  /** The interface's overlay: a key pressed on something in it is not the map's own (for Space). */
  overlay: HTMLElement;
  targets: ShortcutTargets;
  /** True while the help is open: it has the keys then. */
  helpOpen(): boolean;
}

const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
/** Things Space is already for when they have focus. */
const SPACE_OWNERS = `${FIELD}, button, a, summary, [role="button"], [role="slider"], [role="menuitem"], [role="menuitemradio"]`;

/** The control a key press went to. `composedPath` sees through a shadow root, where `target` is only the root's host. */
function targetOf(event: KeyboardEvent): Element | null {
  const first = event.composedPath()[0] ?? event.target;
  return first instanceof Element ? first : null;
}

/** Presses a button if it is there and can be pressed. Returns whether it did. */
function press(button: HTMLButtonElement | null | undefined): boolean {
  if (!button || button.disabled || button.hidden) return false;
  button.click();
  return true;
}

/** keyCode 229 is what a browser gives a key that goes to an input method; Safari says so on the first keydown of a composition, with `isComposing` still false. */
const IME_KEYCODE = 229;

/** Listens for the shortcuts on the viewer's element. Returns the function that stops it. */
export function mountShortcuts({ element, overlay, targets, helpOpen }: ShortcutOptions): () => void {
  /** The control the key went to, if this key press may be a shortcut at all: not held, not composed, no Ctrl, Meta or Alt, the help closed, not in a field or a list. */
  const shortcutTarget = (event: KeyboardEvent): Element | null => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === IME_KEYCODE || event.repeat) return null;
    if (event.ctrlKey || event.metaKey || event.altKey) return null;
    // Shift belongs to the map's own keys (Shift and an arrow turns it), and gives other characters; `?` needs it on most keyboards.
    if (event.shiftKey && event.key !== '?') return null;
    if (helpOpen()) return null;
    const target = targetOf(event);
    if (!target || target.closest(FIELD) || target.closest('.kart3d-popover')) return null;
    return target;
  };

  // `?` is Shift and the key that is `+` on a Nordic keyboard (nb, sv, da), which MapLibre zooms on whatever Shift says, and its
  // handler is on the canvas container, under this element: it would hear the key first. So `?` is taken on the way down, and when
  // it acts it goes no further. When there is nothing to open it is not taken: it reaches the map as it always did.
  const onKeydownCapture = (event: KeyboardEvent): void => {
    if (event.key !== '?' || !shortcutTarget(event)) return;
    if (!press(targets.help)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const onKeydown = (event: KeyboardEvent): void => {
    const target = shortcutTarget(event);
    if (!target) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    let done = false;
    switch (key) {
      case 'k':
        done = press(targets.play);
        break;
      case ' ':
        // On a button Space presses the button, on a link or a slider it is theirs: only the map itself gets it.
        if (!overlay.contains(target) && !target.closest(SPACE_OWNERS)) done = press(targets.play);
        break;
      case 's':
        done = press(targets.stop);
        break;
      case 'c':
        done = press(targets.follow);
        break;
      case 'f':
        done = press(targets.fit);
        break;
      case '3':
        done = press(targets.mode);
        break;
      case 'h':
        done = press(targets.profile);
        break;
      case 'l':
        done = press(targets.layers);
        break;
      case 'e':
        done = press(targets.fullscreen);
        break;
      case ',':
      case '.': {
        const speed = targets.speed;
        if (speed?.enabled()) {
          speed.step(key === ',' ? -1 : 1);
          done = true;
        }
        break;
      }
      default: // `?` was dealt with on the way down
        return;
    }
    if (done) event.preventDefault();
  };
  element.addEventListener('keydown', onKeydownCapture, true);
  element.addEventListener('keydown', onKeydown);
  return () => {
    element.removeEventListener('keydown', onKeydownCapture, true);
    element.removeEventListener('keydown', onKeydown);
  };
}
