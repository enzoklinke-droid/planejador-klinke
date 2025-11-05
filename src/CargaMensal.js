import React, { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, query, orderBy, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebaseConfig";
import jsPDF from "jspdf";

export default function CargaMensal() {
  // pedidos do mês
  const [pedidos, setPedidos] = useState([]);
  // capacidade editável vinda do banco
  const [cap, setCap] = useState({ TORRES: 210, PUXADORES: 55 });
  const [capEdicao, setCapEdicao] = useState({ TORRES: 210, PUXADORES: 55 });
  const [carregandoCap, setCarregandoCap] = useState(true);

  // seleção de dia para ver agenda
  const [selecionado, setSelecionado] = useState(null);

  const dias = useMemo(() => Array.from({ length: 31 }, (_, i) => i + 1), []);

  // ---- 1) carrega capacidade do Firestore (config/capacidade) ----
  useEffect(() => {
    (async () => {
      try {
        const ref = doc(db, "config", "capacidade");
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data();
          const TORRES = Number(data?.TORRES ?? 210);
          const PUXADORES = Number(data?.PUXADORES ?? 55);
          setCap({ TORRES, PUXADORES });
          setCapEdicao({ TORRES, PUXADORES });
        } else {
          // cria com defaults
          await setDoc(ref, { TORRES: 210, PUXADORES: 55 });
          setCap({ TORRES: 210, PUXADORES: 55 });
          setCapEdicao({ TORRES: 210, PUXADORES: 55 });
        }
      } catch (e) {
        console.error(e);
        setCap({ TORRES: 210, PUXADORES: 55 });
        setCapEdicao({ TORRES: 210, PUXADORES: 55 });
      } finally {
        setCarregandoCap(false);
      }
    })();
  }, []);

  const salvarCapacidade = async () => {
    const TORRES = Math.max(0, Number(capEdicao.TORRES || 0));
    const PUXADORES = Math.max(0, Number(capEdicao.PUXADORES || 0));
    await setDoc(doc(db, "config", "capacidade"), { TORRES, PUXADORES }, { merge: true });
    setCap({ TORRES, PUXADORES });
  };

  // ---- 2) assina pedidos (por prazo) ----
  useEffect(() => {
    const qy = query(collection(db, "pedidos"), orderBy("prazo", "asc"));
    const unsub = onSnapshot(qy, (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setPedidos(rows);
    });
    return () => unsub();
  }, []);

  // ---- 3) alocação: SEMPRE do dia 1 → 31, respeitando limites cap ----
  const { linhas, tarefasDia, cargaDia } = useMemo(() => {
    const capacidade = cap;
    const carga = dias.map(() => ({ TORRES: 0, PUXADORES: 0 }));
    const tarefas = dias.map(() => []);

    // mais urgente entra primeiro na fila
    const ord = [...pedidos].sort(
      (a, b) => new Date(a.prazo || "2099-12-31") - new Date(b.prazo || "2099-12-31")
    );

    ord.forEach((p) => {
      const fam = p.familia === "PUXADORES" ? "PUXADORES" : "TORRES";
      let resto = Number(p.qtd || 0);

      for (let diaIdx = 0; diaIdx < 31 && resto > 0; diaIdx++) {
        const usado = carga[diaIdx][fam];
        const disp = Math.max(0, (capacidade[fam] || 0) - usado);
        if (disp <= 0) continue;

        const alocar = Math.min(disp, resto);
        carga[diaIdx][fam] += alocar;
        resto -= alocar;

        tarefas[diaIdx].push({
          ...p,
          qtd: alocar, // fração alocada nesse dia
        });
      }
    });

    const linhasTabela = dias.map((d, i) => {
      const t = carga[i].TORRES;
      const p = carga[i].PUXADORES;
      const pctT = cap.TORRES > 0 ? (t / cap.TORRES) * 100 : 0;
      const pctP = cap.PUXADORES > 0 ? (p / cap.PUXADORES) * 100 : 0;
      return { dia: d, torres: t, puxadores: p, pctT, pctP };
    });

    return { linhas: linhasTabela, tarefasDia: tarefas, cargaDia: carga };
  }, [pedidos, dias, cap]);

  // ---- estilos auxiliares ----
  const corPct = (pct) => (pct >= 100 ? "#b91c1c" : pct >= 80 ? "#c2410c" : "#166534");

  const Barra = ({ pct }) => (
    <div style={{ width: "100%", height: 10, background: "#eee", borderRadius: 6 }}>
      <div
        style={{
          width: `${Math.min(100, pct).toFixed(1)}%`,
          height: 10,
          borderRadius: 6,
          background: corPct(pct),
          transition: "width .3s",
        }}
      />
    </div>
  );

  const agendaSelecionada = useMemo(() => {
    if (!selecionado) return [];
    const idx = selecionado - 1;
    return (tarefasDia[idx] || []).map((t, i) => ({
      ordem: i + 1,
      numero: t.numero,
      familia: t.familia,
      item: t.item,
      acabamento: t.acabamento,
      qtd: t.qtd,
      prazo: t.prazo,
      status: t.status || "PENDENTE",
    }));
  }, [selecionado, tarefasDia]);

  // ---- 4) PDF mensal: plano diário com checkboxes ----
  const gerarRelatorioMensalPDF = () => {
    const pdf = new jsPDF("p", "mm", "a4");
    const margemX = 12;
    const largura = pdf.internal.pageSize.getWidth();
    const altura = pdf.internal.pageSize.getHeight();

    const novaPagina = (titulo) => {
      pdf.setFontSize(16);
      pdf.text("KLINKE — Plano Diário de Produção", margemX, 14);
      pdf.setFontSize(11);
      pdf.text(`Gerado em: ${new Date().toLocaleDateString("pt-BR")}`, margemX, 21);
      pdf.setFontSize(13);
      pdf.text(titulo, margemX, 30);
      return 36; // y inicial
    };

    let y = novaPagina("Resumo por Dia (1–31)");

    // resumo de capacidade por dia
    pdf.setFontSize(10);
    linhas.forEach((l, idx) => {
      const linhaTxt = `Dia ${String(l.dia).padStart(2, "0")}  |  Torres: ${l.torres}/${cap.TORRES} (${l.pctT.toFixed(
        1
      )}%)  |  Puxadores: ${l.puxadores}/${cap.PUXADORES} (${l.pctP.toFixed(1)}%)`;
      pdf.text(linhaTxt, margemX, y);
      y += 6;
      if (y > altura - 20) {
        pdf.addPage();
        y = novaPagina("Resumo por Dia (continuação)");
      }
    });

    // blocos por dia com tarefas + checkbox "Feito"
    for (let d = 1; d <= 31; d++) {
      const idx = d - 1;
      const tarefas = tarefasDia[idx] || [];
      if (!tarefas.length) continue;

      pdf.addPage();
      y = novaPagina(
        `Dia ${String(d).padStart(2, "0")} — Capacidade: Torres ${cargaDia[idx].TORRES}/${cap.TORRES} | Puxadores ${cargaDia[idx].PUXADORES}/${cap.PUXADORES}`
      );

      // cabeçalho da tabela do dia
      const headers = ["#", "Pedido", "Família", "Item", "Acab.", "Qtd", "Prazo", "Feito"];
      const colX = [margemX, margemX + 10, margemX + 35, margemX + 63, margemX + 132, margemX + 156, margemX + 170, margemX + 190];
      pdf.setFontSize(10);
      headers.forEach((h, i) => pdf.text(h, colX[i], y));
      y += 5;
      pdf.setLineWidth(0.2);
      pdf.line(margemX, y, largura - margemX, y);
      y += 4;

      tarefas.forEach((t, i) => {
        const prazoBR = t.prazo ? t.prazo.split("-").reverse().join("/") : "-";
        const linhaAlt = 6;

        // quebra de página
        if (y > altura - 20) {
          pdf.addPage();
          y = novaPagina(`Dia ${String(d).padStart(2, "0")} — (continuação)`);
          pdf.setFontSize(10);
          headers.forEach((h, j) => pdf.text(h, colX[j], y));
          y += 5;
          pdf.line(margemX, y, largura - margemX, y);
          y += 4;
        }

        pdf.text(String(i + 1), colX[0], y);
        pdf.text(String(t.numero || "-"), colX[1], y);
        pdf.text(String(t.familia || "-"), colX[2], y);
        pdf.text(String(t.item || "-").slice(0, 32), colX[3], y);
        pdf.text(String(t.acabamento || "-"), colX[4], y);
        pdf.text(String(t.qtd || 0), colX[5], y);
        pdf.text(prazoBR, colX[6], y);

        // checkbox "Feito"
        pdf.rect(colX[7] - 2, y - 4.5, 4, 4);

        y += linhaAlt;
      });

      // rodapé do dia: espaço p/ assinatura
      y += 6;
      pdf.text("Responsável:", margemX, y);
      pdf.line(margemX + 25, y + 0.7, margemX + 90, y + 0.7);
      pdf.text("Data:", margemX + 100, y);
      pdf.line(margemX + 116, y + 0.7, margemX + 160, y + 0.7);
    }

    pdf.save(`Plano_Diario_KLINKE_${new Date().toLocaleDateString("pt-BR")}.pdf`);
  };

  if (carregandoCap) {
    return <div style={{ padding: 10, color: "#6b7280" }}>Carregando capacidade…</div>;
  }

  return (
    <div style={{ fontFamily: "Arial, system-ui, sans-serif" }}>
      {/* ⚙️ Config de capacidade (salva no banco) */}
      <div
        style={{
          marginBottom: 12,
          display: "flex",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <strong style={{ color: "#e56b00" }}>Capacidade diária:</strong>
        <label>
          Torres:&nbsp;
          <input
            type="number"
            value={capEdicao.TORRES}
            onChange={(e) => setCapEdicao((c) => ({ ...c, TORRES: e.target.value }))}
            style={inNum}
          />
        </label>
        <label>
          Puxadores:&nbsp;
          <input
            type="number"
            value={capEdicao.PUXADORES}
            onChange={(e) => setCapEdicao((c) => ({ ...c, PUXADORES: e.target.value }))}
            style={inNum}
          />
        </label>
        <button onClick={salvarCapacidade} style={btSave}>Salvar capacidade</button>

        <button onClick={gerarRelatorioMensalPDF} style={btPdf}>📄 Gerar Relatório Diário (PDF)</button>
      </div>

      <h2 style={{ color: "#e56b00", margin: "0 0 12px" }}>
        📅 Carga de Produção (1–31) — prioriza prazos, aloca desde o dia 1
      </h2>

      <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
          <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
            <tr style={{ background: "#fff7ed", color: "#9a3412" }}>
              <th style={th}>Dia</th>
              <th style={th}>Torres (qtd / {cap.TORRES})</th>
              <th style={th}>% Torres</th>
              <th style={th}>Puxadores (qtd / {cap.PUXADORES})</th>
              <th style={th}>% Puxadores</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, idx) => (
              <tr
                key={l.dia}
                onClick={() => setSelecionado(l.dia)}
                style={{
                  background: idx % 2 === 0 ? "#ffffff" : "#f9fafb",
                  borderTop: "1px solid #e5e7eb",
                  cursor: "pointer",
                }}
              >
                <td style={{ ...td, fontWeight: 700, textAlign: "center" }}>{l.dia}</td>
                <td style={{ ...td, textAlign: "center" }}>{l.torres} / {cap.TORRES}</td>
                <td style={{ ...td, minWidth: 180 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Barra pct={l.pctT} />
                    <span style={{ fontWeight: 700, color: corPct(l.pctT), width: 56, textAlign: "right" }}>
                      {l.pctT.toFixed(1)}%
                    </span>
                  </div>
                </td>
                <td style={{ ...td, textAlign: "center" }}>{l.puxadores} / {cap.PUXADORES}</td>
                <td style={{ ...td, minWidth: 180 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Barra pct={l.pctP} />
                    <span style={{ fontWeight: 700, color: corPct(l.pctP), width: 56, textAlign: "right" }}>
                      {l.pctP.toFixed(1)}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
            {linhas.length === 0 && (
              <tr>
                <td colSpan={5} style={{ ...td, textAlign: "center", padding: 24, color: "#6b7280" }}>
                  Sem dados ainda — adicione pedidos.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Agenda detalhada do dia clicado */}
      {selecionado && (
        <div style={{ marginTop: 16, border: "1px solid #e5e7eb", borderRadius: 12, padding: 12, boxShadow: "0 1px 3px rgba(0,0,0,0.06)", background: "#ffffff" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0, color: "#e56b00" }}>📋 Agenda do dia {selecionado} (ordem de execução)</h3>
            <button onClick={() => setSelecionado(null)} style={btClose}>Fechar</button>
          </div>

          <div style={{ overflowX: "auto", marginTop: 12 }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "#fff7ed", color: "#9a3412" }}>
                  <th style={thSmall}>#</th>
                  <th style={thSmall}>Pedido</th>
                  <th style={thSmall}>Família</th>
                  <th style={thSmall}>Item</th>
                  <th style={thSmall}>Acab.</th>
                  <th style={thSmall}>Qtd</th>
                  <th style={thSmall}>Prazo</th>
                  <th style={thSmall}>Status</th>
                </tr>
              </thead>
              <tbody>
                {agendaSelecionada.map((t) => (
                  <tr key={`${t.numero}-${t.ordem}`} style={{ borderTop: "1px solid #e5e7eb" }}>
                    <td style={{ ...tdSmall, textAlign: "center", fontWeight: 700 }}>{t.ordem}</td>
                    <td style={{ ...tdSmall, textAlign: "center", fontWeight: 700 }}>{t.numero}</td>
                    <td style={{ ...tdSmall, textAlign: "center" }}>{t.familia}</td>
                    <td style={tdSmall}>{t.item}</td>
                    <td style={{ ...tdSmall, textAlign: "center" }}>{t.acabamento}</td>
                    <td style={{ ...tdSmall, textAlign: "center" }}>{t.qtd}</td>
                    <td style={{ ...tdSmall, textAlign: "center" }}>
                      {t.prazo ? t.prazo.split("-").reverse().join("/") : "-"}
                    </td>
                    <td style={{ ...tdSmall, textAlign: "center" }}>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: t.status === "CORTADO" ? "#dcfce7" : "#fef9c3",
                          color: t.status === "CORTADO" ? "#166534" : "#854d0e",
                          border: `1px solid ${t.status === "CORTADO" ? "#bbf7d0" : "#fde68a"}`,
                          fontWeight: 700,
                        }}
                      >
                        {t.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {agendaSelecionada.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ ...tdSmall, textAlign: "center", padding: 16, color: "#6b7280" }}>
                      Este dia não tem tarefas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* — estilos — */
const th = {
  padding: "10px 12px",
  borderBottom: "1px solid #e5e7eb",
  textAlign: "center",
  fontWeight: 800,
  fontSize: 13,
};
const td = {
  padding: "12px",
  borderLeft: "1px solid #f3f4f6",
  borderRight: "1px solid #f3f4f6",
  fontSize: 14,
  color: "#111827",
};
const thSmall = {
  padding: "8px 10px",
  borderBottom: "1px solid #e5e7eb",
  textAlign: "center",
  fontWeight: 800,
  fontSize: 12,
};
const tdSmall = {
  padding: "10px 10px",
  fontSize: 13,
  color: "#111827",
};
const inNum = {
  width: 90,
  padding: "6px 8px",
  border: "1px solid #d1d5db",
  borderRadius: 8,
};
const btSave = {
  background: "#10b981",
  color: "#fff",
  border: 0,
  borderRadius: 8,
  padding: "8px 12px",
  fontWeight: 700,
  cursor: "pointer",
};
const btPdf = {
  background: "#f3ab18",
  color: "#000",
  border: 0,
  borderRadius: 8,
  padding: "8px 12px",
  fontWeight: 700,
  cursor: "pointer",
};
const btClose = {
  background: "#f3f4f6",
  border: "1px solid #e5e7eb",
  padding: "6px 10px",
  borderRadius: 8,
  cursor: "pointer",
};
