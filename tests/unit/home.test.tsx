import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import HomePage from "@/app/page";

it("apresenta a identidade, o título principal, os campos e as propostas em desenvolvimento", () => {
  render(<HomePage />);

  const header = within(screen.getByRole("banner"));
  expect(header.getByText("Se Connect")).toBeVisible();
  expect(header.getByText("Se Connect").parentElement?.querySelector("img")).toHaveAttribute("src", "/icon.svg");
  const footer = within(screen.getByRole("contentinfo"));
  expect(footer.getByText("Conecte-se. Compartilhe. Colabore.")).toBeVisible();
  expect(footer.getByText("Em desenvolvimento")).toBeVisible();

  const main = within(screen.getByRole("main"));
  const headings = main.getAllByRole("heading", { level: 1 });
  expect(headings).toHaveLength(1);
  expect(headings[0]).toHaveAccessibleName("Conecte-se de qualquer lugar.");
  expect(main.getByText("Reuniões simples, rápidas e sem complicações. Sem contas. Sem instalações.")).toBeVisible();
  expect(main.getByRole("textbox", { name: "Seu nome" })).toBeRequired();
  expect(main.getByRole("textbox", { name: "Link ou código de reunião" })).toBeVisible();
  const benefits = within(main.getByRole("region", { name: "O que estamos preparando" }));
  expect(benefits.getByText("Compartilhamento de tela")).toBeVisible();
  expect(benefits.getByText("Sem cadastro")).toBeVisible();
  expect(benefits.getByText("Sem instalação")).toBeVisible();
});

it("rejeita nome em branco e vincula a mensagem em português ao campo", () => {
  render(<HomePage />);
  const name = screen.getByRole("textbox", { name: "Seu nome" });
  fireEvent.change(name, { target: { value: "   " } });
  fireEvent.click(screen.getByRole("button", { name: "Criar reunião" }));

  expect(name).toHaveFocus();
  expect(name).toHaveValue("");
  expect(name).toBeInvalid();
  expect(name).toHaveAccessibleDescription("Informe seu nome para continuar.");
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

it("normaliza os espaços de um nome válido e informa que criar reuniões está em desenvolvimento", () => {
  render(<HomePage />);
  const name = screen.getByRole("textbox", { name: "Seu nome" });
  fireEvent.change(name, { target: { value: "  Maria   da Silva  " } });
  fireEvent.click(screen.getByRole("button", { name: "Criar reunião" }));

  expect(name).toHaveValue("Maria da Silva");
  expect(name).toBeValid();
  expect(screen.getByRole("status")).toHaveTextContent("A criação e a entrada em reuniões ainda estão em desenvolvimento.");
});

it("rejeita nomes maiores que 60 caracteres", () => {
  render(<HomePage />);
  const name = screen.getByRole("textbox", { name: "Seu nome" });
  fireEvent.change(name, { target: { value: "á".repeat(61) } });
  fireEvent.click(screen.getByRole("button", { name: "Criar reunião" }));

  expect(name).toBeInvalid();
  expect(name).toHaveAccessibleDescription("Use até 60 caracteres no nome.");
});

it("pede convite ao participar e rejeita um endereço de tipo incompatível", () => {
  render(<HomePage />);
  fireEvent.change(screen.getByRole("textbox", { name: "Seu nome" }), { target: { value: "Maria" } });
  const invite = screen.getByRole("textbox", { name: "Link ou código de reunião" });
  const join = screen.getByRole("button", { name: "Participar de uma reunião" });
  fireEvent.click(join);

  expect(invite).toHaveFocus();
  expect(invite).toHaveAccessibleDescription("Informe o link ou código da reunião.");

  fireEvent.change(invite, { target: { value: "mailto:teste@example.com" } });
  fireEvent.click(join);
  expect(invite).toBeInvalid();
  expect(invite).toHaveAccessibleDescription(/Use um link de convite válido/);
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

it.each([" ABC-123 ", " https://example.com/convite/ABC-123 "])(
  "aceita o formato de convite %s sem iniciar uma reunião",
  (value) => {
    render(<HomePage />);
    fireEvent.change(screen.getByRole("textbox", { name: "Seu nome" }), { target: { value: "Maria" } });
    const invite = screen.getByRole("textbox", { name: "Link ou código de reunião" });
    fireEvent.change(invite, { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Participar de uma reunião" }));

    expect(invite).toHaveValue(value.trim());
    expect(invite).toBeValid();
    expect(screen.getByRole("status")).toHaveTextContent("A criação e a entrada em reuniões ainda estão em desenvolvimento.");
  },
);
