import { validateSpectrum, type ColorMeasurement } from "./textile.ts";

export interface QtxColor {
  name: string;
  measurement: ColorMeasurement;
}
const asciiValue = (v: string | null) =>
  !!v && /^[\x20-\x7e]+$/.test(v) && !/[,="\[\]\r\n]/.test(v);
/** 2009 Datacolor 公开规范的最小反射光谱子集；未做接收软件实机认证。 */
export function buildQtx(standard: QtxColor, batches: QtxColor[] = []): string {
  const alias = (color: QtxColor, prefix: string) =>
    asciiValue(color.name)
      ? `${prefix}_${color.name}_${color.measurement.id}`
      : `${prefix}_${color.measurement.id}`;
  const stdName = alias(standard, "STD");
  const section = (color: QtxColor, prefix: "STD" | "BAT", index: number) => {
    const m = color.measurement;
    const spectrum = validateSpectrum(m.spectrum);
    if (spectrum.length < 2) throw new Error("QTX 需要至少两个真实波长点");
    const low = spectrum[0]!.wavelength;
    const interval = spectrum[1]!.wavelength - low;
    if (
      !Number.isInteger(low) ||
      !Number.isInteger(interval) ||
      interval <= 0 ||
      spectrum.some(
        (p, i) => Math.abs(p.wavelength - (low + i * interval)) > 1e-7,
      )
    )
      throw new Error(
        "此 QTX 格式要求整数且等间距的波长；原光谱保留，不自动插值",
      );
    const date = Date.parse(m.measuredAt ?? m.recordedAt);
    if (!Number.isFinite(date))
      throw new Error("QTX 需要有效的测量时间或记录创建时间");
    const lines = [
      `[${prefix === "STD" ? "STANDARD" : "BATCH"}_DATA ${index}]`,
      `STD_NAME=${stdName}`,
    ];
    if (prefix === "BAT") lines.push(`BAT_NAME=${alias(color, "BAT")}`);
    lines.push(
      `${prefix}_DATETIME=${Math.floor(date / 1000)},`,
      `${prefix}_REFLPOINTS=${spectrum.length},`,
      `${prefix}_REFLINTERVAL=${interval},`,
      `${prefix}_REFLLOW=${low},`,
      `${prefix}_R=${spectrum.map((p) => p.reflectance.toString()).join(",")},`,
    );
    if (asciiValue(m.device.model))
      lines.push(`${prefix}_INST_TYPE=${m.device.model}`);
    if (asciiValue(m.device.serial))
      lines.push(`${prefix}_INSTRUMENT_SERIAL_NO=${m.device.serial}`);
    const c = m.conditions;
    const uv =
      c.uv === "UV包含" || c.uv === "UV Inc"
        ? "UV Inc"
        : c.uv === "UV排除" || c.uv === "UV Exc"
          ? "UV Exc"
          : null;
    if (
      ["XLAV", "LAV", "MAV", "SAV", "USAV"].includes(c.aperture ?? "") &&
      ["SCI", "SCE"].includes(c.specular ?? "") &&
      asciiValue(c.geometry) &&
      uv
    )
      lines.push(
        `${prefix}_VIEWING=%R ${c.aperture} ${c.specular} ${c.geometry} ${uv}`,
      );
    // 未核验的 CORD_ILLUM 等字段不杜撰序列化。原 LabCh 与全部条件仍保存在数据库。
    return lines.join("\r\n");
  };
  return (
    [
      section(standard, "STD", 0),
      ...batches.map((b, i) => section(b, "BAT", i)),
    ].join("\r\n\r\n") + "\r\n"
  );
}
