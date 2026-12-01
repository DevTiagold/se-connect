import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Se Connect",
  description: "Plataforma de reuniões pelo navegador, sem instalação ou cadastro.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className="bg-slate-50 font-sans text-slate-950 antialiased">{children}</body>
    </html>
  );
}
