export function segmentKoreanText(text: string): string[] {
  return text
    .trim()
    .split(/[\s,.;:!?()[\]{}"'“”‘’…、，。！？；：]+/u)
    .map((part) => part.trim())
    .filter(Boolean)
}
