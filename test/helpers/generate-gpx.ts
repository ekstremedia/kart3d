/**
 * Builds GPX text in memory: one track, one segment, `points` track points with height and
 * time, wandering from Larvik in southern Norway. Nothing is written to disk.
 */
export function generateGpx(points: number): string {
  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>\n',
    '<gpx version="1.1" creator="kart3d test" xmlns="http://www.topografix.com/GPX/1/1" ',
    'xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">\n',
    '<metadata><name>Generated</name></metadata>\n<trk><name>Generated</name><trkseg>\n',
  ];
  const start = Date.UTC(2026, 5, 20, 8, 0, 0);
  for (let i = 0; i < points; i++) {
    const lat = 59.05 + i * 0.00002 + Math.sin(i / 300) * 0.01;
    const lon = 10.03 + i * 0.00003 + Math.cos(i / 500) * 0.01;
    const ele = 40 + Math.sin(i / 200) * 30;
    const time = new Date(start + i * 1000).toISOString();
    parts.push(
      `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele.toFixed(1)}</ele><time>${time}</time>` +
        `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${120 + (i % 40)}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>\n`,
    );
  }
  parts.push('</trkseg></trk></gpx>\n');
  return parts.join('');
}
