import { AppWindow, MonitorUp, UserRound } from "lucide-react";
import { Footer } from "@/components/brand/footer";
import { Header } from "@/components/brand/header";
import { MeetingForm } from "@/components/home/meeting-form";

const features = [
  { title: "Sem instalação", icon: AppWindow },
  { title: "Sem cadastro", icon: UserRound },
  { title: "Compartilhamento de tela", icon: MonitorUp },
];

export default function HomePage() {
  return (
    <div className="home-backdrop flex min-h-svh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 pt-10 pb-8 sm:px-8 sm:pt-14 sm:pb-12 lg:pt-16">
        <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <h1 className="home-title font-semibold">
              Conecte-se de <span className="block text-brand">qualquer lugar.</span>
            </h1>
            <p className="mt-5 max-w-[36ch] text-pretty text-base leading-relaxed text-muted sm:mt-6 sm:text-xl">
              Reuniões simples, rápidas e sem complicações. Sem contas. Sem instalações.
            </p>
          </div>
          <MeetingForm />
        </div>
        <section aria-labelledby="planned-features" className="mt-9 border-t border-line pt-6 sm:mt-12 lg:mt-16">
          <h2 id="planned-features" className="text-sm font-semibold text-muted">O que estamos preparando</h2>
          <ul className="mt-3.5 grid gap-2 sm:grid-cols-3 sm:gap-3">
            {features.map(({ title, icon: Icon }) => (
              <li key={title} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium sm:px-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-hover">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                {title}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
    </div>
  );
}
