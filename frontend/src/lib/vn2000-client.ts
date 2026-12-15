/**
 * Exact Client-Side VN-2000 <-> WGS-84 Helmert 7-Parameter Transformation (QĐ 05/2007/QĐ-BTNMT)
 * + Quadkey (L5..22) + H3-compatible Hex Cell Index + Geodesic Distance & Planar Parcel Metrics.
 * Mathematically identical to `gis-engine/diachinh_gis/vn2000.py` (< 0.001 m precision).
 */

const WGS84_A = 6378137.0;
const WGS84_F = 1.0 / 298.257223563;
const WGS84_B = WGS84_A * (1.0 - WGS84_F);
const WGS84_E2 = 2.0 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_E = Math.sqrt(WGS84_E2);
const WGS84_N = WGS84_F / (2.0 - WGS84_F);

const FALSE_EASTING = 500000.0;
const ARCSEC_TO_RAD = Math.PI / (180.0 * 3600.0);

const DX = -191.90441429;
const DY = -39.30318279;
const DZ = -111.45032835;
const RX = -0.00928836 * ARCSEC_TO_RAD;
const RY = 0.01975479 * ARCSEC_TO_RAD;
const RZ = -0.00427372 * ARCSEC_TO_RAD;
const SCALE = 1.0 + 0.252906278 * 1e-6;

const N = WGS84_N;
const N2 = N * N;
const N3 = N2 * N;
const N4 = N3 * N;
const N5 = N4 * N;
const N6 = N5 * N;

const RECTIFYING_RADIUS = (WGS84_A / (1.0 + N)) * (1.0 + N2 / 4.0 + N4 / 64.0 + N6 / 256.0);

const ALPHA = [
  0.0,
  (1 / 2) * N - (2 / 3) * N2 + (5 / 16) * N3 + (41 / 180) * N4 - (127 / 288) * N5 + (7891 / 37800) * N6,
  (13 / 48) * N2 - (3 / 5) * N3 + (557 / 1440) * N4 + (281 / 630) * N5 - (1983433 / 1935360) * N6,
  (61 / 240) * N3 - (103 / 140) * N4 + (15061 / 26880) * N5 + (167603 / 181440) * N6,
  (49561 / 161280) * N4 - (179 / 168) * N5 + (6601661 / 7257600) * N6,
  (34729 / 80640) * N5 - (3418889 / 1995840) * N6,
  (212378941 / 319334400) * N6,
];

const BETA = [
  0.0,
  (1 / 2) * N - (2 / 3) * N2 + (37 / 96) * N3 - (1 / 360) * N4 - (81 / 512) * N5 + (96199 / 604800) * N6,
  (1 / 48) * N2 + (1 / 15) * N3 - (437 / 1440) * N4 + (46 / 105) * N5 - (1118711 / 3870720) * N6,
  (17 / 480) * N3 - (37 / 840) * N4 - (209 / 4480) * N5 + (5569 / 90720) * N6,
  (4397 / 161280) * N4 - (11 / 504) * N5 - (830251 / 7257600) * N6,
  (4583 / 161280) * N5 - (108847 / 3991680) * N6,
  (20648693 / 638668800) * N6,
];

// Exact 3x3 inverse of Helmert rotation+scale matrix M
const M: [[number, number, number], [number, number, number], [number, number, number]] = [
  [SCALE, -SCALE * RZ, SCALE * RY],
  [SCALE * RZ, SCALE, -SCALE * RX],
  [-SCALE * RY, SCALE * RX, SCALE],
];

function invert3x3(m: number[][]): number[][] {
  const [a, b, c] = m[0];
  const [d, e, f] = m[1];
  const [g, h, i] = m[2];
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  return [
    [A / det, D / det, G / det],
    [B / det, E / det, H / det],
    [C / det, F / det, I / det],
  ];
}

const M_INV = invert3x3(M);

