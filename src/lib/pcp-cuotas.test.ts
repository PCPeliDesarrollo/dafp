import { test } from "node:test";
import assert from "node:assert/strict";
import { composeCuotas, cuotasTotalMatches, ingresoPcpSinCoste, type CuotasCapture } from "./pcp-cuotas.ts";
const capture: CuotasCapture = { fecha: "2026-12-29", total: 25, cuotas: [
  { cliente: "Araceli Castaño", periodo: "Julio 2026", importe: 0 },
  { cliente: "Eduardo Maya Aspano", periodo: "Diciembre 2026", importe: 25 },
] };
test("una cuota a cero se marca como tarjeta y no suma dinero ni beneficio", () => {
  const [row] = composeCuotas(capture, "Otros");
  assert.equal(row.metodo_pago, "tpv");
  assert.equal(row.total_venta, 0);
  assert.equal(row.tpv_amount, 0);
  assert.equal(row.efectivo_amount, 0);
  assert.equal(row.beneficio, 0);
  assert.match(row.cliente!, /Tarjeta: importe pendiente/);
});
test("todas las cuotas usan la fecha de cabecera y conservan el mes como información", () => {
  const rows = composeCuotas(capture, "Otros");
  assert.deepEqual(rows.map((r) => r.fecha), ["2026-12-29", "2026-12-29"]);
  assert.match(rows[0].cliente!, /Julio 2026/);
});
test("los importes visibles tienen PVD cero y beneficio igual al ingreso", () => {
  const row = composeCuotas(capture, "Otros")[1];
  assert.equal(row.total_venta, 25);
  assert.equal(row.efectivo_amount, 25);
  assert.equal(row.metodo_pago, "efectivo");
  assert.equal(row.pvd, 0);
  assert.equal(row.beneficio, 25);
});
test("todos los ingresos PCP tienen coste cero sin alterar identidad, cliente o cobros", () => {
  const original = { ...composeCuotas(capture, "Otros")[1], pvd: 5, beneficio: 20 };
  const row = ingresoPcpSinCoste(original);
  assert.equal(row.pvd, 0);
  assert.equal(row.beneficio, 25);
  assert.equal(row.id, original.id);
  assert.equal(row.cliente, original.cliente);
  assert.equal(row.efectivo_amount, original.efectivo_amount);
  assert.equal(original.pvd, 5);
});
test("corregir importe o comercial mantiene el ID para no duplicar la cuota", () => {
  const corrected = { ...capture, total: 30, cuotas: capture.cuotas.map((r) => r.importe ? { ...r, importe: 30 } : r) };
  assert.deepEqual(composeCuotas(capture, "Otros").map((r) => r.id), composeCuotas(corrected, "Cristina").map((r) => r.id));
});
test("no se guarda una lectura cuyo total no cuadra", () => {
  const mismatch = { ...capture, total: 26 };
  assert.equal(cuotasTotalMatches(mismatch), false);
  assert.throws(() => composeCuotas(mismatch, "Otros"), /no coincide/);
});
test("las cuotas repetidas no se pisan silenciosamente", () => {
  assert.throws(() => composeCuotas({ ...capture, cuotas: [...capture.cuotas, capture.cuotas[0]] }, "Otros"), /repetida/);
});
test("una fecha de cabecera imposible no se contabiliza", () => {
  assert.throws(() => composeCuotas({ ...capture, fecha: "2026-02-30" }, "Otros"));
});
