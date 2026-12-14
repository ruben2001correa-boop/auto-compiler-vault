import React, { useRef, useState } from 'react';
import { Mic, MicOff, Send, Trash2, X } from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';

interface Props {
  open: boolean;
  onClose: () => void;
  onClientCreated: (clientId: number) => void;
}

const EXAMPLE_1 =
  'Nombre Juan Carlos Mendoza, cédula 1098765432, celular 3112223344, dirección Calle 45 # 12-30, préstamo de 200 mil al 20% en 20 cuotas diario';
const EXAMPLE_2 =
  'Nombre Luisa Fernanda Gómez, cédula 52998877, celular 3154445566, dirección Carrera 10 # 8-20, préstamo de 1.5 millones al 20 por ciento en 10 cuotas semanal';

export const VoiceClientModal: React.FC<Props> = ({
  open,
  onClose,
  onClientCreated,
}) => {
  const { createClientFromVoice, showToast } = usePortfolio();
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  if (!open) return null;

  const startSpeech = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: {
          results: ArrayLike<ArrayLike<{ transcript: string }>>;
        }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: {
          results: ArrayLike<ArrayLike<{ transcript: string }>>;
        }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      showToast(
        'Dictado por voz no disponible en este WebView. Usa Ejemplo#1/#2 o escribe.'
      );
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SR();
    rec.lang = 'es-CO';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      setListening(false);
      showToast('No se pudo capturar audio. Intenta de nuevo.');
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSubmit = () => {
    const res = createClientFromVoice(text);
    if (res.ok && res.clientId) {
      setText('');
      onClose();
      onClientCreated(res.clientId);
    } else if (res.error) {
      showToast(res.error);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
          <h3 className="text-base font-extrabold text-neutral-900">
            Crea Clientes Usando Su Voz
          </h3>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 rounded-xl bg-blue-50 p-2.5 text-[11px] leading-relaxed text-[#1565C0]">
          Guía: Dicta o escribe <strong>Nombre</strong>,{' '}
          <strong>Cédula</strong>, <strong>Celular</strong>,{' '}
          <strong>Dirección</strong>, <strong>Préstamo</strong> (ej. &ldquo;200 mil&rdquo;, &ldquo;$500.000&rdquo;, &ldquo;1.5 millones&rdquo;),{' '}
          <strong>Interés %</strong> y <strong>Cuotas</strong> (diario/semanal).
        </p>

        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            onClick={() => setText(EXAMPLE_1)}
            className="flex-1 rounded-lg border border-neutral-200 bg-neutral-50 py-1.5 text-xs font-bold text-neutral-800 hover:bg-neutral-100"
          >
            Ejemplo#1
          </button>
          <button
            type="button"
            onClick={() => setText(EXAMPLE_2)}
            className="flex-1 rounded-lg border border-neutral-200 bg-neutral-50 py-1.5 text-xs font-bold text-neutral-800 hover:bg-neutral-100"
          >
            Ejemplo#2
          </button>
          <button
            type="button"
            onClick={() => setText('')}
            className="flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-[#C62828]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Borrar texto
          </button>
        </div>

        <textarea
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Aquí aparecerá lo que dictes..."
          className="mt-2.5 w-full rounded-xl border border-neutral-300 p-3 text-xs outline-none focus:border-[#C62828]"
        />

        <button
          type="button"
          onClick={startSpeech}
          className={`mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-xs font-extrabold text-white shadow ${
            listening
              ? 'animate-pulse bg-neutral-900'
              : 'bg-[#C62828] hover:bg-[#B71C1C]'
          }`}
        >
          {listening ? (
            <>
              <MicOff className="h-4 w-4" /> ESCUCHANDO... (TOCA PARA PARAR)
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" /> PRESIONA Y HABLA...
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleSubmit}
          className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2E7D32] text-xs font-extrabold text-white"
        >
          <Send className="h-4 w-4" />
          Enviar
        </button>
      </div>
    </div>
  );
};