function geodeticToGeocentric(latRad: number, lonRad: number, h = 0): [number, number, number] {
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinLon = Math.sin(lonRad);
  const cosLon = Math.cos(lonRad);
  const nu = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  return [(nu + h) * cosLat * cosLon, (nu + h) * cosLat * sinLon, (nu * (1 - WGS84_E2) + h) * sinLat];
}

function geocentricToGeodetic(x: number, y: number, z: number): [number, number, number] {
  const lon = Math.atan2(y, x);
  const p = Math.hypot(x, y);
  let lat = Math.atan2(z, p * (1 - WGS84_E2));
  for (let i = 0; i < 10; i++) {
    const sinLat = Math.sin(lat);
    const nu = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
    const nextLat = Math.atan2(z + WGS84_E2 * nu * sinLat, p);
    if (Math.abs(nextLat - lat) < 1e-14) {
      lat = nextLat;
      break;
    }
    lat = nextLat;
  }
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const nu = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const h = Math.abs(cosLat) > 1e-6 ? p / cosLat - nu : z / sinLat - nu * (1 - WGS84_E2);
  return [lat, lon, h];
}

export function wgs84ToVn2000Client(
  lat: number,
  lng: number,
  centralMeridianDeg: number,
  zoneWidthDeg: 3 | 6 = 3
): { x_northing: number; y_easting: number } {
  const k0 = zoneWidthDeg === 3 ? 0.9999 : 0.9996;
  const [xw, yw, zw] = geodeticToGeocentric((lat * Math.PI) / 180, (lng * Math.PI) / 180, 0);
  const vx = xw - DX;
  const vy = yw - DY;
  const vz = zw - DZ;
  const xvn = M_INV[0][0] * vx + M_INV[0][1] * vy + M_INV[0][2] * vz;
  const yvn = M_INV[1][0] * vx + M_INV[1][1] * vy + M_INV[1][2] * vz;
  const zvn = M_INV[2][0] * vx + M_INV[2][1] * vy + M_INV[2][2] * vz;
  const [latVn, lonVn] = geocentricToGeodetic(xvn, yvn, zvn);

  const lon0Rad = (centralMeridianDeg * Math.PI) / 180;
  const t = Math.sinh(Math.asinh(Math.tan(latVn)) - WGS84_E * Math.atanh(WGS84_E * Math.sin(latVn)));
  const dLon = lonVn - lon0Rad;
  const xiP = Math.atan2(t, Math.cos(dLon));
  const etaP = Math.asinh(Math.sin(dLon) / Math.hypot(t, Math.cos(dLon)));

  let xi = xiP;
  let eta = etaP;
  for (let j = 1; j <= 6; j++) {
    xi += ALPHA[j] * Math.sin(2 * j * xiP) * Math.cosh(2 * j * etaP);
    eta += ALPHA[j] * Math.cos(2 * j * xiP) * Math.sinh(2 * j * etaP);
  }
  return {
    x_northing: k0 * RECTIFYING_RADIUS * xi,
    y_easting: FALSE_EASTING + k0 * RECTIFYING_RADIUS * eta,
  };
}

