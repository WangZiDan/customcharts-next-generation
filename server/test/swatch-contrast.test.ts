import assert from "node:assert/strict";
import { test } from "node:test";
import { inkOn } from "../../web/src/visuals/theme.ts";

function luminance(hex: string): number {
  const channels = hex.match(/[0-9a-f]{2}/gi)!.map((channel) => {
    const v = parseInt(channel, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}
function contrast(a: string, b: string): number {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi! + 0.05) / (lo! + 0.05);
}

test("色样中间色、亮色和暗色均使用可读文字", () => {
  for (const color of ["#2C838B", "#757575", "#767676", "#777777", "#ffffff", "#000000", "#ff0000", "#00ff00", "#0000ff"]) {
    assert.ok(contrast(color, inkOn(color)) >= 4.5, color);
  }
  assert.equal(inkOn("#2C838B"), "#000000");
  assert.equal(inkOn("#000000"), "#ffffff");
  assert.equal(inkOn("#ffffff"), "#000000");
});

test("跨 RGB 色域采样的自动文字达到普通文本 4.5:1", () => {
  for (let r = 0; r <= 255; r += 17) {
    for (let g = 0; g <= 255; g += 17) {
      for (let b = 0; b <= 255; b += 17) {
        const color = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
        assert.ok(contrast(color, inkOn(color)) >= 4.5, color);
      }
    }
  }
});
