export const CHOSEONG = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const

export const JUNGSEONG = [
  'ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ',
  'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ',
] as const

export const JONGSEONG = [
  null, 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ',
  'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const

export type Choseong = (typeof CHOSEONG)[number]
export type Jungseong = (typeof JUNGSEONG)[number]
export type Jongseong = Exclude<(typeof JONGSEONG)[number], null>

export interface ChoseongButton {
  readonly index: number
  readonly jamo: Choseong
  readonly label: string
  readonly isTense: boolean
  readonly base?: Choseong
}

export interface JungseongButton {
  readonly index: number
  readonly jamo: Jungseong
  readonly label: string
  readonly isCompound: boolean
  readonly components?: readonly [Jungseong, Jungseong]
}

export interface JongseongButton {
  readonly index: number
  readonly jamo: Jongseong
  readonly label: string
  readonly isCluster: boolean
  readonly components?: readonly [BatchimClick, BatchimClick]
}

export const CHOSEONG_BUTTONS = [
  { index: 0, jamo: 'ㄱ', label: '기역', isTense: false },
  { index: 1, jamo: 'ㄲ', label: '쌍기역', isTense: true, base: 'ㄱ' },
  { index: 2, jamo: 'ㄴ', label: '니은', isTense: false },
  { index: 3, jamo: 'ㄷ', label: '디귿', isTense: false },
  { index: 4, jamo: 'ㄸ', label: '쌍디귿', isTense: true, base: 'ㄷ' },
  { index: 5, jamo: 'ㄹ', label: '리을', isTense: false },
  { index: 6, jamo: 'ㅁ', label: '미음', isTense: false },
  { index: 7, jamo: 'ㅂ', label: '비읍', isTense: false },
  { index: 8, jamo: 'ㅃ', label: '쌍비읍', isTense: true, base: 'ㅂ' },
  { index: 9, jamo: 'ㅅ', label: '시옷', isTense: false },
  { index: 10, jamo: 'ㅆ', label: '쌍시옷', isTense: true, base: 'ㅅ' },
  { index: 11, jamo: 'ㅇ', label: '이응', isTense: false },
  { index: 12, jamo: 'ㅈ', label: '지읒', isTense: false },
  { index: 13, jamo: 'ㅉ', label: '쌍지읒', isTense: true, base: 'ㅈ' },
  { index: 14, jamo: 'ㅊ', label: '치읓', isTense: false },
  { index: 15, jamo: 'ㅋ', label: '키읔', isTense: false },
  { index: 16, jamo: 'ㅌ', label: '티읕', isTense: false },
  { index: 17, jamo: 'ㅍ', label: '피읖', isTense: false },
  { index: 18, jamo: 'ㅎ', label: '히읗', isTense: false },
] as const satisfies readonly ChoseongButton[]

export const JUNGSEONG_BUTTONS = [
  { index: 0, jamo: 'ㅏ', label: '아', isCompound: false },
  { index: 1, jamo: 'ㅐ', label: '애', isCompound: false },
  { index: 2, jamo: 'ㅑ', label: '야', isCompound: false },
  { index: 3, jamo: 'ㅒ', label: '얘', isCompound: false },
  { index: 4, jamo: 'ㅓ', label: '어', isCompound: false },
  { index: 5, jamo: 'ㅔ', label: '에', isCompound: false },
  { index: 6, jamo: 'ㅕ', label: '여', isCompound: false },
  { index: 7, jamo: 'ㅖ', label: '예', isCompound: false },
  { index: 8, jamo: 'ㅗ', label: '오', isCompound: false },
  { index: 9, jamo: 'ㅘ', label: '와', isCompound: true, components: ['ㅗ', 'ㅏ'] },
  { index: 10, jamo: 'ㅙ', label: '왜', isCompound: true, components: ['ㅗ', 'ㅐ'] },
  { index: 11, jamo: 'ㅚ', label: '외', isCompound: true, components: ['ㅗ', 'ㅣ'] },
  { index: 12, jamo: 'ㅛ', label: '요', isCompound: false },
  { index: 13, jamo: 'ㅜ', label: '우', isCompound: false },
  { index: 14, jamo: 'ㅝ', label: '워', isCompound: true, components: ['ㅜ', 'ㅓ'] },
  { index: 15, jamo: 'ㅞ', label: '웨', isCompound: true, components: ['ㅜ', 'ㅔ'] },
  { index: 16, jamo: 'ㅟ', label: '위', isCompound: true, components: ['ㅜ', 'ㅣ'] },
  { index: 17, jamo: 'ㅠ', label: '유', isCompound: false },
  { index: 18, jamo: 'ㅡ', label: '으', isCompound: false },
  { index: 19, jamo: 'ㅢ', label: '의', isCompound: true, components: ['ㅡ', 'ㅣ'] },
  { index: 20, jamo: 'ㅣ', label: '이', isCompound: false },
] as const satisfies readonly JungseongButton[]

export const BATCHIM_CLICKS = [
  'ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
] as const

export type BatchimClick = (typeof BATCHIM_CLICKS)[number]

const CLUSTER_COMPONENTS = {
  'ㄳ': ['ㄱ', 'ㅅ'],
  'ㄵ': ['ㄴ', 'ㅈ'],
  'ㄶ': ['ㄴ', 'ㅎ'],
  'ㄺ': ['ㄹ', 'ㄱ'],
  'ㄻ': ['ㄹ', 'ㅁ'],
  'ㄼ': ['ㄹ', 'ㅂ'],
  'ㄽ': ['ㄹ', 'ㅅ'],
  'ㄾ': ['ㄹ', 'ㅌ'],
  'ㄿ': ['ㄹ', 'ㅍ'],
  'ㅀ': ['ㄹ', 'ㅎ'],
  'ㅄ': ['ㅂ', 'ㅅ'],
} as const satisfies Readonly<Record<string, readonly [BatchimClick, BatchimClick]>>

const FINAL_JAMO = JONGSEONG.filter((jamo): jamo is Jongseong => jamo !== null)

export const JONGSEONG_BUTTONS = FINAL_JAMO.map((jamo, offset) => {
  const components = CLUSTER_COMPONENTS[jamo as keyof typeof CLUSTER_COMPONENTS]
  return {
    index: offset + 1,
    jamo,
    label: jamo,
    isCluster: components !== undefined,
    ...(components === undefined ? {} : { components }),
  }
}) satisfies readonly JongseongButton[]
