import 'dotenv/config'
import { createHash } from 'node:crypto'

import _sodium from 'libsodium-wrappers'

const { PRIVATE_KEY } = process.env

await _sodium.ready
const sodium = _sodium

export const decrypt = async ({ keyId: fileKeyId, cipherText }) => {
  if (!PRIVATE_KEY) {
    throw new Error('No private key specified')
  }
  const privateKey = sodium.from_base64(
    PRIVATE_KEY,
    sodium.base64_variants.ORIGINAL
  )
  if (privateKey.length !== 32) {
    throw new Error('Invalid private key length')
  }

  const publicKey = sodium.crypto_scalarmult_base(privateKey)

  const keyId = createHash('sha256')
    .update(publicKey)
    .digest('hex')
    .slice(0, 16)
  if (fileKeyId !== keyId) {
    throw new Error('Key ID mismatch')
  }

  const decrypted = sodium.crypto_box_seal_open(
    sodium.from_base64(cipherText, sodium.base64_variants.ORIGINAL),
    publicKey,
    privateKey
  )
  return JSON.parse(Buffer.from(decrypted).toString('utf-8'))
}
