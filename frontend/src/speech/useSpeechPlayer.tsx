/* oxlint-disable react/only-export-components -- Public provider and hooks form one speech facade. */
import {
  createContext,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { createBrowserSpeechAdapter } from './adapter'
import {
  SpeechController,
  type PlaybackMode,
  type SpeechState,
} from './controller'
import {
  createSpeechSettingsPreferenceStore,
  type PersistedSpeechSettings,
  type SpeechSettingsPreferenceStore,
} from './preferences'

export const DEFAULT_SPEECH_SETTINGS: PersistedSpeechSettings = {
  rate: 0.85,
  pitch: 1,
  volume: 1,
  mode: 'full-text',
  repeatCount: 1,
}

const INITIAL_STATE: SpeechState = {
  status: 'loading',
  voices: [],
  selectedVoiceUri: null,
  error: null,
}

export interface SpeechPlayer {
  state: SpeechState
  settings: PersistedSpeechSettings
  supported: boolean
  play(text: string): boolean
  pause(): void
  resume(): void
  stop(): void
  replay(): boolean
  selectVoice(voiceUri: string): boolean
  setRate(value: number): void
  setPitch(value: number): void
  setVolume(value: number): void
  setMode(value: PlaybackMode): void
  setRepeatCount(value: number): void
}

export interface SpeechPlayerProviderProps extends PropsWithChildren {
  controller?: SpeechController | null
  settingsStore?: SpeechSettingsPreferenceStore
}

const SpeechPlayerContext = createContext<SpeechPlayer | null>(null)

export function SpeechPlayerProvider({
  children,
  controller: suppliedController,
  settingsStore,
}: SpeechPlayerProviderProps) {
  const player = useSpeechPlayerController(suppliedController, settingsStore)
  return (
    <SpeechPlayerContext.Provider value={player}>
      {children}
    </SpeechPlayerContext.Provider>
  )
}

export function useSpeechPlayer(): SpeechPlayer {
  const player = useContext(SpeechPlayerContext)
  if (!player) {
    throw new Error('useSpeechPlayer must be used inside SpeechPlayerProvider.')
  }
  return player
}

export function useOptionalSpeechPlayer(): SpeechPlayer | null {
  return useContext(SpeechPlayerContext)
}

export function useSpeechPlayerController(
  suppliedController?: SpeechController | null,
  suppliedSettingsStore?: SpeechSettingsPreferenceStore,
): SpeechPlayer {
  const supported =
    Boolean(suppliedController) ||
    (typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      'SpeechSynthesisUtterance' in window)
  const controller = useMemo(() => {
    if (suppliedController !== undefined) return suppliedController
    return supported
      ? new SpeechController(createBrowserSpeechAdapter(), {
          voiceDiscoveryTimeoutMs: 1500,
        })
      : null
  }, [suppliedController, supported])
  const settingsStore = useMemo(
    () => suppliedSettingsStore ?? createSpeechSettingsPreferenceStore(),
    [suppliedSettingsStore],
  )
  const [state, setState] = useState<SpeechState>(INITIAL_STATE)
  const [settings, setSettings] = useState<PersistedSpeechSettings>(() => ({
    ...DEFAULT_SPEECH_SETTINGS,
    ...settingsStore.load(),
  }))

  useEffect(() => {
    if (!controller) {
      setState({
        status: 'error',
        voices: [],
        selectedVoiceUri: null,
        error: 'Speech synthesis is not supported by this browser.',
      })
      return
    }

    const unsubscribe = controller.subscribe((nextState) =>
      setState(nextState as SpeechState),
    )
    void controller.initialize()
    return () => {
      unsubscribe()
      controller.stop()
    }
  }, [controller])

  const updateSetting = <Key extends keyof PersistedSpeechSettings>(
    key: Key,
    value: PersistedSpeechSettings[Key],
  ) => {
    setSettings((current) => {
      const next = { ...current, [key]: value }
      settingsStore.save(next)
      return next
    })
  }

  return {
    state,
    settings,
    supported,
    play: (text) => controller?.play(text, settings) ?? false,
    pause: () => controller?.pause(),
    resume: () => controller?.resume(),
    stop: () => controller?.stop(),
    replay: () => controller?.replay() ?? false,
    selectVoice: (voiceUri) => controller?.selectVoice(voiceUri) ?? false,
    setRate: (value) => updateSetting('rate', value),
    setPitch: (value) => updateSetting('pitch', value),
    setVolume: (value) => updateSetting('volume', value),
    setMode: (value) => updateSetting('mode', value),
    setRepeatCount: (value) => updateSetting('repeatCount', value),
  }
}
