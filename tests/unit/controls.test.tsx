import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

it("mantém o rótulo e bloqueia a ação durante o estado ocupado", () => {
  const onClick = vi.fn();
  const { rerender } = render(<Button loading onClick={onClick}>Enviar</Button>);
  const button = screen.getByRole("button", { name: "Enviar", busy: true });
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(onClick).not.toHaveBeenCalled();

  rerender(<Button onClick={onClick}>Enviar</Button>);
  expect(button).toBeEnabled();
  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledOnce();
});

it("expõe o rótulo e respeita o estado desabilitado de um campo", () => {
  render(<Input label="Mensagem" disabled />);
  expect(screen.getByRole("textbox", { name: "Mensagem" })).toBeDisabled();
});