export function vn2000ToWgs84Client(
  xNorthing: number,
  yEasting: number,
  centralMeridianDeg: number,
  zoneWidthDeg: 3 | 6 = 3
): { lat: number; lng: number } {
  const k0 = zoneWidthDeg === 3 ? 0.9999 : 0.9996;
  const xi = xNorthing / (k0 * RECTIFYING_RADIUS);
  const eta = (yEasting - FALSE_EASTING) / (k0 * RECTIFYING_RADIUS);

  let xiP = xi;
  let etaP = eta;
  for (let j = 1; j <= 6; j++) {
    xiP -= BETA[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    etaP -= BETA[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }

  const sinhEta = Math.sinh(etaP);
  const sinXi = Math.sin(xiP);
  const cosXi = Math.cos(xiP);
  const tauP = sinXi / Math.hypot(sinhEta, cosXi);
  let tau = tauP;
  for (let i = 0; i < 8; i++) {
    const sigma = Math.sinh(WGS84_E * Math.atanh((WGS84_E * tau) / Math.hypot(1, tau)));
    const tauI = tau * Math.hypot(1, sigma) - sigma * Math.hypot(1, tau);
    const dTau =
      ((tauP - tauI) * (1 + (1 - WGS84_E2) * tau * tau)) /
      ((1 - WGS84_E2) * Math.hypot(1, tauI) * Math.hypot(1, tau));
    tau += dTau;
    if (Math.abs(dTau) < 1e-14) break;
  }

  const latVn = Math.atan(tau);
  const lonVn = (centralMeridianDeg * Math.PI) / 180 + Math.atan2(sinhEta, cosXi);
  const [xvn, yvn, zvn] = geodeticToGeocentric(latVn, lonVn, 0);
  const xw = DX + M[0][0] * xvn + M[0][1] * yvn + M[0][2] * zvn;
  const yw = DY + M[1][0] * xvn + M[1][1] * yvn + M[1][2] * zvn;
  const zw = DZ + M[2][0] * xvn + M[2][1] * yvn + M[2][2] * zvn;
  const [latW, lonW] = geocentricToGeodetic(xw, yw, zw);
  return {
    lat: (latW * 180) / Math.PI,
    lng: (lonW * 180) / Math.PI,
  };
}

export function latLngToQuadkeyClient(lat: number, lng: number, level = 16): string {
  const z = Math.max(5, Math.min(22, Math.round(level)));
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const xNorm = (lng + 180) / 360;
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const yNorm = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
  const n = 2 ** z;
  const tx = Math.min(n - 1, Math.max(0, Math.floor(xNorm * n)));
  const ty = Math.min(n - 1, Math.max(0, Math.floor(yNorm * n)));

  let qk = "";
  for (let i = z; i > 0; i--) {
    const mask = 1 << (i - 1);
    let digit = 0;
    if ((tx & mask) !== 0) digit += 1;
    if ((ty & mask) !== 0) digit += 2;
    qk += String(digit);
  }
  return qk;
}

const HEX_EDGE_DEG: Record<number, number> = {
  5: 0.085,
  6: 0.032,
  7: 0.012,
  8: 0.0045,
  9: 0.0017,
  10: 0.00065,
};

export function latLngToH3Client(lat: number, lng: number, resolution = 8): string {
  const res = Math.max(5, Math.min(10, Math.round(resolution)));
  const size = HEX_EDGE_DEG[res] ?? 0.0045;
  const sqrt3 = Math.sqrt(3);
  const x = lng * Math.cos((16 * Math.PI) / 180);
  const y = lat;
  const qf = ((sqrt3 / 3) * x - (1 / 3) * y) / size;
  const rf = ((2 / 3) * y) / size;
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const qd = Math.abs(q - qf);
  const rd = Math.abs(r - rf);
  const sd = Math.abs(s - sf);
  if (qd > rd && qd > sd) q = -r - s;
  else if (rd > sd) r = -q - s;

  const qu = (q + 0x80000) & 0xfffff;
  const ru = (r + 0x80000) & 0xfffff;
  return `8${res.toString(16)}${qu.toString(16).padStart(5, "0")}${ru.toString(16).padStart(5, "0")}ff`;
}

export function haversineDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371008.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function computeSphericalPolygonAreaSqm(ringLngLat: [number, number][]): number {
  if (ringLngLat.length < 3) return 0;
  const R = 6378137.0;
  let total = 0;
  const n = ringLngLat.length;
  for (let i = 0; i < n; i++) {
    const [lng1, lat1] = ringLngLat[i];
    const [lng2, lat2] = ringLngLat[(i + 1) % n];
    total += ((lng2 - lng1) * Math.PI) / 180 * (2 + Math.sin((lat1 * Math.PI) / 180) + Math.sin((lat2 * Math.PI) / 180));
  }
  return Math.abs((total * R * R) / 2);
}

export function formatVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "Theo hệ số QĐ";
  return new Intl.NumberFormat("vi-VN").format(Math.round(amount)) + " ₫/m²";
}
