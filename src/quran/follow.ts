import type { Segment } from './content';

export type RecitationLine = { text: string; y: number; height: number };

export function activeSegment(segments: Segment[], seconds: number) {
  const ms = seconds * 1000;
  return segments.find((segment, index) => {
    const next = segments[index + 1];
    // Smooth the source's tiny inter-word gaps without covering untimed words or pauses.
    const end = next && next[0] === segment[1] && next[2] - segment[3] <= 20 ? next[2] : segment[3];
    return segment[2] <= ms && ms < end;
  });
}

// Native line layout can omit spaces and insert bidi controls at line breaks.
const layoutText = (text: string) => text.normalize('NFC').replace(/[\s\p{Bidi_Control}]/gu, '');

export function lineForWord(text: string, index: number, lines: RecitationLine[]) {
  const originalOffset = Array.from(text.matchAll(/\S+/gu))[index]?.index;
  if (originalOffset === undefined) return undefined;
  const wordOffset = layoutText(text.slice(0, originalOffset)).length;
  const source = layoutText(text);

  let cursor = 0;
  let match: RecitationLine | undefined;
  for (const line of lines) {
    const visible = layoutText(line.text);
    if (!visible) continue;

    if (!source.startsWith(visible, cursor)) return undefined;
    const end = cursor + visible.length;
    if (cursor <= wordOffset && wordOffset < end) match = line;
    cursor = end;
  }
  return cursor === source.length ? match : undefined;
}

export function scrollForLine(
  offset: number,
  viewportHeight: number,
  lineTop: number,
  lineHeight: number,
) {
  if (viewportHeight <= 0 || lineHeight <= 0) return undefined;
  const upper = Math.min(18, viewportHeight * 0.12);
  const lower = viewportHeight - upper;
  const delta = lineTop < upper || lineHeight > lower - upper
    ? lineTop - upper
    : Math.max(0, lineTop + lineHeight - lower);
  if (Math.abs(delta) < 2) return undefined;
  const target = Math.max(0, offset + delta);
  return target === offset ? undefined : target;
}
