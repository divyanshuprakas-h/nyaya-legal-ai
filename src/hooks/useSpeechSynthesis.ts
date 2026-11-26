import { useState, useEffect, useRef, useCallback } from 'react';

interface UseSpeechSynthesisProps {
  onSpeakStart?: () => void;
  onSpeakEnd?: () => void;
}

export interface SpeakOptions {
  voice?: SpeechSynthesisVoice | null;
  rate?: number;
  pitch?: number;
  lang?: string;
}

interface QueueItem {
  text: string;
  options: SpeakOptions;
}

export function cleanTextForSpeech(rawText: string): string {
  return rawText
    .replace(/```[\s\S]*?```/g, ' ') // Fenced code blocks
    .replace(/`[^`]*`/g, '') // Inline code
    .replace(/https?:\/\/\S+/g, '') // Bare URLs
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Markdown links
    .replace(/\*\*(.*?)\*\*/g, '$1') // Bold
    .replace(/\*(.*?)\*/g, '$1') // Italic
    .replace(/#{1,6}\s+/g, '') // Headings
    .replace(/^>\s?/gm, '') // Blockquotes
    .replace(/[-*•]\s+/g, '') // Bullet marks
    .replace(/===.*?===/g, '') // Dividers
    .replace(/[|_]{1,2}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function useSpeechSynthesis({
  onSpeakStart,
  onSpeakEnd,
}: UseSpeechSynthesisProps = {}) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechEnergy, setSpeechEnergy] = useState(0);

  const speechOutputAvailable =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const animFrameRef = useRef<number | null>(null);
  const onStartRef = useRef(onSpeakStart);
  const onEndRef = useRef(onSpeakEnd);
  const queueRef = useRef<QueueItem[]>([]);
  const isQueuePlayingRef = useRef(false);
  const generationIdRef = useRef(0);

  useEffect(() => {
    onStartRef.current = onSpeakStart;
    onEndRef.current = onSpeakEnd;
  }, [onSpeakStart, onSpeakEnd]);

  useEffect(() => {
    const updateVoices = () => {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;

      const available = window.speechSynthesis.getVoices();
      if (!available || available.length === 0) return;

      setVoices(available);

      const priorityNames = [
        'Google US English',
        'Google UK English Female',
        'Samantha (Enhanced)',
        'Samantha',
        'Rishi',
        'Veena',
        'Karen',
        'Daniel',
        'Victoria',
        'Microsoft Jenny Online (Natural)',
        'Natural',
      ];

      let bestMatch: SpeechSynthesisVoice | null = null;
      for (const name of priorityNames) {
        const found = available.find(
          (v) => v.name.toLowerCase().includes(name.toLowerCase()) && v.lang.startsWith('en')
        );
        if (found) {
          bestMatch = found;
          break;
        }
      }

      if (!bestMatch) {
        bestMatch =
          available.find((v) => v.lang === 'en-IN') ||
          available.find((v) => v.lang.startsWith('en')) ||
          available[0];
      }

      setSelectedVoice(bestMatch);
    };

    updateVoices();

    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  const stopSpeechWaveSimulation = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    setSpeechEnergy(0);
  }, []);

  const startSpeechWaveSimulation = useCallback(() => {
    if (animFrameRef.current) return;
    let phase = 0;
    const animate = () => {
      phase += 0.12;
      const base = 0.5 + 0.35 * Math.sin(phase) + 0.15 * Math.cos(phase * 2.3);
      const jitter = (Math.random() - 0.5) * 0.15;
      const energy = Math.max(0.15, Math.min(1.0, base + jitter));
      setSpeechEnergy(energy);
      animFrameRef.current = requestAnimationFrame(animate);
    };
    animate();
  }, []);

  const pickVoiceForLang = useCallback(
    (lang?: string, explicitVoice?: SpeechSynthesisVoice | null) => {
      if (explicitVoice) return explicitVoice;
      if (lang && lang.startsWith('hi')) {
        const hiVoice = voices.find((v) => v.lang.toLowerCase().startsWith('hi'));
        if (hiVoice) return hiVoice;
      }
      if (lang && lang === 'en-IN') {
        const inVoice = voices.find((v) => v.lang.toLowerCase() === 'en-in');
        if (inVoice) return inVoice;
      }
      return selectedVoice;
    },
    [selectedVoice, voices]
  );

  const playNextInQueue = useCallback(
    (expectedGenId: number) => {
      if (typeof window === 'undefined' || !window.speechSynthesis) {
        isQueuePlayingRef.current = false;
        return;
      }
      if (expectedGenId !== generationIdRef.current) return;

      const next = queueRef.current.shift();
      if (!next) {
        isQueuePlayingRef.current = false;
        setIsSpeaking(false);
        stopSpeechWaveSimulation();
        onEndRef.current?.();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(next.text);
      const voiceToUse = pickVoiceForLang(next.options.lang, next.options.voice);
      if (voiceToUse) {
        utterance.voice = voiceToUse;
      }
      if (next.options.lang) {
        utterance.lang = next.options.lang;
      }
      utterance.rate = next.options.rate ?? 1.0;
      utterance.pitch = next.options.pitch ?? 1.0;

      utterance.onstart = () => {
        if (expectedGenId !== generationIdRef.current) return;
        setIsSpeaking(true);
        startSpeechWaveSimulation();
        onStartRef.current?.();
      };

      utterance.onend = () => {
        if (expectedGenId !== generationIdRef.current) return;
        playNextInQueue(expectedGenId);
      };

      utterance.onerror = (e) => {
        if (e.error !== 'interrupted' && e.error !== 'canceled') {
          console.warn('Speech synthesis error:', e);
        }
        if (expectedGenId !== generationIdRef.current) return;
        playNextInQueue(expectedGenId);
      };

      window.speechSynthesis.speak(utterance);
    },
    [pickVoiceForLang, startSpeechWaveSimulation, stopSpeechWaveSimulation]
  );

  const stop = useCallback(() => {
    generationIdRef.current += 1;
    queueRef.current = [];
    isQueuePlayingRef.current = false;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    stopSpeechWaveSimulation();
  }, [stopSpeechWaveSimulation]);

  const speak = useCallback(
    (text: string, options: SpeakOptions = {}) => {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;

      stop();
      const cleaned = cleanTextForSpeech(text);
      if (!cleaned) return;

      const genId = generationIdRef.current;
      queueRef.current.push({ text: cleaned, options });
      isQueuePlayingRef.current = true;
      playNextInQueue(genId);
    },
    [playNextInQueue, stop]
  );

  const enqueueSentence = useCallback(
    (sentence: string, options: SpeakOptions = {}) => {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;
      const cleaned = cleanTextForSpeech(sentence);
      if (!cleaned) return;

      queueRef.current.push({ text: cleaned, options });
      if (!isQueuePlayingRef.current) {
        isQueuePlayingRef.current = true;
        playNextInQueue(generationIdRef.current);
      }
    },
    [playNextInQueue]
  );

  const pause = useCallback(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.pause();
    }
  }, []);

  const resume = useCallback(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.resume();
    }
  }, []);

  useEffect(() => {
    return () => {
      generationIdRef.current += 1;
      queueRef.current = [];
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      stopSpeechWaveSimulation();
    };
  }, [stopSpeechWaveSimulation]);

  return {
    voices,
    selectedVoice,
    setSelectedVoice,
    isSpeaking,
    speechEnergy,
    speechOutputAvailable,
    speak,
    enqueueSentence,
    stop,
    pause,
    resume,
  };
}
