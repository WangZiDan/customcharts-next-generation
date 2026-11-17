import type { CSSProperties } from 'react';
import type { VisualFormat } from './defaults.ts';

/** Plain text only. Compact reader uses safe alignment, never negative overflow. */
export function PlainText({ text, color, muted, editable }: { text: VisualFormat['text']; color: string; muted: string; editable: boolean }) {
  const alignment = text.valign === 'middle' ? 'center' : text.valign === 'bottom' ? 'flex-end' : 'flex-start';
  const style = {
    fontSize: text.fontSize, color: text.color ?? color, fontWeight: text.bold ? 650 : 400,
    textAlign: text.align as CSSProperties['textAlign'], justifyContent: alignment,
    '--reading-text-alignment': alignment === 'flex-start' ? alignment : `safe ${alignment}`,
  } as CSSProperties;
  return <div className="text-visual" style={style}>
    {text.content ? <div>{text.content}</div> : editable ? <div style={{ color: muted, fontWeight: 400 }}>在右侧「格式」里输入文字</div> : null}
  </div>;
}
