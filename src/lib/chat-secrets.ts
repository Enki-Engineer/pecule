/*
 * Un secret collé dans une question à l'assistant : la question part chez le fournisseur d'IA et reste écrite dans la
 * conversation (donc dans les sauvegardes). Une clé se donne à l'écran qui la garde chiffrée, jamais à l'assistant :
 * un message qui en porte une est refusé avant d'être enregistré ou envoyé. Règle pure, la même à l'écran (qui
 * prévient avant l'envoi) et sur le serveur (qui fait foi).
 *
 * Seules les formes sans équivoque sont reconnues — une clé privée au format PEM, une clé d'API au préfixe de son
 * fournisseur : un mot de passe ou un code ne se distinguent pas d'un mot, et refuser à tort une question ordinaire
 * serait pire que de laisser passer ce qu'on ne sait pas reconnaître. La consigne de l'assistant couvre le reste.
 */

export type ChatSecret = "cle-privee" | "cle-api";

/** En-tête d'une clé privée PEM (RSA, EC, PKCS#8, chiffrée ou non, OpenSSH) : c'est le fichier d'Enable Banking. */
const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/;

/**
 * Clés d'API à préfixe connu : « sk-… » (Anthropic, OpenAI, OpenRouter), « AIza… » (Google), « gsk_… » (Groq).
 * Vingt caractères au moins après le préfixe : « sk-1 » dans une phrase n'en est pas une. Le début se contrôle sans
 * regard en arrière, qu'un Safari d'avant 16.4 refuse à la lecture du fichier.
 */
const API_KEY = /(?:^|[^A-Za-z0-9])(?:sk-[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{30,}|gsk_[A-Za-z0-9]{20,})(?![A-Za-z0-9])/;

/** Le secret que porte ce texte, ou null. */
export function chatSecret(text: string): ChatSecret | null {
  if (PRIVATE_KEY.test(text)) return "cle-privee";
  if (API_KEY.test(text)) return "cle-api";
  return null;
}
