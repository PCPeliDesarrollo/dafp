import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cobrosFacturacionComercio,
  cuadrarTarjetas,
  descontarDelCuadre,
  filaTarjeta,
  type VentaTarjeta,
} from "./facturacion-comercio";
import { parseBankCsv } from "./bank-csv";

const banco = new Map([["2026-07-08", 224.62]]);
const albaran: VentaTarjeta = { id: "alb-10#0374", fecha: "2026-07-08", tpv: 17.4, pvd: 47.1 };

test("suma la facturación comercio por fecha de venta, no por fecha del banco", () => {
  const csv = [
    "Fecha de la operación,Tipo movimiento,Importe,Saldo",
    "2026-07-09,358934990 facturacion comercio     2026-07-08,200.00,1000",
    "2026-07-10,358934990 facturacion comercio     2026-07-08,24.62,1024.62",
    "2026-07-10,trf. el risco,10,1034.62",
  ].join("\n");
  const res = cobrosFacturacionComercio(parseBankCsv(csv, "x").cardIncomes);
  assert.deepEqual([...res.porDia], [["2026-07-08", 224.62]]);
});

test("solo añade lo que no está ya anotado en albaranes", () => {
  const [d] = cuadrarTarjetas(banco, [albaran], new Set());
  assert.equal(d!.accion, "anadir");
  assert.equal(d!.nuevo, 208.35); // 224,62 del banco son 225,75 cobrados
});

test("volver a subir el extracto no suma dos veces", () => {
  const [d] = cuadrarTarjetas(banco, [albaran], new Set());
  const fila = filaTarjeta(d!);
  const guardado = { id: fila.id, fecha: fila.fecha, tpv: fila.tpv_amount!, pvd: null };
  const [otra] = cuadrarTarjetas(banco, [albaran, guardado], new Set());
  assert.equal(otra!.accion, "hecho");
});

test("si luego llega el albarán, el apunte se reduce conservando el PVD", () => {
  const previo = { id: "tarjeta-banco-2026-07-08", fecha: "2026-07-08", tpv: 207.22, pvd: 50 };
  const nuevoAlbaran = { id: "alb-2", fecha: "2026-07-08", tpv: 100, pvd: 10 };
  const [d] = cuadrarTarjetas(banco, [albaran, nuevoAlbaran, previo], new Set());
  assert.equal(d!.accion, "actualizar");
  assert.equal(filaTarjeta(d!).tpv_amount, 108.35);
  assert.equal(filaTarjeta(d!).beneficio, 58.35);
});

test("cuenta como cobro con tarjeta, a nadie y sin beneficio", () => {
  const fila = filaTarjeta(cuadrarTarjetas(banco, [], new Set())[0]!);
  assert.equal(fila.empleado, "Banco");
  assert.equal(fila.tpv_amount, 225.75);
  assert.equal(fila.efectivo_amount, 0);
  assert.equal(fila.beneficio, 0);
  assert.equal(fila.pvd, null);
});

test("un mes con cuentas cerradas no se toca", () => {
  const [d] = cuadrarTarjetas(banco, [], new Set(["2026-07"]));
  assert.equal(d!.accion, "cerrado");
});

test("si los albaranes superan al banco solo se avisa; la comisión no es exceso", () => {
  const de = (tpv: number) =>
    cuadrarTarjetas(banco, [{ ...albaran, tpv }], new Set())[0]!.accion;
  assert.equal(de(245.86), "exceso");
  assert.equal(de(225.3), "cuadra");
});

test("no duplica tarjeta anotada con la fecha de un día cercano", () => {
  const extracto = new Map([
    ["2026-12-10", 156.9],
    ["2026-12-12", 345.76],
    ["2026-12-14", 2735.94],
    ["2026-12-16", 18.66],
    ["2026-12-18", 561.04],
  ]);
  const v = (fecha: string, tpv: number) => ({ id: `alb-${fecha}`, fecha, tpv, pvd: null });
  const dias = cuadrarTarjetas(
    extracto,
    [v("2026-12-10", 154.7), v("2026-12-18", 563.9), v("2026-12-11", 570.8), v("2026-12-12", 286), v("2026-12-14", 378.9), v("2026-12-16", 12), v("2026-12-17", 6.75)],
    new Set(),
  );
  const nuevos = Object.fromEntries(dias.map((d) => [d.fecha.slice(8), d.nuevo]));
  assert.deepEqual(nuevos, {
    "10": 2.99, "11": 0, "12": 61.5, "14": 1799.99, "16": 0, "17": 0, "18": 0,
  });
});

test("el albarán apuntado después del cuadre se descuenta una sola vez", () => {
  const cuadre = [{ id: "tarjeta-banco-2026-12-28", fecha: "2026-12-28", tpv: 373.31, pvd: null }];
  const alb = { id: "alb-9", fecha: "2026-12-28", tpv: 100 };
  assert.equal(descontarDelCuadre([alb], [], cuadre).cambios[0]!.tpv, 273.31);
  assert.deepEqual(descontarDelCuadre([alb], [alb], cuadre).cambios, []);
  const otroDia = descontarDelCuadre([{ ...alb, fecha: "2026-12-26" }], [], cuadre);
  assert.deepEqual(otroDia, { cambios: [], revisar: ["2026-12-28"] });
});

test("cuenta el albarán del día siguiente al último cobro del extracto", () => {
  const dias = cuadrarTarjetas(
    new Map([["2026-12-16", 18.66]]),
    [
      { id: "a", fecha: "2026-12-16", tpv: 12, pvd: null },
      { id: "b", fecha: "2026-12-17", tpv: 6.75, pvd: null },
    ],
    new Set(),
  );
  assert.equal(dias[0]!.nuevo, 0);
});
