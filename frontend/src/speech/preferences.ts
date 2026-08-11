export const SELECTED_VOICE_STORAGE_KEY = 'korean.selectedVoiceUri'
export const SPEECH_SETTINGS_STORAGE_KEY = 'korean.speechSettings'

export interface PersistedSpeechSettings {
  rate: number
  pitch: number
  volume: number
  mode: 'full-text' | 'per-word'
  repeatCount: number
}

export interface VoicePreferenceStore {
  load(): string | null
  save(voiceUri: string): void
}

export function createVoicePreferenceStore(
  storage: Pick<Storage, 'getItem' | 'setItem'> = window.localStorage,
): VoicePreferenceStore {
  return {
    load: () => storage.getItem(SELECTED_VOICE_STORAGE_KEY),
    save: (voiceUri) => storage.setItem(SELECTED_VOICE_STORAGE_KEY, voiceUri),
  }
}

export interface SpeechSettingsPreferenceStore {
  load(): PersistedSpeechSettings | null
  save(settings: PersistedSpeechSettings): void
}

export function createSpeechSettingsPreferenceStore(
  storage: Pick<Storage, 'getItem' | 'setItem'> = window.localStorage,
): SpeechSettingsPreferenceStore {
  return {
    load: () => {
      try {
        const value = storage.getItem(SPEECH_SETTINGS_STORAGE_KEY)
        return value ? JSON.parse(value) as PersistedSpeechSettings : null
      } catch {
        return null
      }
    },
    save: (settings) => {
      try {
        storage.setItem(SPEECH_SETTINGS_STORAGE_KEY, JSON.stringify(settings))
      } catch {
        // Settings still remain in React state when storage is unavailable.
      }
    },
  }
}
