import { useState, useEffect, useRef, useCallback } from 'react';

export type SpeechLang = 'en-IN' | 'hi-IN';

export type SpeechErrorCode =
  | 'unsupported'
  | 'not-allowed'
  | 'service-not-allowed'
  | 'audio-capture'
  | 'no-speech'
  | 'network'
  | 'aborted'
  | 'unknown';

interface SpeechRecognitionProps {
  onResult?: (transcript: string) => void;
  onFinalTranscript?: (transcript: string) => void;
  onTranscriptReady?: (transcript: string) => void;
  onError?: (error: string, code: SpeechErrorCode) => void;
  silenceTimeoutMs?: number;
  lang?: SpeechLang | string;
  handsFreeMode?: boolean;
}

const ERROR_MESSAGES: Record<SpeechErrorCode, string> = {
  unsupported:
    'Voice input is not supported in this browser. You can still type your message below.',
  'not-allowed':
    'Microphone permission was denied. Allow microphone access in your browser settings to speak.',
  'service-not-allowed':
    'Speech recognition service is blocked by your browser or device policy.',
  'audio-capture':
    'No microphone was detected. Connect or enable a microphone and try again.',
  'no-speech':
    'No speech was detected. Try speaking closer to your microphone or type your message.',
  network:
    'Voice recognition lost its network connection. Check your connection or type instead.',
  aborted: 'Voice listening was stopped.',
  unknown: 'Voice recognition encountered an issue. Please try again or type instead.',
};

