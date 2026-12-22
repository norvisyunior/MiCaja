import { describe, expect, it } from 'vitest';
import {
  calcularDigitalDesde,
  calcularEfectivoDesde,
  puedeExtraer,
  redondearCapital,
  valorarInventario,
} from './capitalCalculos';

describe('redondearCapital', () => {
  it('redondea a dos decimales', () => {
    expect(redondearCapital(1.234)).toBe(1.23);
    expect(redondearCapital(1.235)).toBe(1.24);
  });
});

describe('calcularEfectivoDesde', () => {
  const base = {
    semilla: 1000,
    ventasEfectivo: 500,
    entradas: 0,
    retiros: 0,
    gastosCaja: 0,
    comprasCaja: 0,
    otrasSalidas: 0,
  };

  it('suma la semilla y las ventas en efectivo sin duplicarlas', () => {
    expect(calcularEfectivoDesde(base)).toBe(1500);
    // La venta en efectivo entra una sola vez, no una por venta ni por pago.
    expect(calcularEfectivoDesde({ ...base, ventasEfectivo: 800 })).toBe(1800);
  });

  it('una inyección del propietario incrementa el efectivo', () => {
    expect(calcularEfectivoDesde({ ...base, entradas: 200 })).toBe(1700);
  });

  it('una extracción del propietario reduce el efectivo', () => {
    expect(calcularEfectivoDesde({ ...base, retiros: 300 })).toBe(1200);
  });

  it('resta gastos de caja y otras salidas sin contarlas dos veces', () => {
    expect(
      calcularEfectivoDesde({ ...base, gastosCaja: 100, otrasSalidas: 50 })
    ).toBe(1350);
  });

  it('resta las compras de mercancía pagadas en efectivo', () => {
    expect(calcularEfectivoDesde({ ...base, comprasCaja: 300 })).toBe(1200);
  });

  it('combina todos los conceptos en el saldo final', () => {
    expect(
      calcularEfectivoDesde({
        semilla: 1000,
        ventasEfectivo: 500,
        entradas: 200,
        retiros: 100,
        gastosCaja: 50,
        comprasCaja: 75,
        otrasSalidas: 25,
      })
    ).toBe(1450);
  });
});

describe('calcularDigitalDesde', () => {
  it('separa el dinero digital del efectivo', () => {
    expect(calcularDigitalDesde(3000, 200)).toBe(2800);
    expect(calcularDigitalDesde(0, 0)).toBe(0);
  });

  it('puede quedar negativo si se pagó más de lo cobrado por esa vía', () => {
    expect(calcularDigitalDesde(100, 250)).toBe(-150);
  });

  it('resta las compras de mercancía pagadas por vía digital', () => {
    expect(calcularDigitalDesde(3000, 200, 500)).toBe(2300);
    expect(calcularDigitalDesde(100, 0, 250)).toBe(-150);
  });
});

