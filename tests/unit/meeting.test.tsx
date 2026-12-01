import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { InvitePreview } from "@/components/meeting/invite-preview";
import { MeetingRoom } from "@/components/meeting/meeting-room";

it("apresenta a pré-entrada com nome editável e controles futuros indisponíveis", () => {
  render(<InvitePreview />);

  expect(screen.getByRole("heading", { level: 1, name: "Você foi convidado!" })).toBeVisible();
  expect(screen.getByText("Prévia de desenvolvimento")).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Seu nome" })).toBeEnabled();
  expect(screen.getByRole("combobox", { name: "Microfone" })).toBeDisabled();
  expect(screen.getByText("Indicador indisponível")).toBeVisible();
  expect(screen.getByRole("button", { name: "Participar agora" })).toBeDisabled();
});

it("exibe a sala vazia e mantém desabilitados os controles de reunião e mensagens", () => {
  render(<MeetingRoom />);

  expect(screen.getByRole("heading", { level: 1, name: "Sala de reunião" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Nenhuma tela compartilhada." })).toBeVisible();
  expect(screen.getByText("Nenhum participante nesta prévia.")).toBeVisible();
  expect(screen.getByText("Nenhuma mensagem nesta prévia.")).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Mensagem" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Enviar mensagem" })).toBeDisabled();
  const controls = within(screen.getByRole("group", { name: "Controles da reunião" }));
  for (const name of ["Ativar ou desativar microfone", "Compartilhar tela", "Copiar convite", "Configurações", "Sair da reunião"]) {
    expect(controls.getByRole("button", { name })).toBeDisabled();
  }
});

it("identifica os participantes fictícios e exibe suas iniciais", () => {
  render(<MeetingRoom demoParticipants={[{ id: "demo", name: "Érica Pereira" }]} />);

  const participants = within(screen.getByRole("region", { name: "Participantes" }));
  expect(participants.getByText("Dados fictícios")).toBeVisible();
  expect(participants.getByText("Érica Pereira")).toBeVisible();
  expect(participants.getByText("ÉP")).toBeVisible();
});

it("abre e fecha o painel de chat visual e devolve o foco ao controle", () => {
  render(<MeetingRoom />);
  const chat = screen.getByRole("complementary", { name: "Chat da reunião" });
  const toggle = screen.getByRole("button", { name: "Ocultar painel de chat" });
  expect(toggle).toHaveAttribute("aria-controls", chat.id);
  expect(toggle).toHaveAttribute("aria-expanded", "true");

  fireEvent.click(within(chat).getByRole("button", { name: "Fechar chat" }));
  expect(chat).not.toBeVisible();
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveAccessibleName("Abrir painel de chat");
  fireEvent.click(toggle);

  expect(chat).toBeVisible();
  expect(toggle).toHaveAttribute("aria-expanded", "true");
});
