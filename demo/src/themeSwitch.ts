// The demo's theme switch: one button that goes round Auto, Lys and Mørk (the bar has to fit a phone, 320 px). It sets
// `data-demo-theme` on <html>, which the demo's own CSS follows (demo.css), and tells the listeners, which give the choice to the
// viewer with `setTheme`. A choice the visitor makes is remembered in `localStorage` (the demo may; the library never does).
import { type ThemeChoice, nextTheme, saveTheme } from './settings';

const WORDS: Record<ThemeChoice, string> = { auto: 'Auto', light: 'Lys', dark: 'Mørk' };

export interface ThemeSwitch {
  readonly choice: ThemeChoice;
  /** Called with the new choice each time the visitor presses the button. */
  onChange(listener: (choice: ThemeChoice) => void): void;
}

export interface ThemeSwitchParts {
  button: HTMLElement;
  /** The visible word beside the icon, shown where there is room. */
  word: HTMLElement;
  root: HTMLElement;
  storage: Pick<Storage, 'setItem'> | null;
}

/** `localStorage`, or null where the browser refuses it (reading the property can throw). */
export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function startThemeSwitch({ button, word, root, storage }: ThemeSwitchParts, initial: ThemeChoice): ThemeSwitch {
  let choice = initial;
  const listeners: ((choice: ThemeChoice) => void)[] = [];
  const show = (): void => {
    root.dataset.demoTheme = choice;
    button.dataset.choice = choice;
    button.setAttribute('aria-label', `Tema: ${WORDS[choice]}`);
    word.textContent = WORDS[choice];
  };
  show();
  button.addEventListener('click', () => {
    choice = nextTheme(choice);
    show();
    saveTheme(storage, choice);
    for (const listener of listeners) listener(choice);
  });
  return {
    get choice() {
      return choice;
    },
    onChange(listener) {
      listeners.push(listener);
    },
  };
}
