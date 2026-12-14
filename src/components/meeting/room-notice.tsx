"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Header } from "@/components/brand/header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function RoomNotice({ message, onRetry, onJoin, focus = false }: {
  message: string; onRetry?: () => void; onJoin?: () => void; focus?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) heading.current?.focus(); }, [focus]);
  return (
    <div className="home-backdrop flex min-h-svh flex-col">
      <Header />
      <main className="mx-auto grid w-full max-w-xl flex-1 items-center px-5 py-10">
        <Card className="home-card grid gap-4 p-6 sm:p-8">
          <h1 ref={heading} tabIndex={-1} className="focus-ring rounded text-2xl font-semibold tracking-tight">Acesso à reunião</h1>
          <p role="status" aria-atomic="true" className="text-muted break-words">{message}</p>
          {onRetry && <Button type="button" onClick={onRetry} className="w-fit">Tentar novamente</Button>}
          {onJoin && <Button type="button" onClick={onJoin} className="w-fit">Voltar à pré-entrada</Button>}
          <Link href="/" prefetch={false} className="focus-ring w-fit rounded-md py-2 font-medium text-brand-hover underline">
            Voltar à página inicial
          </Link>
        </Card>
      </main>
    </div>
  );
}
