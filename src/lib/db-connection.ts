/*
 * Ce que Pécule dit au pilote de la base (mysql2) à chaque connexion qu'il ouvre par une adresse.
 *
 * `allowPublicKeyRetrieval` — MySQL 8 garde les mots de passe sous `caching_sha2_password`. À la première connexion
 * d'un compte après un redémarrage de la base, il demande l'« authentification complète » : sans TLS ni socket, le
 * client doit alors chiffrer le mot de passe avec la clé publique du serveur, qu'il lui demande. Depuis mysql2 3.26.0,
 * cette demande n'est plus faite sans accord (GHSA-cc6q-ch5m-cffx : quelqu'un placé entre l'appli et la base pourrait
 * donner sa propre clé et lire le mot de passe) ; sans lui, la connexion est refusée
 * (`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`) — et seulement ce jour-là, le serveur ayant jusque-là retenu le mot de passe.
 *
 * Pécule donne cet accord, comme le pilote le faisait de lui-même jusqu'ici :
 * - sa base est d'ordinaire sur la même machine (hébergement mutualisé, archive) ou sur le réseau privé de
 *   l'installation : personne n'est sur le chemin ;
 * - une installation en service sur MySQL 8 cesserait sinon de démarrer au premier redémarrage de sa base ;
 * - une base jointe en clair sur une autre machine laisse de toute façon lire et modifier tout ce qui passe : ce qui
 *   la protège est TLS, que l'adresse demande par `?ssl={"rejectUnauthorized":true}` — l'accord ne sert alors plus.
 * Avec un socket (l'appli de bureau) ou TLS, le pilote n'en a pas besoin et ne s'en sert pas. MariaDB n'est pas
 * concerné. Les scripts de l'installation, qui tournent sans TypeScript, portent le même réglage
 * (`CONNEXION`, scripts/lib/base.mjs ; un test compare).
 */
export const DB_CONNECTION = { allowPublicKeyRetrieval: true } as const;
