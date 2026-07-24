export function mapGoalResponseCode(value) {
  const code = String(value ?? '').trim()

  if (code === '1') {
    return { status: 'completed', responseCode: 1 }
  }

  if (code === '2') {
    return { status: 'delayed', responseCode: 2 }
  }

  if (code === '3') {
    return { status: 'failed', responseCode: 3 }
  }

  if (code === '0') {
    return { status: 'failed', responseCode: 0 }
  }

  return null
}

export function buildGoalResponsePrompt(workName, goalTitle, description = '') {
  const lines = [
    `Meta da obra ${workName}`,
    goalTitle,
    description ? description : null,
    'Envie uma foto do andamento até as 17:00 e responda com:',
    '1 = concluída',
    '2 = em atraso',
    '3 = não iniciada',
  ].filter(Boolean)

  return lines.join('\n')
}
