import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

function QrCode({ value, label }) {
  const [source, setSource] = useState('')

  useEffect(() => {
    let active = true
    QRCode.toDataURL(value, { width: 240, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => { if (active) setSource(url) })
    return () => { active = false }
  }, [value])

  return source ? <img className="qr-image" src={source} alt={label} /> : null
}

export default QrCode