function normalizeBoundaryWord(w: string): string {
  return w.toLowerCase().replace(/^[.,!?;:'"()]+|[.,!?;:'"()]+$/g, '');
}

/**
 * Merges an incoming speech chunk onto an existing finalized transcript without
 * duplicating overlapping words at recognition restart boundaries or dropping words.
 * Preserves exact casing, numbers, dates, names, and legal terms.
 */
export function mergeTranscriptWithDedupe(existing: string, incoming: string): string {
  const cleanExisting = existing.replace(/\s+/g, ' ').trim();
  const cleanIncoming = incoming.replace(/\s+/g, ' ').trim();
  if (!cleanExisting) {
    return cleanIncoming.charAt(0).toUpperCase() + cleanIncoming.slice(1);
  }
  if (!cleanIncoming) return cleanExisting;

  const existingWords = cleanExisting.split(' ');
  const incomingWords = cleanIncoming.split(' ');
  const maxOverlap = Math.min(6, existingWords.length, incomingWords.length);

  let overlapCount = 0;
  for (let len = maxOverlap; len >= 1; len--) {
    let allMatch = true;
    for (let i = 0; i < len; i++) {
      const a = normalizeBoundaryWord(existingWords[existingWords.length - len + i]);
      const b = normalizeBoundaryWord(incomingWords[i]);
      if (!a || a !== b) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      overlapCount = len;
      break;
    }
  }

  const remaining = incomingWords.slice(overlapCount);
  if (remaining.length === 0) return cleanExisting;

  const endsWithSentencePunct = /[.!?।]$/.test(cleanExisting);
  const tail = remaining.join(' ');
  const formattedTail = endsWithSentencePunct
    ? tail.charAt(0).toUpperCase() + tail.slice(1)
    : tail;

  return `${cleanExisting} ${formattedTail}`.replace(/\s+/g, ' ').trim();
}

export function useSpeechRecognition({
  onResult,
  onFinalTranscript,
  onTranscriptReady,
  onError,
  silenceTimeoutMs = 4000,
  lang = 'en-IN',
  handsFreeMode = false,
}: SpeechRecognitionProps = {}) {
  const [isListening, setIsListening] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isSupported, setIsSupported] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [errorCode, setErrorCode] = useState<SpeechErrorCode | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isUncertain, setIsUncertain] = useState(false);

  const recognitionRef = useRef<any>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isListeningRef = useRef(false);
  const isPausedRef = useRef(false);
  const finalTranscriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const handsFreeRef = useRef(handsFreeMode);
  const silenceTimeoutRef = useRef(silenceTimeoutMs);
  const langRef = useRef(lang);

  const onResultRef = useRef(onResult);
  const onFinalTranscriptRef = useRef(onFinalTranscript);
  const onTranscriptReadyRef = useRef(onTranscriptReady);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    onTranscriptReadyRef.current = onTranscriptReady;
  }, [onTranscriptReady]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    handsFreeRef.current = handsFreeMode;
  }, [handsFreeMode]);

  useEffect(() => {
    silenceTimeoutRef.current = silenceTimeoutMs;
  }, [silenceTimeoutMs]);

  useEffect(() => {
    langRef.current = lang;
    if (recognitionRef.current) {
      recognitionRef.current.lang = lang;
    }
  }, [lang]);

  // Audio analyser refs for volume visualization
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopAudioMonitoring = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      if (audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
      }
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    setAudioLevel(0);
  }, []);

  const teardownRecognition = useCallback(() => {
    clearSilenceTimer();
    isListeningRef.current = false;
    isPausedRef.current = false;
    setIsListening(false);
    setIsPaused(false);
    stopAudioMonitoring();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore if already stopped
      }
    }
  }, [clearSilenceTimer, stopAudioMonitoring]);

  const commitSpeech = useCallback(
    (autoSend = handsFreeRef.current) => {
      clearSilenceTimer();
      const combined = mergeTranscriptWithDedupe(
        finalTranscriptRef.current,
        interimTranscriptRef.current
      );

      teardownRecognition();

      if (combined) {
        if (autoSend && onResultRef.current) {
          onResultRef.current(combined);
        } else if (onTranscriptReadyRef.current) {
          onTranscriptReadyRef.current(combined);
        } else if (onResultRef.current) {
          onResultRef.current(combined);
        }
        onFinalTranscriptRef.current?.(combined);
      }

      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      setTranscript('');
      setInterimTranscript('');
      setIsUncertain(false);
    },
    [clearSilenceTimer, teardownRecognition]
  );

  const resetSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      const combined = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`
        .replace(/\s+/g, ' ')
        .trim();
      if (combined) {
        commitSpeech(handsFreeRef.current);
      }
    }, silenceTimeoutRef.current);
  }, [clearSilenceTimer, commitSpeech]);

  const startAudioMonitoring = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isListeningRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const audioContext = new AudioCtx();
      audioContextRef.current = audioContext;

      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const updateLevel = () => {
        if (!analyserRef.current || !isListeningRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const average = sum / bufferLength;
        setAudioLevel(Math.min(1, average / 64));
        animationFrameRef.current = requestAnimationFrame(updateLevel);
      };

      updateLevel();
    } catch {
      // SpeechRecognition will still report permission/device errors if needed
    }
  }, []);

  useEffect(() => {
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setIsSupported(false);
      return;
    }

    setIsSupported(true);
    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = langRef.current;

    recognition.onresult = (event: any) => {
      if (!isListeningRef.current || isPausedRef.current) return;

      let interim = '';
      let newFinal = '';
      let lowConfidenceSeen = false;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const alt = event.results[i][0];
        const piece = alt?.transcript || '';
        const confidence = typeof alt?.confidence === 'number' ? alt.confidence : 1;
        if (confidence > 0 && confidence < 0.65) {
          lowConfidenceSeen = true;
        }
        if (event.results[i].isFinal) {
          newFinal += `${piece} `;
        } else {
          interim += piece;
        }
      }

      if (lowConfidenceSeen) {
        setIsUncertain(true);
      }

      if (newFinal.trim()) {
        finalTranscriptRef.current = mergeTranscriptWithDedupe(
          finalTranscriptRef.current,
          newFinal
        );
        setTranscript(finalTranscriptRef.current);
      }

      interimTranscriptRef.current = interim.trim();
      setInterimTranscript(interim.trim());

      resetSilenceTimer();
    };

    recognition.onerror = (event: any) => {
      const rawError = String(event?.error || 'unknown') as SpeechErrorCode;
      const code: SpeechErrorCode =
        rawError in ERROR_MESSAGES ? rawError : 'unknown';

      if (code === 'aborted') {
        return;
      }

      const message = ERROR_MESSAGES[code];
      setErrorCode(code);
      setErrorMessage(message);

      if (code === 'no-speech') {
        // Keep any already captured text ready if present; otherwise stop cleanly
        const captured = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`
          .replace(/\s+/g, ' ')
          .trim();
        if (captured) {
          commitSpeech(false);
          return;
        }
      }

      teardownRecognition();
      if (onErrorRef.current) {
        onErrorRef.current(message, code);
      }
    };

    recognition.onend = () => {
      if (isListeningRef.current && !isPausedRef.current) {
        try {
          recognition.lang = langRef.current;
          recognition.start();
        } catch {
          teardownRecognition();
        }
      } else if (!isPausedRef.current) {
        stopAudioMonitoring();
      }
    };

    recognitionRef.current = recognition;

    return () => {
      clearSilenceTimer();
      isListeningRef.current = false;
      isPausedRef.current = false;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      stopAudioMonitoring();
    };
  }, [clearSilenceTimer, commitSpeech, resetSilenceTimer, stopAudioMonitoring, teardownRecognition]);

  const startListening = useCallback(
    async (options?: { keepExisting?: boolean }) => {
      if (!recognitionRef.current) {
        setErrorCode('unsupported');
        setErrorMessage(ERROR_MESSAGES.unsupported);
        onErrorRef.current?.(ERROR_MESSAGES.unsupported, 'unsupported');
        return false;
      }

      setErrorCode(null);
      setErrorMessage(null);

      if (!options?.keepExisting) {
        finalTranscriptRef.current = '';
        interimTranscriptRef.current = '';
        setTranscript('');
        setInterimTranscript('');
      }

      isListeningRef.current = true;
      isPausedRef.current = false;
      setIsListening(true);
      setIsPaused(false);

      try {
        recognitionRef.current.lang = langRef.current;
        recognitionRef.current.start();
        await startAudioMonitoring();
        return true;
      } catch (err: any) {
        // InvalidStateError happens if already started; ignore if actively listening
        const name = String(err?.name || '');
        if (name === 'InvalidStateError') {
          await startAudioMonitoring();
          return true;
        }
        teardownRecognition();
        const code: SpeechErrorCode = name === 'NotAllowedError' ? 'not-allowed' : 'unknown';
        const message = ERROR_MESSAGES[code];
        setErrorCode(code);
        setErrorMessage(message);
        onErrorRef.current?.(message, code);
        return false;
      }
    },
    [startAudioMonitoring, teardownRecognition]
  );

  const pauseListening = useCallback(() => {
    clearSilenceTimer();
    // Preserve any settled interim words into finalized transcript before pausing
    if (interimTranscriptRef.current) {
      finalTranscriptRef.current = mergeTranscriptWithDedupe(
        finalTranscriptRef.current,
        interimTranscriptRef.current
      );
      setTranscript(finalTranscriptRef.current);
      interimTranscriptRef.current = '';
      setInterimTranscript('');
    }
    isPausedRef.current = true;
    isListeningRef.current = false;
    setIsPaused(true);
    setIsListening(false);
    stopAudioMonitoring();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
  }, [clearSilenceTimer, stopAudioMonitoring]);

  const resumeListening = useCallback(async () => {
    return startListening({ keepExisting: true });
  }, [startListening]);

  const stopListening = useCallback(
    (options?: { commit?: boolean; autoSend?: boolean }) => {
      if (options?.commit) {
        commitSpeech(options.autoSend ?? false);
        return;
      }
      teardownRecognition();
      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      setTranscript('');
      setInterimTranscript('');
    },
    [commitSpeech, teardownRecognition]
  );

  const clearError = useCallback(() => {
    setErrorCode(null);
    setErrorMessage(null);
  }, []);

  return {
    isListening,
    isPaused,
    transcript,
    interimTranscript,
    isSupported,
    audioLevel,
    isUncertain,
    error: errorMessage,
    errorCode,
    errorMessage,
    startListening,
    pauseListening,
    resumeListening,
    stopListening,
    commitSpeech,
    clearError,
  };
}
