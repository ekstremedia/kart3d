// Dropping a GPX file on the page, with the dialog open or closed. While a file is being dragged over the page an overlay says
// where to drop it (not while the dialog is open: it has its own place to drop, which is lit instead); it is gone again when the drag
// leaves or the file is dropped, so it never stays over the viewer.

export interface DropParts {
  overlay: HTMLElement;
  /** Whether the dialog is open: then the overlay stays away. */
  dialogIsOpen: () => boolean;
  onFile: (file: File) => void;
}

export function watchDrops({ overlay, dialogIsOpen, onFile }: DropParts): void {
  const root = document.documentElement;
  let depth = 0;
  const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const end = (): void => {
    depth = 0;
    overlay.hidden = true;
    delete root.dataset.demoDragging;
  };
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    overlay.hidden = dialogIsOpen();
    root.dataset.demoDragging = '';
  });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) end();
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    end();
    const file = e.dataTransfer?.files[0];
    if (file) onFile(file);
  });
}
