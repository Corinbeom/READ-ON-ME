// 한글 글꼴에는 이탤릭이 없어 브라우저가 글자를 억지로 기울이므로, 한글이 없는 글자(예: "Read On Me")에만 기울임을 준다.
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;

export function serifAccentFontStyle(text: string | null | undefined, platform: string): 'italic' | 'normal' {
  if (platform === 'android' || !text || HANGUL.test(text)) return 'normal';
  return 'italic';
}
