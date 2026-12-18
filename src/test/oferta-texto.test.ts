import { describe, expect, it } from "vitest";
import { OFERTA_VACIA, aplicarLectura, pendientesOferta, repasoOferta } from "@/lib/empleo";

describe("oferta contada con sus palabras", () => {
  it("solo pregunta lo que falta y prepara el carné del vehículo", () => {
    const { oferta, dichas } = aplicarLectura(
      OFERTA_VACIA,
      {
        sector: "mercancias",
        vehiculo: ["trailer"],
        localidad: "Arteixo",
        provincia: "A Coruña",
        ambito: "nacional",
        salario_min: 2200,
      },
      [],
    );
    expect(oferta.permisos).toEqual(["CE"]);
    expect(oferta.extras).toEqual(["cap", "tacografo"]);
    expect(oferta.salario_min).toBe("2200");
    expect(pendientesOferta(oferta, dichas)).toEqual(["horario", "ventajas", "empresa"]);
    expect(
      pendientesOferta(
        { ...oferta, jornada: "completa", contrato: "indefinido", empresa_nombre: "X" },
        [...dichas, "experiencia_min"],
      ),
    ).toEqual(["ventajas"]);
  });

  it("respeta lo que dijo y lo que ya había contestado", () => {
    const antes = { ...OFERTA_VACIA, empresa_nombre: "Transportes Ejemplo", jornada: "completa" };
    const { oferta, dichas } = aplicarLectura(
      antes,
      {
        vehiculo: ["autocar"],
        sector: "viajeros",
        permisos: ["DE"],
        extras: ["cap"],
        contrato: "temporal",
        ventajas: ["dietas"],
      },
      [],
    );
    expect(oferta.permisos).toEqual(["DE"]);
    expect(oferta.extras).toEqual(["cap"]);
    expect(oferta.empresa_nombre).toBe("Transportes Ejemplo");
    expect(pendientesOferta(oferta, dichas)).toEqual(["lugar", "salario", "empresa"]);
  });

  it("un vehículo de otro sector se vuelve a preguntar", () => {
    const { oferta, dichas } = aplicarLectura(
      OFERTA_VACIA,
      { sector: "mercancias", vehiculo: ["autobus"] },
      [],
    );
    expect(oferta.vehiculo).toEqual([]);
    expect(pendientesOferta(oferta, dichas)[0]).toBe("vehiculo");
  });

  it("el repaso enseña cada tarjeta", () => {
    const { oferta } = aplicarLectura(
      OFERTA_VACIA,
      { sector: "reparto", vehiculo: ["furgoneta"], salario_min: 1800, salario_max: 2000 },
      [],
    );
    const r = repasoOferta(oferta);
    expect(r.map((f) => f.paso)).toEqual([
      "sector",
      "vehiculo",
      "requisitos",
      "lugar",
      "horario",
      "salario",
      "ventajas",
      "empresa",
      "empresa",
    ]);
    expect(r.find((f) => f.paso === "salario")?.v).toMatch(/1\.800.*2\.000.*brutos al mes/);
    expect(r.find((f) => f.paso === "lugar")?.v).toBe("");
    expect(r.find((f) => f.paso === "ventajas")?.s).toBe(
      "Lo hemos supuesto, confírmalo: incorporación flexible · 1 plaza",
    );
    expect(
      repasoOferta(oferta, [], ["describir", "ventajas"]).find((f) => f.paso === "ventajas")?.s,
    ).toBeUndefined();
  });
});
