import { randomUUID } from 'crypto'
import { mkdir, writeFile } from 'fs/promises'
import path from 'path'

// NOTA: isso salva em disco local (pasta uploads/ dentro do backend). Se vocês já usam
// S3, Cloudinary ou outro storage pra fotos, é só trocar a implementação de savePhotoBuffer
// mantendo a mesma assinatura (recebe buffer + mimeType, devolve a URL pública da foto).
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'progress-photos')

const EXT_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export async function savePhotoBuffer(buffer, mimeType) {
  if (!EXT_BY_MIME[mimeType]) {
    throw Object.assign(new Error('Tipo de imagem não permitido.'), { status: 415 })
  }
  await mkdir(UPLOAD_DIR, { recursive: true })
  const ext = EXT_BY_MIME[mimeType]
  const filename = `${randomUUID()}.${ext}`
  await writeFile(path.join(UPLOAD_DIR, filename), buffer)
  return `/uploads/progress-photos/${filename}`
}
