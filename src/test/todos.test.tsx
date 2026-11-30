import { describe, it, expect } from "vitest";
import React from "react";
import { renderHook, act, render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { applyDiscount, applyPromotion } from "@/data/promotions";
import { brl, orderItemsCount, orderPaymentLabel, formatAddress, statusLabels, statusOrder } from "@/lib/orderUtils";
import { CartProvider, useCart } from "@/context/CartContext";
import ProductCard from "@/components/ProductCard";
import type { Product } from "@/data/products";

// ===== promotions =====

// RF: Desconto (%) do produto (campo discount_percent do painel admin)
describe("applyDiscount - Particionamento de Equivalência e Valor Limite", () => {
  it("CT-01 desconto válido (10%) reduz o preço e preserva o original", () => {
    expect(applyDiscount(100, 10)).toEqual({ price: 90, originalPrice: 100, discountPercent: 10 });
  });
  it("CT-02 desconto 0% não altera o preço", () => {
    expect(applyDiscount(50, 0)).toEqual({ price: 50 });
  });
  it("CT-03 desconto negativo é ignorado", () => {
    expect(applyDiscount(50, -5)).toEqual({ price: 50 });
  });
  it("CT-04 limite inferior 1% (R$ 18,50 -> 18,32)", () => {
    expect(applyDiscount(18.5, 1).price).toBe(18.32);
  });
  it("CT-05 limite superior 100% resulta em preço 0", () => {
    expect(applyDiscount(40, 100).price).toBe(0);
  });
  it("CT-06 desconto acima de 100% nunca deve gerar preço negativo", () => {
    expect(applyDiscount(40, 150).price).toBeGreaterThanOrEqual(0);
  });
  it("CT-07 desconto NaN/indefinido é tratado como sem desconto", () => {
    expect(applyDiscount(40, NaN)).toEqual({ price: 40 });
  });
});

describe("applyPromotion - promoções de reserva por nome", () => {
  it("CT-08 produto em promoção (Whey Vegetal 15%)", () => {
    const r = applyPromotion("Whey Vegetal", 100);
    expect(r.price).toBe(85);
    expect(r.discountPercent).toBe(15);
  });
  it("CT-09 produto sem promoção mantém o preço", () => {
    expect(applyPromotion("Chia", 10)).toEqual({ price: 10 });
  });
});
// ===== orderUtils =====

describe("brl - formatação monetária", () => {
  it("CT-10 formata valor com vírgula", () => expect(brl(12.9)).toBe("R$ 12,90"));
  it("CT-11 null/undefined viram R$ 0,00", () => {
    expect(brl(null)).toBe("R$ 0,00");
    expect(brl(undefined)).toBe("R$ 0,00");
  });
  it("CT-12 valor zero", () => expect(brl(0)).toBe("R$ 0,00"));
  it("CT-13 valor com milhar (limite de formato)", () => expect(brl(1234.5)).toBe("R$ 1.234,50"));
});

describe("pedidos - rótulos e contagem", () => {
  it("CT-14 soma quantidade dos itens do pedido", () => {
    const order: any = { order_items: [{ quantity: 2 }, { quantity: 3 }] };
    expect(orderItemsCount(order)).toBe(5);
  });
  it("CT-15 pedido sem itens retorna 0", () => {
    expect(orderItemsCount({} as any)).toBe(0);
  });
  it("CT-16 pagamento Pix pago", () => {
    const order: any = { payments: [{ method: "pix", status: "paid" }] };
    expect(orderPaymentLabel(order)).toBe("Pix · Pago");
  });
  it("CT-17 pedido sem pagamento", () => {
    expect(orderPaymentLabel({ payments: [] } as any)).toBe("Não informada");
  });
  it("CT-18 endereço completo formatado", () => {
    const order: any = {
      shipping_street: "Rua A", shipping_number: "10", shipping_complement: "Ap 2",
      shipping_district: "Centro", shipping_city: "Itajaí", shipping_state: "SC", shipping_zip: "88300-000",
    };
    expect(formatAddress(order)).toBe("Rua A, 10 · Ap 2 · Centro · Itajaí - SC · CEP 88300-000");
  });
  it("CT-19 endereço sem dados retorna vazio", () => {
    expect(formatAddress({} as any)).toBe("");
  });
  it("CT-20 todo status da linha do tempo possui rótulo", () => {
    statusOrder.forEach((s) => expect(statusLabels[s]).toBeTruthy());
  });
});
// ===== carrinho =====

const wrapper = ({ children }: { children: React.ReactNode }) => <CartProvider>{children}</CartProvider>;
const p = (id: string, price: number): Product => ({
  id, name: `Produto ${id}`, price, category: "Cereais", image: "", weight: "100g", description: "",
});

describe("Carrinho de compras (CartContext)", () => {
  it("CT-21 carrinho inicia vazio e fechado", () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    expect(result.current.items).toHaveLength(0);
    expect(result.current.count).toBe(0);
    expect(result.current.total).toBe(0);
    expect(result.current.isOpen).toBe(false);
  });
  it("CT-22 adicionar item abre o carrinho e atualiza contador", () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addItem(p("1", 12.9)));
    expect(result.current.count).toBe(1);
    expect(result.current.isOpen).toBe(true);
  });
  it("CT-23 adicionar o mesmo produto incrementa a quantidade", () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => { result.current.addItem(p("1", 10)); result.current.addItem(p("1", 10)); });
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].quantity).toBe(2);
  });
  it("CT-24 total soma preço x quantidade de vários produtos", () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => { result.current.addItem(p("1", 12.9)); result.current.addItem(p("2", 18.5)); });
    act(() => result.current.updateQuantity("1", 3));
    expect(result.current.total).toBeCloseTo(12.9 * 3 + 18.5, 2);
    expect(result.current.count).toBe(4);
  });
  it("CT-25 quantidade 0 (valor limite) remove o item", () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addItem(p("1", 10)));
    act(() => result.current.updateQuantity("1", 0));
    expect(result.current.items).toHaveLength(0);
  });
  it("CT-26 quantidade negativa remove o item", () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addItem(p("1", 10)));
    act(() => result.current.updateQuantity("1", -2));
    expect(result.current.items).toHaveLength(0);
  });
  it("CT-27 remover item inexistente não altera o carrinho", () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addItem(p("1", 10)));
    act(() => result.current.removeItem("999"));
    expect(result.current.items).toHaveLength(1);
  });
  it("CT-28 limpar esvazia o carrinho", () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => { result.current.addItem(p("1", 10)); result.current.addItem(p("2", 5)); });
    act(() => result.current.clear());
    expect(result.current.count).toBe(0);
    expect(result.current.total).toBe(0);
  });
  it("CT-29 useCart fora do CartProvider lança erro", () => {
    expect(() => renderHook(() => useCart())).toThrow();
  });
});
// ===== ProductCard =====

