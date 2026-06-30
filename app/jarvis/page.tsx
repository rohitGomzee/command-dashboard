'use client';

/**
 * JARVIS Voice Console
 *
 * Bidirectional voice conversation interface for OpenClaw gateway.
 * - Voice input: browser MediaRecorder → Groq Whisper API → text
 * - Agent dispatch: text → OpenClaw gateway WebSocket → specialist agent (Hansal/Khaleesi/Elena/Rahul)
 * - Voice output: agent response → Sherpa-ONNX TTS (local, offline) → audio playback
 *
 * Architecture:
 *   Browser mic (MediaRecorder, webm/opus)
 *     → POST /api/jarvis/transcribe (Groq Whisper)
 *     → WebSocket ws://localhost:18789/ws (OpenClaw gateway)
 *     → Server routes to specialist agent based on `agent` field
 *     → Response streamed back via WebSocket
 *     → Browser receives text
 *     → POST /api/jarvis/tts (Sherpa-ONNX) → audio/wav
 *     → <audio> element plays response
 *
 * Latency budget: STT ~500ms + LLM ~2s + TTS ~1s = ~3.5s end-to-end (target)
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { Mic, MicOff, Send, Volume2, Loader2, AlertCircle, X, Settings, Pause, Play } from 'lucide-react';
import { HomeButton } from '@/components/home-button';
import { VoiceActivityDetector, audioBufferToWav } from '@/lib/vad'
import { Activity, Waves } from 'lucide-react'

type AgentId = 'main' | 'hansal' | 'khaleesi' | 'elena' | 'rahul';

interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: number;
  agent?: AgentId;
  durationMs?: number;
  audioUrl?: string;
}

const AGENTS: Record<AgentId, { name: string; role: string; emoji: string; color: string }> = {
  main:     { name: 'No One',  role: 'general operator',                    emoji: '◉',  color: 'indigo' },
  hansal:   { name: 'Hansal',  role: 'trading analyst · NIFTY/BANKNIFTY',   emoji: '📈', color: 'emerald' },
  khaleesi: { name: 'Khaleesi', role: 'dashboard architect',                 emoji: '👑', color: 'purple' },
  elena:    { name: 'Elena',   role: 'social & hospitality',                emoji: '✨', color: 'pink' },
  rahul:    { name: 'Rahul',   role: 'crypto analyst · BTCUSD',             emoji: '🟧', color: 'amber' },
};

export default function JarvisPage() {
  const [activeAgent, setActiveAgent] = useState<AgentId>('main');
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [textInput, setTextInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [gatewayConnected, setGatewayConnected] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const [vadMode, setVadMode] = useState(true);      // auto-detect speech vs manual push-to-talk
  const [vadActive, setVadActive] = useState(false);   // VAD is listening
  const [vadSpeaking, setVadSpeaking] = useState(false); // speech detected right now
  const [volumeLevel, setVolumeLevel] = useState(0);  // 0-1 RMS for visualizer
  const [vadError, setVadError] = useState<string | null>(null);
  const vadRef = useRef<VoiceActivityDetector | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pendingAgentRef = useRef<AgentId | null>(null);

  // ===== WebSocket connection to OpenClaw gateway =====
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      try {
        ws = new WebSocket('ws://localhost:18789/ws');
        wsRef.current = ws;

        ws.onopen = () => {
          setGatewayConnected(true);
          setError(null);
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            handleAgentResponse(data);
          } catch (e) {
            console.error('[jarvis] bad ws message:', e);
          }
        };

        ws.onerror = () => {
          setGatewayConnected(false);
        };

        ws.onclose = () => {
          setGatewayConnected(false);
          // Auto-reconnect after 2s
          reconnectTimer = setTimeout(connect, 2000);
        };
      } catch (e) {
        setGatewayConnected(false);
        reconnectTimer = setTimeout(connect, 3000);
      }
    };

    connect();

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  // Auto-scroll to bottom on new transcript
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcripts]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRecording();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
      if (audioElementRef.current) {
        audioElementRef.current.pause();
      }
    };
  }, []);

  // ===== Recording (mic capture) =====
  const startRecording = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        }
      });
      streamRef.current = stream;

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus',
        audioBitsPerSecond: 64000,
      });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        await processAudioInput(audioBlob);
        // Stop mic tracks
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop());
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (e: any) {
      setError(`Mic access denied: ${e?.message || 'unknown error'}`);
      setIsRecording(false);
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  // ===== STT (Whisper via Groq) → dispatch to agent =====
  const processAudioInput = async (audioBlob: Blob) => {
  const processWavInput = async (wavBlob: Blob, durationSec: number) => {
    try {
      const formData = new FormData();
      formData.append('file', wavBlob, 'speech.wav');
      formData.append('model', 'whisper-large-v3');
      formData.append('language', 'en');
      formData.append('response_format', 'json');

      const transcribeRes = await fetch('/api/jarvis/transcribe', {
        method: 'POST',
        body: formData,
      });
      if (!transcribeRes.ok) throw new Error(`Transcription failed: ${transcribeRes.status}`);

      const { text } = await transcribeRes.json();
      const trimmed = text?.trim();
      if (!trimmed) {
        setIsProcessing(false);
        return;
      }

      addTranscript('user', trimmed);
      pendingAgentRef.current = activeAgent;
      dispatchToAgent(trimmed, activeAgent);
    } catch (e: any) {
      setError(e?.message || 'Processing failed');
      setIsProcessing(false);
    }
  };


    setIsProcessing(true);
    const startTime = Date.now();
    try {
      // Step 1: transcribe
      const formData = new FormData();
      formData.append('file', audioBlob, 'recording.webm');
      formData.append('model', 'whisper-large-v3');
      formData.append('language', 'en');
      formData.append('response_format', 'json');

      const transcribeRes = await fetch('/api/jarvis/transcribe', {
        method: 'POST',
        body: formData,
      });

      if (!transcribeRes.ok) {
        throw new Error(`Transcription failed: ${transcribeRes.status}`);
      }

      const { text } = await transcribeRes.json();
      const trimmed = text?.trim();
      if (!trimmed) {
        setError('No speech detected');
        setIsProcessing(false);
        return;
      }

      // Step 2: add user transcript + dispatch to agent
      addTranscript('user', trimmed);
      pendingAgentRef.current = activeAgent;
      dispatchToAgent(trimmed, activeAgent);
    } catch (e: any) {
      setError(e?.message || 'Processing failed');
      setIsProcessing(false);
    }
  };

  // ===== Text input (alternative to voice) =====
  const handleTextSubmit = () => {

  // ===== VAD (Voice Activity Detection) start =====
  const startVad = async () => {
    if (vadRef.current?.active) return;
    setVadError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        }
      });
      streamRef.current = stream;

      const vad = new VoiceActivityDetector({
        sampleRate: 16000,
        silenceMs: 800,
        minSpeechMs: 250,
        preSpeechMs: 200,
        onSpeechStart: () => {
          setVadSpeaking(true);
          setError(null);
        },
        onSpeechEnd: async (audioBuffer) => {
          setVadSpeaking(false);
          setIsProcessing(true);
          // Encode WAV + dispatch
          const wavBlob = audioBufferToWav(audioBuffer);
          await processWavInput(wavBlob, audioBuffer.duration);
        },
        onVolumeChange: (rms) => setVolumeLevel(rms),
      });

      vadRef.current = vad;
      await vad.start(stream);
      setVadActive(true);
    } catch (e: any) {
      setVadError(`Mic access denied: ${e?.message || 'unknown'}`);
      setVadActive(false);
    }
  };

  const stopVad = () => {
    vadRef.current?.stop();
    vadRef.current = null;
    setVadActive(false);
    setVadSpeaking(false);
    setVolumeLevel(0);
  };

  // Auto-start/stop VAD when vadMode toggles
  useEffect(() => {
    if (vadMode) startVad();
    else stopVad();
    return () => stopVad();
  }, [vadMode]);
    const text = textInput.trim();
    if (!text) return;
    setTextInput('');
    addTranscript('user', text);
    pendingAgentRef.current = activeAgent;
    dispatchToAgent(text, activeAgent);
    setIsProcessing(true);
  };

  // ===== Send to agent via WebSocket (or REST fallback) =====

  // ===== VAD mode toggle =====
  const toggleVadMode = () => {
    if (vadMode) {
      vadRef.current?.stop();
      setVadActive(false);
      setVadSpeaking(false);
    }
    setVadMode(!vadMode);
  };
  const dispatchToAgent = (text: string, agent: AgentId) => {
    const sessionKey = `jarvis:${agent}`;

    // Prefer WebSocket if connected
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'agent.run',
        agent,
        sessionKey,
        message: text,
        source: 'jarvis-voice',
      }));
      return;
    }

    // Fallback: REST POST to chat endpoint
    fetch('/api/jarvis/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, agent, sessionKey }),
    })
      .then(r => r.json())
      .then(data => {
        if (data.assistantMessage) {
          handleAgentResponse({
            type: 'agent.result',
            agent,
            text: data.assistantMessage.content,
            durationMs: data.durationMs,
          });
        } else if (data.error) {
          setError(data.error);
          setIsProcessing(false);
        }
      })
      .catch(e => {
        setError(e?.message || 'Agent dispatch failed');
        setIsProcessing(false);
      });
  };

  // ===== Handle agent response =====
  const handleAgentResponse = async (data: any) => {
    if (data.type === 'agent.ack' || data.type === 'agent.typing') {
      return; // ignore — visual feedback only
    }

    if (data.type === 'agent.error') {
      setError(data.message || 'Agent error');
      setIsProcessing(false);
      return;
    }

    // Final response
    const text = data.text || data.assistantMessage?.content || data.result || '';
    const agent = (data.agent || pendingAgentRef.current || activeAgent) as AgentId;
    const durationMs = data.durationMs || (Date.now() - (data.startTime || Date.now()));

    if (!text) {
      setIsProcessing(false);
      return;
    }

    addTranscript('assistant', text, agent, durationMs);

    // TTS if auto-speak enabled
    if (autoSpeak) {
      await speakText(text);
    } else {
      setIsProcessing(false);
    }
  };

  // ===== TTS (Sherpa-ONNX local) =====
  const speakText = async (text: string) => {
    setIsSpeaking(true);
    try {
      const res = await fetch('/api/jarvis/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });

      if (!res.ok) {
        throw new Error(`TTS failed: ${res.status}`);
      }

      const audioBlob = await res.blob();
      const audioUrl = URL.createObjectURL(audioBlob);

      // Revoke previous URL
      if (audioElementRef.current?.src) {
        URL.revokeObjectURL(audioElementRef.current.src);
      }

      const audio = new Audio(audioUrl);
      audioElementRef.current = audio;

      audio.onended = () => {
        setIsSpeaking(false);
        setIsProcessing(false);
        URL.revokeObjectURL(audioUrl);
      };

      audio.onerror = () => {
        setIsSpeaking(false);
        setIsProcessing(false);
      };

      await audio.play();
    } catch (e: any) {
      setError(`TTS failed: ${e?.message || 'unknown'}`);
      setIsSpeaking(false);
      setIsProcessing(false);
    }
  };

  // ===== Transcript helpers =====
  const addTranscript = (
    role: 'user' | 'assistant' | 'system',
    text: string,
    agent?: AgentId,
    durationMs?: number
  ) => {
    setTranscripts(prev => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        role,
        text,
        timestamp: Date.now(),
        agent,
        durationMs,
      },
    ]);
  };

  const stopSpeaking = () => {
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current.currentTime = 0;
      setIsSpeaking(false);
      setIsProcessing(false);
    }
  };

  const clearTranscripts = () => {
    setTranscripts([]);
    stopSpeaking();
  };

  // ===== Render =====
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur px-4 py-3">
        <div className="mx-auto max-w-5xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <HomeButton />
            <div className="relative">
              <div className={`w-3 h-3 rounded-full ${gatewayConnected ? 'bg-emerald-400' : 'bg-red-400'}`} />
              {gatewayConnected && (
                <div className="absolute inset-0 rounded-full bg-emerald-400 animate-ping motion-reduce:animate-none opacity-75" />
              )}
            </div>
            <div>
              <h1 className="font-mono text-lg font-semibold tracking-tight">JARVIS</h1>
              <p className="text-[11px] text-slate-500">
                {gatewayConnected ? 'Connected to OpenClaw gateway' : 'Reconnecting…'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Agent selector */}
            <select
              value={activeAgent}
              onChange={(e) => setActiveAgent(e.target.value as AgentId)}
              className="px-3 py-1.5 text-sm bg-slate-800 border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-indigo-500"
              disabled={isRecording || isProcessing}
            >
              {Object.entries(AGENTS).map(([id, a]) => (
                <option key={id} value={id}>
                  {a.emoji} {a.name}
                </option>
              ))}
            </select>

            <button
              onClick={() => setAutoSpeak(!autoSpeak)}
              className={`p-2 rounded transition-colors motion-reduce:transition-none ${
                autoSpeak ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-slate-400'
              }`}
              aria-label="Toggle auto-speak"
              title={autoSpeak ? 'Auto-speak ON' : 'Auto-speak OFF'}
            >
              <Volume2 className="w-4 h-4" />
            </button>

            <button
              onClick={() => setShowSettings(!showSettings)}
              className="p-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-400"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              onClick={clearTranscripts}
              className="p-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-400"
              aria-label="Clear"
              title="Clear transcripts"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Agent context strip */}
        <div className="mx-auto max-w-5xl mt-2 flex items-center gap-2 text-xs text-slate-400">
          <span>Active agent:</span>
          <span className="font-medium text-slate-200">{AGENTS[activeAgent].emoji} {AGENTS[activeAgent].name}</span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-500">{AGENTS[activeAgent].role}</span>
        </div>
      </header>

      {/* Settings panel */}
      {showSettings && (
        <div className="border-b border-slate-800 bg-slate-900/40 px-4 py-3">
          <div className="mx-auto max-w-5xl grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-slate-500 uppercase tracking-wider mb-1">STT</div>
              <div className="text-slate-200">Groq Whisper large-v3</div>
            </div>
            <div>
              <div className="text-slate-500 uppercase tracking-wider mb-1">TTS</div>
              <div className="text-slate-200">Sherpa-ONNX (local)</div>
            </div>
            <div>
              <div className="text-slate-500 uppercase tracking-wider mb-1">Gateway</div>
              <div className="text-slate-200">ws://localhost:18789/ws</div>
            </div>
            <div>
              <div className="text-slate-500 uppercase tracking-wider mb-1">Auto-speak</div>
              <div className="text-slate-200">{autoSpeak ? 'ON' : 'OFF'}</div>
            </div>
          </div>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="bg-red-500/10 border-b border-red-500/30 px-4 py-2 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span className="text-sm text-red-300 flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Transcript stream */}
      <main id="main-content" className="flex-1 overflow-y-auto px-4 py-6" ref={scrollRef}>
        <div className="mx-auto max-w-3xl space-y-4">
          {transcripts.length === 0 && (
            <div className="text-center py-20 text-slate-500">
              <div className="text-6xl mb-4">🎙️</div>
              <p className="text-sm">Hold the mic button and speak.</p>
              <p className="text-xs mt-2 text-slate-600">JARVIS will transcribe, route to {AGENTS[activeAgent].name}, and speak the response.</p>
            </div>
          )}

          {transcripts.map(t => {
            const isUser = t.role === 'user';
            const agentMeta = t.agent ? AGENTS[t.agent] : null;
            const colorClass = agentMeta?.color === 'emerald' ? 'border-emerald-500/30 bg-emerald-500/5' :
                              agentMeta?.color === 'purple' ? 'border-purple-500/30 bg-purple-500/5' :
                              agentMeta?.color === 'pink' ? 'border-pink-500/30 bg-pink-500/5' :
                              agentMeta?.color === 'amber' ? 'border-amber-500/30 bg-amber-500/5' :
                              'border-indigo-500/30 bg-indigo-500/5';

            return (
              <div key={t.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                  isUser
                    ? 'bg-indigo-500 text-white'
                    : `border ${colorClass} text-slate-100`
                }`}>
                  {!isUser && agentMeta && (
                    <div className="flex items-center gap-2 mb-1 text-xs text-slate-400">
                      <span>{agentMeta.emoji}</span>
                      <span className="font-medium">{agentMeta.name}</span>
                      <span>·</span>
                      <span>{new Date(t.timestamp).toLocaleTimeString()}</span>
                      {t.durationMs && (
                        <>
                          <span>·</span>
                          <span>{(t.durationMs / 1000).toFixed(1)}s</span>
                        </>
                      )}
                    </div>
                  )}
                  <div className={`text-sm leading-relaxed whitespace-pre-wrap ${isUser ? 'text-white' : 'text-slate-100'}`}>
                    {t.text}
                  </div>
                </div>
              </div>
            );
          })}

          {(isProcessing || isSpeaking) && (
            <div className="flex items-center gap-2 text-slate-500 text-xs px-4">
              {isSpeaking ? (
                <>
                  <Volume2 className="w-3 h-3 animate-pulse motion-reduce:animate-none" />
                  <span>JARVIS speaking…</span>
                  <button onClick={stopSpeaking} className="ml-2 text-slate-400 hover:text-slate-200 underline">
                    stop
                  </button>
                </>
              ) : (
                <>
                  <Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none" />
                  <span>Transcribing + dispatching to {AGENTS[activeAgent].name}…</span>
                </>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Input bar */}
      <footer className="border-t border-slate-800 bg-slate-900/80 backdrop-blur px-4 py-4">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleTextSubmit(); } }}
              placeholder={`Type or hold mic — talking to ${AGENTS[activeAgent].name}…`}
              disabled={isRecording || isProcessing}
              className="flex-1 px-4 py-3 bg-slate-800 border border-slate-700 rounded-full text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />

            <button
              onClick={handleTextSubmit}
              disabled={!textInput.trim() || isProcessing || isRecording}
              className="p-3 bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full transition-colors motion-reduce:transition-none"
              aria-label="Send"
            >
              <Send className="w-4 h-4" />
            </button>

            {/* Voice mode toggle */}
            <button
              onClick={toggleVadMode}
              disabled={isProcessing || isSpeaking}
              className={`p-2 rounded transition-colors motion-reduce:transition-none ${
                vadMode
                  ? 'bg-emerald-500 text-white'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              }`}
              title={vadMode ? 'Auto-detect ON — just speak' : 'Push-to-talk mode — hold mic to record'}
            >
              {vadMode ? <Waves className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            {/* Push-to-talk button (only shown when vadMode is OFF) */}
            {!vadMode && (
              <button
                onMouseDown={startRecording}
                onMouseUp={stopRecording}
                onMouseLeave={() => { if (isRecording) stopRecording(); }}
                onTouchStart={(e) => { e.preventDefault(); startRecording(); }}
                onTouchEnd={(e) => { e.preventDefault(); stopRecording(); }}
                disabled={isProcessing || isSpeaking}
                className={`p-3 rounded-full transition-colors motion-reduce:transition-none ${
                  isRecording
                    ? 'bg-red-500 text-white scale-110 shadow-lg shadow-red-500/40 animate-pulse motion-reduce:animate-none'
                    : isProcessing || isSpeaking
                    ? 'bg-slate-700 text-slate-500 cursor-not-allowed'
                    : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                }`}
                aria-label={isRecording ? 'Recording…' : 'Hold to record'}
              >
                {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            {/* Volume visualizer (shown in VAD mode) */}
            {vadMode && (
              <div className="relative w-12 h-12 flex items-center justify-center rounded-full bg-slate-800 border border-slate-700">
                {/* Pulse ring when speaking */}
                {vadSpeaking && (
                  <div className="absolute inset-0 rounded-full bg-emerald-500/30 animate-ping motion-reduce:animate-none" />
                )}
                <div
                  className={`w-3 h-3 rounded-full transition-colors motion-reduce:transition-none duration-75 ${
                    vadSpeaking ? 'bg-emerald-400' :
                    vadActive ? 'bg-emerald-500/60' : 'bg-slate-600'
                  }`}
                  style={{
                    transform: `scale(${1 + volumeLevel * 4})`,
                    opacity: vadActive ? Math.max(0.3, Math.min(1, volumeLevel * 3)) : 0.3
                  }}
                />
              </div>
            )}
          </div>

          <p className="text-center text-[11px] text-slate-600 mt-2">
            {vadMode
              ? `Auto-detect · speak naturally · STT (Groq) · Agent (${AGENTS[activeAgent].name}) · TTS`
              : `Hold mic · push-to-talk · STT (Groq) · Agent (${AGENTS[activeAgent].name}) · TTS`}
          </p>
        </div>
      </footer>
    </div>
  );
}
