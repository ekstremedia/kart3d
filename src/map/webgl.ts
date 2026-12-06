/** The part of `document` the probe uses. Passed in so the check can be tested without a browser. */
export interface CanvasFactory {
  createElement(tag: 'canvas'): { getContext(kind: string): unknown };
}

/**
 * Whether the browser can make a WebGL context. False in a plain Node process, where there is
 * no `document`. The probe canvas is thrown away; the real map makes its own context.
 */
export function detectWebGl(doc: CanvasFactory | undefined = typeof document === 'undefined' ? undefined : (document as CanvasFactory)): boolean {
  if (!doc) return false;
  try {
    const canvas = doc.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return false;
    // Hand the probe's context back at once: browsers allow only about sixteen at a time, and a page
    // that opens and closes viewers would otherwise leave one behind each time.
    try {
      (gl as { getExtension?(name: string): { loseContext?(): void } | null }).getExtension?.('WEBGL_lose_context')?.loseContext?.();
    } catch {
      // The probe worked; failing to release it is not a reason to say there is no WebGL.
    }
    return true;
  } catch {
    return false;
  }
}
