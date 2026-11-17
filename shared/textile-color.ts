import type { ColorMeasurement } from "./textile.ts";
type Lab = ColorMeasurement["lab"];
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const cos = (degrees: number) => Math.cos(radians(degrees));
const sin = (degrees: number) => Math.sin(radians(degrees));
const hue = (a: number, b: number) =>
  ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

/** CIEDE2000，参数因子 kL=kC=kH=1；用原作者测试对验证。 */
export function deltaE00(one: Lab, two: Lab): number | null {
  if ([one.l, one.a, one.b, two.l, two.a, two.b].some((v) => v === null))
    return null;
  const [l1, a1, b1, l2, a2, b2] = [
    one.l!,
    one.a!,
    one.b!,
    two.l!,
    two.a!,
    two.b!,
  ];
  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cm = (c1 + c2) / 2;
  const g = (1 - Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7))) / 2;
  const ap1 = a1 * (1 + g);
  const ap2 = a2 * (1 + g);
  const cp1 = Math.hypot(ap1, b1);
  const cp2 = Math.hypot(ap2, b2);
  const h1 = cp1 < 1e-12 ? 0 : hue(ap1, b1);
  const h2 = cp2 < 1e-12 ? 0 : hue(ap2, b2);
  const dl = l2 - l1;
  const dc = cp2 - cp1;
  let dh = h2 - h1;
  if (cp1 * cp2 === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(cp1 * cp2) * sin(dh / 2);
  const lm = (l1 + l2) / 2;
  const cpm = (cp1 + cp2) / 2;
  let hm = h1 + h2;
  if (cp1 * cp2 !== 0)
    hm =
      Math.abs(h1 - h2) <= 180
        ? hm / 2
        : hm < 360
          ? (hm + 360) / 2
          : (hm - 360) / 2;
  const t =
    1 -
    0.17 * cos(hm - 30) +
    0.24 * cos(2 * hm) +
    0.32 * cos(3 * hm + 6) -
    0.2 * cos(4 * hm - 63);
  const sl = 1 + (0.015 * (lm - 50) ** 2) / Math.sqrt(20 + (lm - 50) ** 2);
  const sc = 1 + 0.045 * cpm;
  const sh = 1 + 0.015 * cpm * t;
  const rt =
    -2 *
    Math.sqrt(cpm ** 7 / (cpm ** 7 + 25 ** 7)) *
    sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)));
  return Math.sqrt(
    (dl / sl) ** 2 +
      (dc / sc) ** 2 +
      (dH / sh) ** 2 +
      (((rt * dc) / sc) * dH) / sh,
  );
}

/** 明确为D65/2°的Lab才用D65参考白作屏幕近似；其余须提供原始RGB。 */
export function measurementColor(m: ColorMeasurement | null): string | null {
  if (!m) return null;
  if (m.displayColor) return m.displayColor;
  if (
    m.conditions.illuminant?.toUpperCase() !== "D65" ||
    !["2", "2°"].includes(m.conditions.observer ?? "") ||
    [m.lab.l, m.lab.a, m.lab.b].some((v) => v === null)
  )
    return null;
  const fy = (m.lab.l! + 16) / 116;
  const fx = fy + m.lab.a! / 500;
  const fz = fy - m.lab.b! / 200;
  const f = (v: number) =>
    v ** 3 > 216 / 24389 ? v ** 3 : (116 * v - 16) / (24389 / 27);
  const x = 0.95047 * f(fx);
  const y = f(fy);
  const z = 1.08883 * f(fz);
  const linear = [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ];
  return (
    "#" +
    linear
      .map((v) =>
        Math.round(
          Math.max(
            0,
            Math.min(
              1,
              v <= 0.0031308
                ? 12.92 * v
                : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055,
            ),
          ) * 255,
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
