// A GPX file made in memory, big enough to be parsed in a worker.

export const BIG_POINTS = 30000; // about 2.9 MiB of text: over the 2 MiB worker threshold with room to spare

/** GPX text built in memory: one track, one segment, `points` track points near Larvik, title "Generated". */
export function generateGpx(points) {
  const parts = [
    '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="kart3d verify" xmlns="http://www.topografix.com/GPX/1/1">\n',
    '<metadata><name>Generated</name></metadata>\n<trk><name>Generated</name><trkseg>\n',
  ];
  const start = Date.UTC(2026, 5, 20, 8, 0, 0);
  for (let i = 0; i < points; i++) {
    const lat = 59.05 + i * 0.00002 + Math.sin(i / 300) * 0.01;
    const lon = 10.03 + i * 0.00003 + Math.cos(i / 500) * 0.01;
    const ele = 40 + Math.sin(i / 200) * 30;
    parts.push(`<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele.toFixed(1)}</ele><time>${new Date(start + i * 1000).toISOString()}</time></trkpt>\n`);
  }
  parts.push('</trkseg></trk></gpx>\n');
  return parts.join('');
}
