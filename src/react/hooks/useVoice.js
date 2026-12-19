import { useEffect, useState } from 'react';
import { voice } from '../services.js';

/** Re-render when the voice coach's settings / speaking state change. */
export function useVoice() {
  const [, bump] = useState(0);
  useEffect(() => voice.onChange(() => bump((n) => n + 1)), []);
  return voice;
}

/** Speak a coach message once when its text changes (quiz answers, trainer feedback, lessons ...). */
export function useSpeakMessage(message) {
  const text = message?.text;
  const title = message?.title;
  const skip = message?.speak === false;
  useEffect(() => {
    if (!text || skip || !voice.enabled) return;
    voice.speak(`${title ? `${title}. ` : ''}${text}`);
  }, [text, title, skip]);
}
