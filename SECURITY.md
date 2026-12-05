# Security policy

## Supported versions

The latest 0.x release of kart3d gets security fixes. There are no older supported versions.

## Reporting a vulnerability

Please report a vulnerability privately, not in a public issue: use GitHub's private vulnerability reporting on the repository, [ekstremedia/kart3d](https://github.com/ekstremedia/kart3d/security/advisories/new) (Security tab, "Report a vulnerability"). Say what you found, how to reproduce it and which version it affects.

## Things to know

- **Credits in `sources` are rendered as HTML.** The `attribution` strings of a basemap and of the terrain source are put on the page as HTML, so they can carry a link. They must come from your own, trusted configuration and never from user input.
- **`--terrain-url` fetches whatever host it names.** `kart3d prepare --terrain-url <url>` makes requests to the address you give it, with no allow-list and no credentials sent. Name only a host you trust. The size of what it accepts is bounded (a tile over 8 MiB, or an image over 1024 x 1024, is refused), nothing else is restricted.
