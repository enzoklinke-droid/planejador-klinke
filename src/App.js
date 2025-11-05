import { useEffect, useState } from "react";
import { collection, addDoc, doc, updateDoc, onSnapshot, query, orderBy, getDocs, deleteDoc } from "firebase/firestore";
import { db } from "./firebaseConfig";
import CargaMensal from "./CargaMensal";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

export default function App() {
  const [pedidos, setPedidos] = useState([]);
  const [form, setForm] = useState({
    numero: "",
    familia: "TORRES",
    item: "",
    qtd: "",
    prazo: "",
    acabamento: "POLIDO",
    status: "PENDENTE",
  });
  const [msg, setMsg] = useState("");

  // 🔄 Atualiza em tempo real a coleção "pedidos"
  useEffect(() => {
    const q = query(collection(db, "pedidos"), orderBy("prazo", "asc"));
    const unsub = onSnapshot(q, (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setPedidos(rows);
    });
    return () => unsub();
  }, []);

  const handleChange = (campo, valor) => {
    setForm((f) => ({ ...f, [campo]: valor }));
  };

  const handleAdicionar = async () => {
    if (!form.numero || !form.item || !form.prazo || Number(form.qtd) <= 0) {
      alert("Preencha Nº Pedido, Item, Prazo e Qtd (maior que 0).");
      return;
    }
    const payload = { ...form, qtd: Number(form.qtd) };
    await addDoc(collection(db, "pedidos"), payload);
    setForm({
      numero: "",
      familia: "TORRES",
      item: "",
      qtd: "",
      prazo: "",
      acabamento: "POLIDO",
      status: "PENDENTE",
    });
    setMsg("✅ Pedido adicionado!");
    setTimeout(() => setMsg(""), 1500);
  };

  const handleStatus = async (id, novoStatus) => {
    const ref = doc(db, "pedidos", id);
    await updateDoc(ref, { status: novoStatus });
    setMsg("✅ Status atualizado!");
    setTimeout(() => setMsg(""), 1200);
  };

  // 🧾 Gera o PDF com todos os pedidos
  const gerarPDF = () => {
    const input = document.getElementById("tabela-pedidos");
    html2canvas(input, { scale: 2 }).then((canvas) => {
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const imgProps = pdf.getImageProperties(imgData);
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

      pdf.setFontSize(16);
      pdf.text("KLINKE - Relatório de Produção", 14, 15);
      pdf.setFontSize(12);
      pdf.text(`Gerado em: ${new Date().toLocaleDateString("pt-BR")}`, 14, 25);
      pdf.addImage(imgData, "PNG", 10, 35, pdfWidth - 20, pdfHeight);
      pdf.save(`Relatorio_KLINKE_${new Date().toLocaleDateString("pt-BR")}.pdf`);
    });
  };

  // 🧹 Função para apagar todos os pedidos
  const zerarTudo = async () => {
    const confirmacao = window.confirm(
      "⚠️ Tem certeza que deseja apagar TODOS os pedidos? Essa ação não pode ser desfeita."
    );
    if (!confirmacao) return;

    const querySnapshot = await getDocs(collection(db, "pedidos"));
    const promises = querySnapshot.docs.map((docItem) => deleteDoc(doc(db, "pedidos", docItem.id)));
    await Promise.all(promises);

    setMsg("🧹 Todos os pedidos foram apagados!");
    setTimeout(() => setMsg(""), 2000);
  };

  return (
    <div style={{ padding: 20, fontFamily: "Arial, system-ui, sans-serif" }}>
      <h1 style={{ color: "#e56b00", marginBottom: 10 }}>📊 Planejador de Produção — KLINKE</h1>

      {/* Botões principais */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
        <button
          onClick={gerarPDF}
          style={{
            backgroundColor: "#f3ab18",
            color: "#000",
            border: "none",
            borderRadius: "8px",
            padding: "10px 20px",
            fontWeight: "bold",
            cursor: "pointer",
          }}
        >
          📄 Gerar Relatório PDF
        </button>

        <button
          onClick={zerarTudo}
          style={{
            backgroundColor: "#ff4d4d",
            color: "#fff",
            border: "none",
            borderRadius: "8px",
            padding: "10px 20px",
            fontWeight: "bold",
            cursor: "pointer",
          }}
        >
          🧹 Zerar Tudo
        </button>
      </div>

      {/* Formulário */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          background: "#f6f6f6",
          padding: 12,
          borderRadius: 10,
          border: "1px solid #eee",
          maxWidth: 1100,
        }}
      >
        <input
          placeholder="Nº Pedido"
          value={form.numero}
          onChange={(e) => handleChange("numero", e.target.value)}
          style={{ padding: 8, border: "1px solid #ccc", borderRadius: 6, width: 120 }}
        />
        <select
          value={form.familia}
          onChange={(e) => handleChange("familia", e.target.value)}
          style={{ padding: 8, border: "1px solid #ccc", borderRadius: 6, width: 140 }}
        >
          <option>TORRES</option>
          <option>PUXADORES</option>
        </select>
        <input
          placeholder="Item"
          value={form.item}
          onChange={(e) => handleChange("item", e.target.value)}
          style={{ padding: 8, border: "1px solid #ccc", borderRadius: 6, flex: 1, minWidth: 240 }}
        />
        <input
          type="number"
          placeholder="Qtd"
          value={form.qtd}
          onChange={(e) => handleChange("qtd", e.target.value)}
          style={{ padding: 8, border: "1px solid #ccc", borderRadius: 6, width: 90 }}
        />
        <input
          type="date"
          value={form.prazo}
          onChange={(e) => handleChange("prazo", e.target.value)}
          style={{ padding: 8, border: "1px solid #ccc", borderRadius: 6, width: 170 }}
        />
        <select
          value={form.acabamento}
          onChange={(e) => handleChange("acabamento", e.target.value)}
          style={{ padding: 8, border: "1px solid #ccc", borderRadius: 6, width: 170 }}
        >
          <option>POLIDO</option>
          <option>ESCOVADO</option>
          <option>PINTURA</option>
          <option>SEM ACABAMENTO</option>
        </select>
        <button
          onClick={handleAdicionar}
          style={{
            background: "#10b981",
            color: "#fff",
            border: 0,
            borderRadius: 8,
            padding: "8px 14px",
          }}
        >
          ➕ Adicionar
        </button>
      </div>

      {msg && <div style={{ color: "#10b981", marginTop: 8 }}>{msg}</div>}

      {/* Tabela de pedidos */}
      <div id="tabela-pedidos" style={{ marginTop: 20, maxWidth: 1100 }}>
        <table width="100%" cellPadding="8" style={{ borderCollapse: "collapse" }}>
          <thead style={{ background: "#ffe5d1" }}>
            <tr>
              <th style={{ border: "1px solid #ddd" }}>Nº Pedido</th>
              <th style={{ border: "1px solid #ddd" }}>Família</th>
              <th style={{ border: "1px solid #ddd" }}>Item</th>
              <th style={{ border: "1px solid #ddd" }}>Qtd</th>
              <th style={{ border: "1px solid #ddd" }}>Prazo</th>
              <th style={{ border: "1px solid #ddd" }}>Acabamento</th>
              <th style={{ border: "1px solid #ddd" }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {pedidos.map((p) => (
              <tr key={p.id} style={{ background: p.status === "CORTADO" ? "#eaffea" : "#fff" }}>
                <td style={{ border: "1px solid #eee", textAlign: "center" }}>{p.numero}</td>
                <td style={{ border: "1px solid #eee", textAlign: "center" }}>{p.familia}</td>
                <td style={{ border: "1px solid #eee" }}>{p.item}</td>
                <td style={{ border: "1px solid #eee", textAlign: "center" }}>{p.qtd}</td>
                <td style={{ border: "1px solid #eee", textAlign: "center" }}>{p.prazo}</td>
                <td style={{ border: "1px solid #eee", textAlign: "center" }}>{p.acabamento}</td>
                <td style={{ border: "1px solid #eee", textAlign: "center" }}>
                  <select
                    value={p.status || "PENDENTE"}
                    onChange={(e) => handleStatus(p.id, e.target.value)}
                    style={{
                      padding: 6,
                      border: "1px solid #ccc",
                      borderRadius: 6,
                      background: (p.status || "PENDENTE") === "CORTADO" ? "#d1fae5" : "#fff7cc",
                    }}
                  >
                    <option value="PENDENTE">PENDENTE</option>
                    <option value="CORTADO">CORTADO</option>
                  </select>
                </td>
              </tr>
            ))}
            {pedidos.length === 0 && (
              <tr>
                <td colSpan="7" style={{ textAlign: "center", padding: 20, color: "#666" }}>
                  Nenhum pedido encontrado. Adicione o primeiro acima. 🙂
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <hr style={{ margin: "40px 0" }} />
      <CargaMensal />
    </div>
  );
}
