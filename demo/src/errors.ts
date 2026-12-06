// The demo's one error message, shown where the visitor is looking: in the dialog while it is open, in the page's box otherwise.
// Opening or closing the dialog moves a message that is still there to the other place (`refresh`).

/** The three elements of a place an error can be shown. */
export interface ErrorPlace {
  box: HTMLElement;
  heading: HTMLElement;
  detail: HTMLElement;
}

export interface ErrorReporter {
  /** Show a message (the one before it goes). */
  show(heading: string, detail: string): void;
  /** Take the message away, from both places. */
  clear(): void;
  /** Show the message where the visitor is looking now: call it when the dialog has opened or closed. */
  refresh(): void;
}

export function createErrorReporter(page: ErrorPlace, dialog: ErrorPlace, dialogIsOpen: () => boolean): ErrorReporter {
  let message: { heading: string; detail: string } | null = null;
  const fill = (place: ErrorPlace, shown: boolean): void => {
    place.heading.textContent = shown && message ? message.heading : '';
    place.detail.textContent = shown && message ? message.detail : '';
    place.box.hidden = !shown || !message;
  };
  const refresh = (): void => {
    const inDialog = dialogIsOpen();
    fill(dialog, inDialog);
    fill(page, !inDialog);
  };
  return {
    show(heading, detail) {
      message = { heading, detail };
      refresh();
    },
    clear() {
      message = null;
      refresh();
    },
    refresh,
  };
}
