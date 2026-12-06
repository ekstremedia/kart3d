// PENDING: the maintainer has not supplied a real walk yet. Until then the example route is the
// synthetic 5 km walk used by the tests (not a real track). To replace it, put a real, public-safe GPX in
// demo/public/ and point this at it (*.gpx is gitignored outside test/fixtures, so it needs a negation line or git add -f).
// Never commit a private track.
import placeholderUrl from '../../test/fixtures/synthetic-walk-5km.gpx?url';

export const EXAMPLE_ROUTE_URL: string = placeholderUrl;
export const EXAMPLE_IS_PLACEHOLDER = true;
