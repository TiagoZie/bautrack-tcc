import { Router } from 'express'
import { requireUser } from '../lib/auth.js'

const cities = {
  'São João do Triunfo': { latitude: -25.683, longitude: -50.294 },
  'Rio Claro do Sul': { latitude: -25.88, longitude: -50.81 },
  'São Mateus do Sul': { latitude: -25.874, longitude: -50.384 },
}

export const weatherRouter = Router()

const toNumber = (value) => Number.isFinite(Number(value)) ? Number(value) : 0

// The score represents conditions that can make outdoor construction unsafe or
// less productive today. Every applicable factor contributes to the final
// score, so rain and strong wind, for example, are shown together instead of
// one hiding the other.
function calculateConstructionRisk(weather) {
  const current = weather.current || {}
  const daily = weather.daily || {}
  const temperature = toNumber(current.temperature_2m)
  const minTemperature = toNumber(daily.temperature_2m_min?.[0] ?? temperature)
  const maxTemperature = toNumber(daily.temperature_2m_max?.[0] ?? temperature)
  const rainToday = toNumber(daily.precipitation_sum?.[0])
  const rainProbability = toNumber(daily.precipitation_probability_max?.[0])
  const currentRain = toNumber(current.precipitation)
  const maxWind = Math.max(toNumber(current.wind_speed_10m), toNumber(daily.wind_speed_10m_max?.[0]))
  const factors = []

  if (minTemperature <= 5) {
    factors.push({ type: 'cold', score: 40, label: `Frio intenso (${Math.round(minTemperature)}°C)` })
  } else if (minTemperature <= 10) {
    factors.push({ type: 'cold', score: 20, label: `Frio (${Math.round(minTemperature)}°C)` })
  }

  if (maxTemperature >= 35) {
    factors.push({ type: 'heat', score: 40, label: `Calor intenso (${Math.round(maxTemperature)}°C)` })
  } else if (maxTemperature >= 32) {
    factors.push({ type: 'heat', score: 20, label: `Calor (${Math.round(maxTemperature)}°C)` })
  }

  if (rainToday >= 15 || currentRain >= 2.5 || rainProbability >= 80) {
    factors.push({ type: 'rain', score: 45, label: `Chuva forte (${rainToday.toFixed(1)} mm; ${Math.round(rainProbability)}%)` })
  } else if (rainToday >= 5 || currentRain >= 0.5 || rainProbability >= 60) {
    factors.push({ type: 'rain', score: 25, label: `Possibilidade de chuva (${rainToday.toFixed(1)} mm; ${Math.round(rainProbability)}%)` })
  }

  if (maxWind >= 50) {
    factors.push({ type: 'wind', score: 35, label: `Vento forte (${Math.round(maxWind)} km/h)` })
  } else if (maxWind >= 35) {
    factors.push({ type: 'wind', score: 20, label: `Vento moderado (${Math.round(maxWind)} km/h)` })
  }

  const score = Math.min(factors.reduce((total, factor) => total + factor.score, 0), 100)
  const level = score >= 35 ? 'alto' : score >= 15 ? 'medio' : 'baixo'

  return {
    score,
    level,
    factors,
    summary: factors.length ? factors.map((factor) => factor.label).join(' · ') : 'Condições favoráveis para trabalho externo',
  }
}

// Camada única para a Open-Meteo: o frontend não conhece coordenadas nem chama
// provedores externos diretamente. Assim podemos trocar ou ampliar a fonte depois.
weatherRouter.get('/', requireUser, async (req, res, next) => {
  try {
    const city = cities[req.query.city]
    if (!city) return res.status(400).json({ error: 'Cidade não atendida.' })
    const params = new URLSearchParams({
      latitude: String(city.latitude), longitude: String(city.longitude), timezone: 'America/Sao_Paulo',
      current: 'temperature_2m,precipitation,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max',
      forecast_days: '3',
    })

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8_000)

    try {
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: controller.signal })
      if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}`)
      const weather = await response.json()
      return res.json({
        city: req.query.city,
        provider: 'open-meteo',
        weather,
        risk: calculateConstructionRisk(weather),
      })
    } finally {
      clearTimeout(timeout)
    }
  } catch (error) {
    const message = error.name === 'AbortError'
      ? 'Tempo limite ao consultar o clima. Tente novamente em instantes.'
      : error.message

    return res.status(502).json({
      error: message,
      provider: 'open-meteo',
      fallback: 'Serviço de clima indisponível no momento.',
    })
  }
})
