import React, { useState, useEffect } from 'react';
import { X, Settings, Volume2, Key, Check, Play } from 'lucide-react';
import { AppSettings } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (settings: AppSettings) => void;
  voices: SpeechSynthesisVoice[];
  onTestVoice: (voice: SpeechSynthesisVoice | null, rate: number, pitch: number) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  voices,
  onTestVoice,
}) => {
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [savedBadge, setSavedBadge] = useState(false);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = () => {
    onSaveSettings(localSettings);
    setSavedBadge(true);
    setTimeout(() => {
      setSavedBadge(false);
      onClose();
    }, 500);
  };

  const selectedVoiceObj = voices.find((v) => v.voiceURI === localSettings.voiceURI) || null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-[#12141a] border border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-[#151820]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-white">
              <Settings className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="settings-modal-title" className="text-base font-bold text-white">
                Voice &amp; Assistant Preferences
              </h2>
              <p className="text-xs text-white/60">Speech rate, voice selection, and optional external model key</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice preferences"
            className="p-2 text-white/60 hover:text-white rounded-lg hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-6 text-sm text-[#e5e5e5]">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-white/80 font-semibold text-xs uppercase tracking-wider">
                <Volume2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <span>Spoken Output</span>
              </div>
              <button
                type="button"
                onClick={() => onTestVoice(selectedVoiceObj, localSettings.voiceRate, localSettings.voicePitch)}
                className="text-xs px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/15 transition inline-flex items-center gap-1.5 font-medium"
              >
                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>Test Voice</span>
              </button>
            </div>

            <div>
              <label htmlFor="settings-voice-select" className="block text-xs text-white/75 font-medium mb-1">
                Voice Profile
              </label>
              <select
                id="settings-voice-select"
                value={localSettings.voiceURI}
                onChange={(e) => setLocalSettings({ ...localSettings, voiceURI: e.target.value })}
                className="w-full bg-black/50 border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
              >
                <option value="">Browser Default Voice</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="settings-rate-range" className="flex justify-between text-xs text-white/75 mb-1">
                  <span>Speech Rate</span>
                  <span className="font-mono text-white font-semibold">{localSettings.voiceRate}x</span>
                </label>
                <input
                  id="settings-rate-range"
                  type="range"
                  min="0.75"
                  max="1.3"
                  step="0.05"
                  value={localSettings.voiceRate}
                  onChange={(e) => setLocalSettings({ ...localSettings, voiceRate: parseFloat(e.target.value) })}
                  className="w-full accent-sky-400 h-1.5 bg-white/15 rounded-lg cursor-pointer"
                />
              </div>

              <div>
                <label htmlFor="settings-pitch-range" className="flex justify-between text-xs text-white/75 mb-1">
                  <span>Pitch</span>
                  <span className="font-mono text-white font-semibold">{localSettings.voicePitch}x</span>
                </label>
                <input
                  id="settings-pitch-range"
                  type="range"
                  min="0.8"
                  max="1.2"
                  step="0.05"
                  value={localSettings.voicePitch}
                  onChange={(e) => setLocalSettings({ ...localSettings, voicePitch: parseFloat(e.target.value) })}
                  className="w-full accent-sky-400 h-1.5 bg-white/15 rounded-lg cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="h-px bg-white/10" />

          <div className="space-y-3.5">
            <div className="flex items-center gap-2 text-white/80 font-semibold text-xs uppercase tracking-wider">
              <Key className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <span>AI Assistant Engine</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'local', label: 'NYAYA Local Guide', badge: 'Offline / Built-in' },
                { id: 'gemini', label: 'Google Gemini', badge: 'External API Key' },
                { id: 'openai', label: 'OpenAI GPT', badge: 'External API Key' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setLocalSettings({ ...localSettings, selectedProvider: p.id as any })}
                  className={`p-2.5 rounded-xl text-left border transition ${
                    localSettings.selectedProvider === p.id
                      ? 'border-white bg-white text-black'
                      : 'border-white/15 bg-black/40 text-white/75 hover:border-white/30'
                  }`}
                >
                  <div className="text-xs font-semibold">{p.label}</div>
                  <div className={`text-[10px] mt-0.5 ${localSettings.selectedProvider === p.id ? 'text-neutral-700' : 'text-white/50'}`}>
                    {p.badge}
                  </div>
                </button>
              ))}
            </div>

            <div className="rounded-xl bg-black/40 border border-white/10 p-3 text-xs text-white/75 leading-relaxed">
              AI provider credentials are managed exclusively on the server via environment configuration (<code className="text-sky-300">GEMINI_API_KEY</code> / <code className="text-sky-300">OPENAI_API_KEY</code>). Browser-side API keys are disabled for security.
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-white/10 bg-[#151820] flex items-center justify-between">
          <span className="text-xs text-white/50">Server-managed credentials</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-white/75 hover:text-white rounded-lg border border-white/15 hover:bg-white/10 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 text-xs font-semibold text-black bg-white hover:bg-neutral-200 rounded-lg transition inline-flex items-center gap-1.5"
            >
              {savedBadge && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{savedBadge ? 'Saved' : 'Save Preferences'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
