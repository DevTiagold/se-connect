import Link from "next/link";
import { Header } from "@/components/brand/header";
import { Card } from "@/components/ui/card";

export function RoomNotice({ message }: { message: string }) {
  return (
    <div className="home-backdrop flex min-h-svh flex-col">
      <Header />
      <main className="mx-auto grid w-full max-w-xl flex-1 items-center px-5 py-10">
        <Card className="home-card grid gap-4 p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight">Acesso à reunião</h1>
          <p role="status" className="text-muted">{message}</p>
          <Link href="/" prefetch={false} className="focus-ring w-fit rounded-md py-2 font-medium text-brand-hover underline">
            Voltar à página inicial
          </Link>
        </Card>
      </main>
    </div>
  );
}
