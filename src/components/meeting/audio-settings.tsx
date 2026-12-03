import type { AudioState } from "@/lib/meeting-audio";
import { Button } from "@/components/ui/button";

const selectClass = "focus-ring min-h-11 w-full min-w-0 rounded-lg border border-room-line bg-ink px-3 text-surface";

export function AudioSettings({ id, audio, disabled, onInput, onOutput }: {
  id: string;
  audio: AudioState;
  disabled: boolean;
  onInput: (id: string) => void;
  onOutput: (id?: string) => void;
}) {
  return (
    <section id={id} aria-labelledby={id + "-title"} className="mx-auto mb-3 grid max-w-2xl gap-3 rounded-xl border border-room-line bg-room-panel p-3">
      <h2 id={id + "-title"} className="text-sm font-semibold">Configurações de áudio</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm text-room-muted">
          Microfone
          <select className={selectClass} value={audio.input} onChange={(event) => onInput(event.target.value)} disabled={disabled}>
            <option value="">Microfone padrão do sistema</option>
            {audio.inputs.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        {audio.supportsOutput ? (
          <label className="grid min-w-0 gap-1 text-sm text-room-muted">
            Saída de áudio
            <select className={selectClass} value={audio.output} onChange={(event) => onOutput(event.target.value)} disabled={disabled}>
              <option value="">Saída padrão do sistema</option>
              {audio.outputs.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        ) : <p className="text-sm text-room-muted">O navegador usa a saída padrão do sistema.</p>}
      </div>
      {audio.supportsOutput && audio.canPickOutput && (
        <Button variant="secondary" className="justify-self-start" disabled={disabled} onClick={() => onOutput()}>
          Escolher outra saída de áudio
        </Button>
      )}
    </section>
  );
}
