import crypto from "crypto";

type EncryptedPayloadV1 = {
  v: 1;
  alg: "aes-256-gcm";
  ivB64: string;
  tagB64: string;
  ciphertextB64: string;
};

function getEncryptionKey(): Buffer {
  const keyB64 = process.env.SLACK_TOKEN_ENCRYPTION_KEY_BASE64;
  if (!keyB64) {
    throw new Error(
      "Missing env var SLACK_TOKEN_ENCRYPTION_KEY_BASE64 (base64-encoded 32 bytes)"
    );
  }

  const key = Buffer.from(keyB64, "base64");
  if (key.length !== 32) {
    throw new Error(
      "Invalid SLACK_TOKEN_ENCRYPTION_KEY_BASE64: must decode to exactly 32 bytes"
    );
  }

  return key;
}

export function encryptString(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12); // recommended IV length for GCM

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.from(plaintext, "utf8")),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const payload: EncryptedPayloadV1 = {
    v: 1,
    alg: "aes-256-gcm",
    ivB64: iv.toString("base64"),
    tagB64: tag.toString("base64"),
    ciphertextB64: ciphertext.toString("base64"),
  };

  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}

export function decryptString(encrypted: string): string {
  const key = getEncryptionKey();

  let decoded: string;
  try {
    decoded = Buffer.from(encrypted, "base64").toString("utf8");
  } catch {
    throw new Error("Invalid encrypted payload (base64 decode failed)");
  }

  let payload: EncryptedPayloadV1;
  try {
    payload = JSON.parse(decoded) as EncryptedPayloadV1;
  } catch {
    throw new Error("Invalid encrypted payload (JSON parse failed)");
  }

  if (payload?.v !== 1 || payload?.alg !== "aes-256-gcm") {
    throw new Error("Unsupported encrypted payload format");
  }

  const iv = Buffer.from(payload.ivB64, "base64");
  const tag = Buffer.from(payload.tagB64, "base64");
  const ciphertext = Buffer.from(payload.ciphertextB64, "base64");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