const base: Product = { id: "1", name: "Granola Artesanal", price: 18.5, category: "Cereais", image: "x.jpg", weight: "400g", description: "" };
const Count = () => <span data-testid="count">{useCart().count}</span>;
const setup = (product: Product) =>
  render(
    <MemoryRouter><CartProvider><ProductCard product={product} /><Count /></CartProvider></MemoryRouter>
  );

describe("ProductCard (interface)", () => {
  it("CT-30 exibe nome, categoria, peso e preço formatado", () => {
    setup(base);
    expect(screen.getByText("Granola Artesanal")).toBeInTheDocument();
    expect(screen.getByText("Cereais")).toBeInTheDocument();
    expect(screen.getByText("400g")).toBeInTheDocument();
    expect(screen.getByText("R$ 18,50")).toBeInTheDocument();
  });
  it("CT-31 produto com desconto mostra selo, preço original e preço final", () => {
    setup({ ...base, price: 17.58, originalPrice: 18.5, discountPercent: 5 });
    expect(screen.getByText("-5%")).toBeInTheDocument();
    expect(screen.getByText("R$ 18,50")).toBeInTheDocument();
    expect(screen.getByText("R$ 17,58")).toBeInTheDocument();
  });
  it("CT-32 produto sem desconto não mostra selo", () => {
    setup(base);
    expect(screen.queryByText(/^-\d+%$/)).toBeNull();
  });
  it("CT-33 botão Adicionar coloca o produto no carrinho", () => {
    setup(base);
    fireEvent.click(screen.getByRole("button", { name: /adicionar/i }));
    expect(screen.getByTestId("count").textContent).toBe("1");
  });
});
