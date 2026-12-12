import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { createRecognition, recognitionSupported, speak, stopSpeaking } from "../lib/speech.js";

const EXAMPLES = ["Design a 10 by 8 Vastu bathroom, door facing east, 6 lakh", "Show option B", "Why this layout?"];

/**
 * Talk to the planner. Speech-to-text and text-to-speech run in the browser;
 * the words go to /api/voice/command, which returns one action from a fixed
 * list. `onAction(action, args)` performs it with the same code as the
 * buttons and may resolve to a sentence to read back (e.g. a cost summary).
 */
export default function VoiceAgent({ context, onAction }) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [typed, setTyped] = useState("");
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const recRef = useRef(null);
  const supported = recognitionSupported();

  useEffect(() => () => {
    recRef.current?.abort?.();
    stopSpeaking();
  }, []);

  const reply = (text) => {
    if (!text) return;
    setLog((l) => [...l.slice(-5), { who: "agent", text }]);
    speak(text, { enabled: voiceOn });
  };

  async function handle(text) {
    const said = text.trim();
    if (!said || busy) return;
    setLog((l) => [...l.slice(-5), { who: "you", text: said }]);
    setBusy(true);
    try {
      const r = await api.voiceCommand(said, context);
      reply(r.say);
      const follow = await onAction(r.action, r.args || {});
      reply(follow);
    } catch (e) {
      reply(e.message);
    } finally {
      setBusy(false);
      setHeard("");
    }
  }

  function toggleListening() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = createRecognition();
    if (!rec) return;
    stopSpeaking();                       // don't transcribe our own voice
    recRef.current = rec;
    let finalText = "";
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalText += t;
        else interim += t;
      }
      setHeard(finalText || interim);
    };
    rec.onerror = (ev) => {
      setListening(false);
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        reply("Microphone access is blocked. Allow it in the browser, or type below.");
      } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
        reply("I couldn't hear that. Try again, or type below.");
      }
    };
    rec.onend = () => {
      setListening(false);
      if (finalText.trim()) handle(finalText);
    };
    setHeard("");
    setListening(true);
    rec.start();
  }

  return (
    <section className="voice-agent" aria-label="Voice assistant">
      <div className="voice-head">
        <button type="button" className={`mic ${listening ? "on" : ""}`} onClick={toggleListening}
          disabled={!supported || busy} aria-pressed={listening}
          aria-label={listening ? "Stop listening" : "Talk to Plumbline"} data-testid="mic">
          <span aria-hidden="true">{listening ? "■" : "🎙"}</span>
        </button>
        <div className="voice-status">
          <strong>Voice assistant</strong>
          <span className="muted small" role="status">
            {busy ? "Working…" : listening ? (heard || "Listening…") : supported ? "Tap the mic and speak" : "Voice input needs Chrome, Edge or Safari — type instead"}
          </span>
        </div>
        <label className="voice-toggle small" title="Read replies aloud">
          <input type="checkbox" checked={voiceOn} onChange={(e) => { setVoiceOn(e.target.checked); if (!e.target.checked) stopSpeaking(); }} />
          Speak
        </label>
      </div>

      {log.length > 0 && (
        <ol className="voice-log" aria-live="polite">
          {log.map((m, i) => <li key={i} className={`said-${m.who}`}>{m.text}</li>)}
        </ol>
      )}

      <form className="voice-type" onSubmit={(ev) => { ev.preventDefault(); handle(typed); setTyped(""); }}>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={`e.g. “${EXAMPLES[log.length % EXAMPLES.length]}”`}
          aria-label="Type a command" maxLength={500} disabled={busy} />
        <button className="btn small" disabled={busy || !typed.trim()}>Send</button>
      </form>
      {supported && <p className="muted tiny">Speech recognition is done by your browser (in Chrome, Google's speech service).</p>}
    </section>
  );
}
