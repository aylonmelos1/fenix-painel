import type Database from 'better-sqlite3';

function isoDaysAgo(days: number, hour = 10) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 15, 0, 0);
  return date.toISOString();
}

export function seedDemoUser(db: Database.Database) {
  const existingDemo = db.prepare('SELECT id FROM users WHERE id = ?').get('demo-local');
  if (!existingDemo) {
    const seed = db.transaction(() => {
      db.prepare(`INSERT INTO users (id, name, email, demo, created_at, last_sync)
        VALUES (?, ?, ?, 1, ?, ?)`).run('demo-local', 'Usuário demonstração', 'demo@exemplo.local', new Date().toISOString(), isoDaysAgo(0, 9));
      const insertBuilding = db.prepare(`INSERT INTO buildings
        (id, user_id, reference, municipality, address, area, floors, height, payload, updated_at)
        VALUES (?, 'demo-local', ?, ?, ?, ?, ?, ?, '{}', ?)`);
      const buildings = [
        ['demo-b1', 'Edifício Atlântico', 'Salvador', 'Av. Oceânica, 1000 · Barra', 12450, 18, 'Média'],
        ['demo-b2', 'Loja Centro', 'Feira de Santana', 'Rua Sales Barbosa, 85 · Centro', 980, 2, 'Baixa'],
        ['demo-b3', 'Galpão Norte', 'Lauro de Freitas', 'Rod. BA-099, km 5 · Centro Industrial', 5200, 1, 'Térrea'],
        ['demo-b4', 'Condomínio Parque Sul', 'Camaçari', 'Av. Jorge Amado, 420 · Ponto Certo', 8760, 12, 'Média']
      ] as const;
      for (const [id, reference, city, address, area, floors, height] of buildings) {
        insertBuilding.run(id, reference, city, address, area, floors, height, isoDaysAgo(0));
      }
      const insertProcess = db.prepare(`INSERT INTO processes
        (id, user_id, building_id, protocol, type, status, stage, updated_at, payload)
        VALUES (?, 'demo-local', ?, ?, ?, ?, ?, ?, ?)`);
      const processes = [
        ['demo-p1', 'demo-b1', 'CBM-PRJ-2024-00123', 'PT · AVCB', 'Aguardando documento', 'Exigência / retificação', isoDaysAgo(1), JSON.stringify({ documents: ['RT_Projeto_Preventivo.pdf', 'Memorial_Descritivo.pdf', 'ART_Projeto.pdf', 'Comprovante_Pagamento_Taxa.pdf'], timeline: [{ label: 'Protocolado', date: isoDaysAgo(98), done: true }, { label: 'Análise', date: isoDaysAgo(85), done: true }, { label: 'Exigência / retificação', date: isoDaysAgo(11), done: true }, { label: 'Aguardando documento', date: isoDaysAgo(9), current: true }, { label: 'Vistoria', date: '', pending: true }, { label: 'Certificado', date: '', pending: true }] })],
        ['demo-p2', 'demo-b2', 'CBM-PRJ-2025-00456', 'PTS · CLCB', 'Em análise', 'Análise técnica', isoDaysAgo(2), JSON.stringify({ documents: ['Projeto_Simplificado.pdf', 'ART.pdf'], timeline: [{ label: 'Protocolado', date: isoDaysAgo(14), done: true }, { label: 'Análise técnica', date: isoDaysAgo(11), current: true }, { label: 'Aprovação', date: '', pending: true }, { label: 'Certificado', date: '', pending: true }] })],
        ['demo-p3', 'demo-b3', 'CBM-PRJ-2024-00987', 'PT · AVCB', 'Exigência / retificação', 'Aguardando retificação', isoDaysAgo(4), JSON.stringify({ documents: ['Notificacao_Analise.pdf', 'Projeto_Revisado.pdf'], timeline: [{ label: 'Protocolado', date: isoDaysAgo(73), done: true }, { label: 'Análise', date: isoDaysAgo(63), done: true }, { label: 'Exigência / retificação', date: isoDaysAgo(4), current: true }, { label: 'Nova análise', date: '', pending: true }, { label: 'Vistoria', date: '', pending: true }, { label: 'Certificado', date: '', pending: true }] })],
        ['demo-p4', 'demo-b4', 'CBM-PRJ-2025-00321', 'PTS · CLCB', 'Aprovado', 'Aguardando vistoria', isoDaysAgo(3), JSON.stringify({ documents: ['Projeto_Aprovado.pdf', 'Memorial.pdf', 'ART.pdf'], timeline: [{ label: 'Protocolado', date: isoDaysAgo(45), done: true }, { label: 'Análise', date: isoDaysAgo(38), done: true }, { label: 'Aprovado', date: isoDaysAgo(3), done: true }, { label: 'Vistoria', date: '', current: true }, { label: 'Certificado', date: '', pending: true }] })]
      ] as const;
      for (const row of processes) insertProcess.run(...row);
    });
    seed();
  }
}
