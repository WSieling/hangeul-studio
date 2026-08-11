import { useState } from 'react'
import {
  SpeechPlayerProvider,
  useOptionalSpeechPlayer,
  useSpeechPlayer,
  type SpeechPlayer,
} from '../../speech'
import { Modal } from '../common'
import './SpeechControls.css'

export interface SpeechControlsProps {
  text: string
  compact?: boolean
}

export function SpeechControls(props: SpeechControlsProps) {
  const sharedPlayer = useOptionalSpeechPlayer()
  return sharedPlayer ? (
    <SpeechControlsContent {...props} player={sharedPlayer} />
  ) : (
    <SpeechPlayerProvider>
      <SpeechControlsWithPlayer {...props} />
    </SpeechPlayerProvider>
  )
}

function SpeechControlsWithPlayer(props: SpeechControlsProps) {
  return <SpeechControlsContent {...props} player={useSpeechPlayer()} />
}

interface SpeechControlsContentProps extends SpeechControlsProps {
  player: SpeechPlayer
}

export function SpeechControlsContent({
  text,
  compact = false,
  player,
}: SpeechControlsContentProps) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { state } = player
  const isPlaying = state.status === 'playing'
  const isPaused = state.status === 'paused'
  const canPlay =
    player.supported &&
    state.voices.length > 0 &&
    text.trim().length > 0 &&
    !isPlaying

  return (
    <section
      className={`speech-controls${compact ? ' speech-controls--compact' : ''}`}
      aria-labelledby={compact ? undefined : 'speech-heading'}
    >
      {!compact && <h2 id="speech-heading">Listen</h2>}
      <div className="speech-controls__actions">
        <IconButton
          icon="gear"
          label="Speech settings"
          onClick={() => setSettingsOpen(true)}
        />
        <IconButton
          icon="play"
          label="Play"
          onClick={() => player.play(text)}
          disabled={!canPlay}
        />
        <IconButton
          icon="pause"
          label="Pause"
          onClick={player.pause}
          disabled={!isPlaying}
        />
        <IconButton
          icon="resume"
          label="Resume"
          onClick={player.resume}
          disabled={!isPaused}
        />
        <IconButton
          icon="stop"
          label="Stop"
          onClick={player.stop}
          disabled={!isPlaying && !isPaused}
        />
        <IconButton
          icon="replay"
          label="Replay"
          onClick={player.replay}
          disabled={!player.supported || state.status === 'loading'}
        />
      </div>

      <p className="speech-controls__status" aria-live="polite">
        {state.error ?? `Speech status: ${state.status}`}
      </p>

      {settingsOpen && (
        <SpeechSettingsModal
          player={player}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </section>
  )
}

interface SpeechSettingsModalProps {
  player: SpeechPlayer
  onClose(): void
}

function SpeechSettingsModal({ player, onClose }: SpeechSettingsModalProps) {
  const { settings, state } = player

  return (
    <Modal
      title="Speech settings"
      closeLabel="Close speech settings"
      className="speech-modal"
      onClose={onClose}
    >
      <div className="speech-modal__fields">
          <label>
            Korean voice
            <select
              value={state.selectedVoiceUri ?? ''}
              onChange={(event) => player.selectVoice(event.target.value)}
              disabled={state.voices.length === 0}
            >
              {state.voices.length === 0 && <option value="">Unavailable</option>}
              {state.voices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>
                  {voice.name || 'Unnamed Korean voice'} — {voice.lang}
                  {voice.localService ? ' (local)' : ' (online)'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Playback mode
            <select
              value={settings.mode}
              onChange={(event) =>
                player.setMode(event.target.value as 'full-text' | 'per-word')
              }
            >
              <option value="full-text">Full text</option>
              <option value="per-word">Word by word</option>
            </select>
          </label>
          <label>
            Repeat
            <select
              value={settings.repeatCount}
              onChange={(event) => player.setRepeatCount(Number(event.target.value))}
            >
              {[1, 2, 3, 4, 5].map((count) => (
                <option key={count} value={count}>{count}×</option>
              ))}
            </select>
          </label>
          <RangeControl label="Rate" min={0.5} max={1.5} step={0.05}
            value={settings.rate} onChange={player.setRate} />
          <RangeControl label="Pitch" min={0.5} max={1.5} step={0.05}
            value={settings.pitch} onChange={player.setPitch} />
          <RangeControl label="Volume" min={0} max={1} step={0.05}
            value={settings.volume} onChange={player.setVolume} />
      </div>
    </Modal>
  )
}

interface IconButtonProps {
  icon: 'gear' | 'play' | 'pause' | 'resume' | 'stop' | 'replay'
  label: string
  onClick(): void
  disabled?: boolean
}

function IconButton({ icon, label, onClick, disabled }: IconButtonProps) {
  return (
    <button type="button" className="speech-controls__icon-button"
      aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      <Icon name={icon} />
    </button>
  )
}

function Icon({ name }: { name: IconButtonProps['icon'] }) {
  const paths = {
    gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
    play: <path d="m8 5 11 7-11 7Z" />,
    pause: <><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></>,
    resume: <path d="m8 5 11 7-11 7Z" />,
    stop: <path d="M6 6h12v12H6z" />,
    replay: <><path d="M4 10a8 8 0 1 1 2 7" /><path d="M4 4v6h6" /></>,
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{paths[name]}</svg>
}

interface RangeControlProps {
  label: string
  min: number
  max: number
  step: number
  value: number
  onChange(value: number): void
}

function RangeControl({ label, min, max, step, value, onChange }: RangeControlProps) {
  return (
    <label>
      <span>{label} <output>{value.toFixed(2)}</output></span>
      <input aria-label={label} type="range" min={min} max={max} step={step} value={value}
        onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  )
}
