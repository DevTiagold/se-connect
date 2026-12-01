export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-svh max-w-3xl items-center px-6 py-16 sm:px-12">
      <div className="w-full border-t border-slate-300 pt-8 sm:pt-12">
        <p className="text-sm font-medium text-slate-600">Em desenvolvimento</p>
        <h1 className="mt-6 text-5xl font-semibold tracking-tight sm:text-7xl">
          Se Connect
        </h1>
        <p className="mt-4 text-balance text-2xl font-medium tracking-tight text-blue-800 sm:text-3xl">
          Conecte-se. Compartilhe. Colabore.
        </p>
        <p className="mt-5 max-w-md text-pretty text-base leading-relaxed text-slate-700 sm:text-lg">
          Uma plataforma para reuniões em tempo real pelo navegador, sem instalar
          aplicativos ou criar contas.
        </p>
      </div>
    </main>
  );
}
