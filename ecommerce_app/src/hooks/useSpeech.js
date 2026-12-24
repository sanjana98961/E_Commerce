import { useCallback, useEffect, useRef, useState } from "react";

// Browser speech: recognition (speech-to-text) and synthesis (text-to-speech).
// Recognition is the Web Speech API: Chrome, Edge and Safari support it (Chrome and Edge
// send the audio to their speech service); Firefox does not, so the assistant falls back to
// typing. It also needs a secure page (https or localhost).

const Recognition = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export const speechSupport = {
  recognition: Boolean(Recognition) && (typeof window === "undefined" || window.isSecureContext !== false),
  synthesis: typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window,
};

const RECOGNITION_ERRORS = {
  "not-allowed": "Microphone access is blocked. Allow the microphone in your browser's site settings, or type instead.",
  "service-not-allowed": "Voice input is blocked in this browser. You can type instead.",
  "no-speech": "I didn't hear anything. Tap the mic and try again.",
  "audio-capture": "No microphone was found. Check that one is connected, or type instead.",
  network: "Voice input needs an internet connection. You can type instead.",
  "language-not-supported": "This browser can't recognise that language. Try switching the language or type instead.",
};

// Speech-to-text. onFinal(text) is called once per utterance.
export const useSpeechRecognition = ({ lang, onFinal }) => {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const recRef = useRef(null);
  const finalRef = useRef(onFinal);
  finalRef.current = onFinal;

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (!speechSupport.recognition) {
      setError("Voice input isn't available in this browser. You can type instead.");
      return;
    }
    recRef.current?.abort();
    const rec = new Recognition();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = "";

    rec.onstart = () => {
      setError("");
      setInterim("");
      setListening(true);
    };
    rec.onresult = (event) => {
      let live = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else live += r[0].transcript;
      }
      setInterim((finalText + " " + live).trim());
    };
    rec.onerror = (event) => {
      if (event.error === "aborted") return;
      setError(RECOGNITION_ERRORS[event.error] || "Voice input stopped unexpectedly. Please try again.");
    };
    rec.onend = () => {
      setListening(false);
      setInterim("");
      recRef.current = null;
      const text = finalText.trim();
      if (text) finalRef.current?.(text);
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setError("Couldn't start the microphone. Please try again.");
    }
  }, [lang]);

  useEffect(() => () => recRef.current?.abort(), []);

  return { listening, interim, error, setError, start, stop };
};

const hasDevanagari = (text) => /[\u0900-\u097F]/.test(text);

// Picks the best installed voice for a language ("hi-IN", "en-IN"), falling back by prefix.
const pickVoice = (voices, lang) => {
  const want = lang.toLowerCase();
  const prefix = want.split("-")[0];
  return (
    voices.find((v) => v.lang.toLowerCase() === want) ||
    voices.find((v) => v.lang.toLowerCase().replace("_", "-") === want) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
    null
  );
};

// Text-to-speech. Speaks Hindi (Devanagari) text with a Hindi voice, everything else
// with an Indian-English voice when one is installed.
export const useSpeechSynthesis = () => {
  const [speaking, setSpeaking] = useState(false);
  const voicesRef = useRef([]);

  useEffect(() => {
    if (!speechSupport.synthesis) return undefined;
    const load = () => { voicesRef.current = window.speechSynthesis.getVoices(); };
    load();
    window.speechSynthesis.addEventListener?.("voiceschanged", load);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", load);
      window.speechSynthesis.cancel();
    };
  }, []);

  const cancel = useCallback(() => {
    if (!speechSupport.synthesis) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback((text) => {
    if (!speechSupport.synthesis || !text) return;
    window.speechSynthesis.cancel();
    const lang = hasDevanagari(text) ? "hi-IN" : "en-IN";
    const voice = pickVoice(voicesRef.current, lang);
    // Short sentence chunks: some browsers cut off long utterances.
    const chunks = text.match(/[^.!?।]+[.!?।]*/g)?.map((s) => s.trim()).filter(Boolean) || [text];
    chunks.forEach((chunk, i) => {
      const u = new SpeechSynthesisUtterance(chunk);
      u.lang = voice?.lang || lang;
      if (voice) u.voice = voice;
      u.rate = 1;
      if (i === 0) u.onstart = () => setSpeaking(true);
      if (i === chunks.length - 1) {
        u.onend = () => setSpeaking(false);
        u.onerror = () => setSpeaking(false);
      }
      window.speechSynthesis.speak(u);
    });
  }, []);

  return { speaking, speak, cancel };
};
