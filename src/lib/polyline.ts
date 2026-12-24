/**
 * Decodes Google's encoded polyline format into [longitude, latitude] pairs.
 * https://developers.google.com/maps/documentation/utilities/polylinealgorithm
 */
export function decodePolyline(encoded: string, precision = 5): [number, number][] {
  const factor = 10 ** precision;
  const points: [number, number][] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= encoded.length) return null;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    const deltaLatitude = next();
    const deltaLongitude = next();
    if (deltaLatitude === null || deltaLongitude === null) break;
    latitude += deltaLatitude;
    longitude += deltaLongitude;
    points.push([longitude / factor, latitude / factor]);
  }
  return points;
}
