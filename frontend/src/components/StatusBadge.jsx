const statusClass = {
  'Em andamento': 'active',
  Pendente: 'active',
  Atrasada: 'late',
  Concluida: 'done',
}

function StatusBadge({ label }) {
  return <span className={`status-badge ${statusClass[label] || 'ok'}`}>{label}</span>
}

export default StatusBadge
