import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HomePage from "@/app/page";

const roomId = "a".repeat(32);
const fetchRoom = vi.fn();

beforeEach(() => {
  fetchRoom.mockReset().mockImplementation(async () => new Response(
    JSON.stringify({ error: "meeting_unavailable" }), { status: 503 },
  ));
  vi.stubGlobal("fetch", fetchRoom);
});

afterEach(() => vi.unstubAllGlobals());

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

it("normaliza os espaços e apresenta a indisponibilidade informada pelo servidor", async () => {
  render(<HomePage />);
  const name = screen.getByRole("textbox", { name: "Seu nome" });
  fireEvent.change(name, { target: { value: "  Maria   da Silva  " } });
  fireEvent.click(screen.getByRole("button", { name: "Criar reunião" }));

  expect(name).toHaveValue("Maria da Silva");
  expect(name).toBeValid();
  expect(await screen.findByText(/serviço de comunicação está temporariamente indisponível/)).toBeVisible();
  const [path, request] = fetchRoom.mock.calls[0];
  expect(path).toBe("/api/rooms");
  expect(JSON.parse(request.body)).toMatchObject({ name: "Maria da Silva", proof: expect.stringMatching(/^[a-f0-9]{64}$/) });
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
  expect(invite).toHaveAccessibleDescription(/Use um link do Se Connect/);
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

it.each([roomId, window.location.origin + "/sala/" + roomId])(
  "encaminha o convite válido %s para o servidor da própria sala",
  async (url) => {
    const value = " " + url + " ";
    render(<HomePage />);
    fireEvent.change(screen.getByRole("textbox", { name: "Seu nome" }), { target: { value: "Maria" } });
    const invite = screen.getByRole("textbox", { name: "Link ou código de reunião" });
    fireEvent.change(invite, { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Participar de uma reunião" }));

    expect(invite).toHaveValue(value.trim());
    expect(invite).toBeValid();
    expect(await screen.findByText(/serviço de comunicação está temporariamente indisponível/)).toBeVisible();
    const [path, request] = fetchRoom.mock.calls[0];
    expect(path).toBe("/sala/" + roomId + "/api");
    expect(JSON.parse(request.body)).toMatchObject({ action: "join", name: "Maria" });
  },
);

it("bloqueia envios simultâneos e repete o mesmo identificador após falha recuperável", async () => {
  let respond!: (value: Response) => void;
  fetchRoom.mockImplementationOnce(() => new Promise<Response>((resolve) => { respond = resolve; }));
  render(<HomePage />);
  fireEvent.change(screen.getByRole("textbox", { name: "Seu nome" }), { target: { value: "Tiago" } });
  const create = screen.getByRole("button", { name: "Criar reunião" });
  fireEvent.click(create);
  expect(create).toBeDisabled();
  expect(create).toHaveAccessibleName("Criando reunião…");
  expect(screen.getByRole("button", { name: "Participar de uma reunião" })).toBeDisabled();
  fireEvent.submit(create.closest("form")!);
  expect(fetchRoom).toHaveBeenCalledTimes(1);

  respond(new Response(JSON.stringify({ error: "storage_unavailable" }), { status: 503 }));
  expect(await screen.findByText(/temporariamente indisponível/)).toBeVisible();
  fireEvent.click(create);
  await screen.findByText(/serviço de comunicação está temporariamente indisponível/);
  expect(fetchRoom).toHaveBeenCalledTimes(2);
  expect(fetchRoom.mock.calls[0][1].body).toBe(fetchRoom.mock.calls[1][1].body);
});
