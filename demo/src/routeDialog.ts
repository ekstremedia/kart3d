// The dialog that opens a route: the file picker, the example, the trip type. It is a page-level modal (`<dialog>` with
// showModal()), the demo's own, and not part of the viewer: the viewer's help lives inside the viewer. While it is open the
// browser makes the rest of the page inert, so the viewer's keyboard shortcuts (which only act with focus inside the viewer)
// stay quiet. Escape closes it, and focus goes back to the button that opened it.

export interface RouteDialog {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
}

export interface RouteDialogParts {
  dialog: HTMLDialogElement;
  /** The button in the bar that opens it, and where focus goes back to. */
  opener: HTMLElement;
  closeButton: HTMLElement;
  /** Called after the dialog has opened or closed. */
  onToggle: () => void;
}

export function setupRouteDialog({ dialog, opener, closeButton, onToggle }: RouteDialogParts): RouteDialog {
  const open = (): void => {
    if (dialog.open) return;
    dialog.showModal();
    onToggle();
  };
  const close = (): void => {
    if (dialog.open) dialog.close(); // the 'close' event below does the rest
  };

  opener.addEventListener('click', open);
  closeButton.addEventListener('click', close);
  // Escape, the close button and close() all end in 'close'.
  dialog.addEventListener('close', () => {
    opener.focus();
    onToggle();
  });
  // A press on the dim part outside the sheet closes it: down and up both there (a drag that starts in the sheet, to select text,
  // and ends outside does not). The sheet has no padding of its own, so a click whose target is the dialog is a click on the backdrop.
  let pressedOnBackdrop = false;
  dialog.addEventListener('pointerdown', (e) => {
    pressedOnBackdrop = e.target === dialog;
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog && pressedOnBackdrop) close();
    pressedOnBackdrop = false;
  });

  return {
    open,
    close,
    get isOpen() {
      return dialog.open;
    },
  };
}