describe('valorarInventario', () => {
  it('valora a precio de venta y a costo, sin mezclarlos', () => {
    const valor = valorarInventario([
      { cantidad: 10, precio: 100, costo: 60 },
      { cantidad: 0, precio: 50, costo: 20 },
      { cantidad: 5, precio: 200, costo: null },
    ]);
    expect(valor.valorVenta).toBe(2000);
    expect(valor.valorCosto).toBe(600);
    expect(valor.diferencia).toBe(1400);
    expect(valor.productosConStock).toBe(2);
    expect(valor.productosSinCosto).toBe(1);
  });

  it('el valor a precio de venta no es el costo ni el efectivo', () => {
    const valor = valorarInventario([{ cantidad: 4, precio: 50, costo: 20 }]);
    expect(valor.valorVenta).toBe(200);
    expect(valor.valorCosto).toBe(80);
    expect(valor.diferencia).toBe(120);
  });

  it('excluye productos agotados aunque conserven precio histórico', () => {
    const valor = valorarInventario([
      { cantidad: 0, precio: 1000, costo: 500 },
      { cantidad: 3, precio: 100, costo: 40 },
    ]);
    expect(valor.valorVenta).toBe(300);
    expect(valor.productosConStock).toBe(1);
  });

  it('actualiza el valor comercial de venta cuando cambia la existencia', () => {
    const antes = valorarInventario([{ cantidad: 10, precio: 100, costo: 60 }]);
    const despues = valorarInventario([{ cantidad: 6, precio: 100, costo: 60 }]);
    expect(antes.valorVenta).toBe(1000);
    expect(despues.valorVenta).toBe(600);
    expect(despues.valorCosto).toBe(360);
  });

  it('actualiza el valor de venta cuando cambia el precio', () => {
    const antes = valorarInventario([{ cantidad: 10, precio: 100, costo: 60 }]);
    const despues = valorarInventario([{ cantidad: 10, precio: 120, costo: 60 }]);
    expect(antes.valorVenta).toBe(1000);
    expect(despues.valorVenta).toBe(1200);
    expect(despues.diferencia).toBe(600);
  });

  it('actualiza el valor al costo cuando cambia el costo unitario', () => {
    const antes = valorarInventario([{ cantidad: 10, precio: 100, costo: 60 }]);
    const despues = valorarInventario([{ cantidad: 10, precio: 100, costo: 70 }]);
    expect(antes.valorCosto).toBe(600);
    expect(despues.valorCosto).toBe(700);
    expect(despues.diferencia).toBe(300);
  });

  it('un inventario vacío no aporta capital', () => {
    expect(valorarInventario([])).toEqual({
      valorVenta: 0,
      valorCosto: 0,
      diferencia: 0,
      productosConStock: 0,
      productosSinCosto: 0,
    });
  });
});

describe('puedeExtraer', () => {
  it('permite extraer hasta el saldo exacto', () => {
    expect(puedeExtraer(1000, 500)).toBe(true);
    expect(puedeExtraer(1000, 1000)).toBe(true);
  });

  it('bloquea una extracción superior al saldo', () => {
    expect(puedeExtraer(1000, 1000.01)).toBe(false);
    expect(puedeExtraer(0, 50)).toBe(false);
  });

  it('rechaza importes no válidos', () => {
    expect(puedeExtraer(100, 0)).toBe(false);
    expect(puedeExtraer(100, -10)).toBe(false);
    expect(puedeExtraer(Number.NaN, 10)).toBe(false);
  });
});

describe('composición del capital comercial', () => {
  it('suma efectivo, digital e inventario sin duplicar dinero', () => {
    const efectivo = calcularEfectivoDesde({
      semilla: 500,
      ventasEfectivo: 800,
      entradas: 100,
      retiros: 50,
      gastosCaja: 30,
      comprasCaja: 0,
      otrasSalidas: 20,
    });
    const digital = calcularDigitalDesde(1200, 150);
    const inventario = valorarInventario([
      { cantidad: 10, precio: 100, costo: 60 },
      { cantidad: 4, precio: 50, costo: 20 },
    ]);

    expect(efectivo).toBe(1300);
    expect(digital).toBe(1050);
    expect(inventario.valorVenta).toBe(1200);

    const capital = efectivo + digital + inventario.valorVenta;
    expect(capital).toBe(3550);

    // El inventario no está dentro del efectivo ni del digital.
    expect(capital).toBe(efectivo + digital + inventario.valorVenta);
  });

  it('una inyección aumenta el capital total solo una vez', () => {
    const sinInyeccion =
      calcularEfectivoDesde({
        semilla: 1000,
        ventasEfectivo: 0,
        entradas: 0,
        retiros: 0,
        gastosCaja: 0,
        comprasCaja: 0,
        otrasSalidas: 0,
      }) + calcularDigitalDesde(0, 0);
    const conInyeccion =
      calcularEfectivoDesde({
        semilla: 1000,
        ventasEfectivo: 0,
        entradas: 500,
        retiros: 0,
        gastosCaja: 0,
        comprasCaja: 0,
        otrasSalidas: 0,
      }) + calcularDigitalDesde(0, 0);
    expect(conInyeccion - sinInyeccion).toBe(500);
  });
});
