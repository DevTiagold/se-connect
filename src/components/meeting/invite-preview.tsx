import { AudioLines, MicOff } from "lucide-react";
import { Header } from "@/components/brand/header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export function InvitePreview() {
  return (
    <div className="home-backdrop flex min-h-svh flex-col">
      <Header />
      <main className="mx-auto grid w-full max-w-xl flex-1 items-center px-5 py-10 sm:px-8 sm:py-14">
        <Card className="home-card grid gap-6 p-5 sm:p-8" aria-labelledby="invite-title">
          <div>
            <Badge>Prévia de desenvolvimento</Badge>
            <h1 id="invite-title" className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
              Você foi convidado!
            </h1>
            <p className="mt-2 text-base leading-relaxed text-muted">
              Nesta prévia, você pode digitar seu nome. A entrada na reunião e os controles de áudio estão indisponíveis.
            </p>
          </div>
          <Input label="Seu nome" name="name" autoComplete="name" placeholder="Digite seu nome" />
          <div className="grid gap-4 rounded-2xl border border-line bg-canvas p-4">
            <div>
              <label htmlFor="preview-microphone" className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <MicOff aria-hidden="true" className="size-4 text-muted" />
                Microfone
              </label>
              <select id="preview-microphone" disabled className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-muted">
                <option>Seleção indisponível</option>
              </select>
            </div>
            <div className="grid gap-2">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <AudioLines aria-hidden="true" className="size-4 text-muted" />
                Nível de áudio
              </p>
              <div aria-hidden="true" className="h-2 rounded-full bg-line" />
              <p className="text-sm text-muted">Indicador indisponível</p>
            </div>
          </div>
          <Button disabled>Participar agora</Button>
        </Card>
      </main>
    </div>
  );
}
