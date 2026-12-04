const assert = require("assert");
const V = require("../validacion-formularios.js");

const HOY = new Date(2026, 11, 4);

const tests = [
  ["Servicio válido del catálogo", () => {
    const r = V.validarServicio("Nivelación con Base Rubber", 8);
    assert.strictEqual(r.valido, true);
    assert.strictEqual(r.valor.precio, 8);
    assert.strictEqual(r.valor.precioCorregido, false);
  }],
  ["Servicio con precio manipulado en DOM → corrige al oficial", () => {
    const r = V.validarServicio("Polygel Esculpido o Tips", 1);
    assert.strictEqual(r.valido, true);
    assert.strictEqual(r.valor.precio, 11);
    assert.strictEqual(r.valor.precioCorregido, true);
  }],
  ["Servicio fuera del catálogo → rechazado", () => {
    assert.strictEqual(V.validarServicio("Uñas Gratis VIP", 0).valido, false);
  }],
  ["Fecha válida (Sábado 2026-12-05)", () => {
    assert.strictEqual(V.validarFecha("2026-12-05", HOY).valido, true);
  }],
  ["Fecha lunes (no laboral) → rechazada", () => {
    assert.strictEqual(V.validarFecha("2026-12-07", HOY).valido, false);
  }],
  ["Fecha pasada → rechazada", () => {
    assert.strictEqual(V.validarFecha("2026-11-29", HOY).valido, false);
  }],
  ["Fecha inexistente (2026-02-30) → rechazada", () => {
    assert.strictEqual(V.validarFecha("2026-02-30", HOY).valido, false);
  }],
  ["Fecha > 90 días adelante → rechazada", () => {
    assert.strictEqual(V.validarFecha("2027-06-05", HOY).valido, false);
  }],
  ["Turno válido (Mañana)", () => {
    assert.strictEqual(V.validarTurno("Mañana (9:00 AM - 1:00 PM)").valido, true);
  }],
  ["Turno manipulado → rechazado", () => {
    assert.strictEqual(V.validarTurno("Madrugada (3:00 AM)").valido, false);
  }],
  ["Nombre válido con acentos y espacios múltiples", () => {
    const r = V.validarNombre("  María   José   Pérez  ");
    assert.strictEqual(r.valido, true);
    assert.strictEqual(r.valor, "María José Pérez");
  }],
  ["Nombre solo espacios → rechazado", () => {
    assert.strictEqual(V.validarNombre("     ").valido, false);
  }],
  ["Nombre con números o XSS → rechazado", () => {
    assert.strictEqual(V.validarNombre("Maria123").valido, false);
    assert.strictEqual(V.validarNombre("<script>alert(1)</script>").valido, false);
  }],
  ["Nombre con repetición absurda → rechazado", () => {
    assert.strictEqual(V.validarNombre("Aaaaaa").valido, false);
  }],
  ["Diseño vacío (opcional) → válido", () => {
    assert.strictEqual(V.validarDiseno("").valido, true);
  }],
  ["Diseño con URL spam → rechazado", () => {
    assert.strictEqual(V.validarDiseno("Mira https://spam.com/oferta").valido, false);
  }],
  ["Diseño > 160 caracteres → rechazado", () => {
    assert.strictEqual(V.validarDiseno("a".repeat(161)).valido, false);
  }],
  ["Progreso 3/4 cuando solo falta el nombre", () => {
    const p = V.calcularProgresoCita({
      servicioNombre: "Nivelación con Base Rubber",
      servicioPrecio: 8,
      fechaISO: "2026-12-05",
      turno: "Mañana (9:00 AM - 1:00 PM)",
      nombre: "",
      diseno: "",
    }, HOY);
    assert.strictEqual(p.completados, 3);
    assert.strictEqual(p.porcentaje, 75);
    assert.strictEqual(p.listoParaEnviar, false);
  }],
  ["Progreso 4/4 listo para enviar cuando todos los pasos son válidos", () => {
    const p = V.calcularProgresoCita({
      servicioNombre: "Nivelación con Base Rubber",
      servicioPrecio: 8,
      fechaISO: "2026-12-05",
      turno: "Mañana (9:00 AM - 1:00 PM)",
      nombre: "Sofía Mendoza",
      diseno: "Cat eye rosado suave",
    }, HOY);
    assert.strictEqual(p.completados, 4);
    assert.strictEqual(p.porcentaje, 100);
    assert.strictEqual(p.listoParaEnviar, true);
  }],
  ["Formulario completo válido con 3 extras y recálculo exacto", () => {
    const r = V.validarFormularioCita({
      servicioNombre: "Combo Dúo Jelly Tip + Pedi Spa",
      servicioPrecio: 1,
      fechaISO: "2026-12-06",
      turno: "Tarde (2:00 PM - 6:00 PM)",
      nombre: "Valentina Rodríguez",
      diseno: "Francesa fina color vino con brillo",
      extras: {
        extraCatEye: true,
        extraFrancesa: false,
        extraRetiro: true,
        extraCristales: true,
      },
    }, HOY);
    assert.strictEqual(r.valido, true);
    assert.strictEqual(r.datosLimpios.total, 17);
    assert.strictEqual(r.datosLimpios.totalFormateado, "$17.00");
    assert.strictEqual(r.progreso.listoParaEnviar, true);
  }],
  ["Extra no reconocido inyectado → rechazado", () => {
    assert.strictEqual(V.validarExtras({ extraDescuentoFalso: true }).valido, false);
  }],
];

let passed = 0;
for (const [name, fn] of tests) {
  fn();
  passed++;
}
console.log(`PASS: ${passed}/${tests.length} pruebas de validación superadas.`);
