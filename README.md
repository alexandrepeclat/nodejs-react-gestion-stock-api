# Gestion de stock

Stock de pièces (électronique, aimants, quincaillerie…) : interface web, API REST et serveur MCP.
Les données sont dans `data/stock.json`, les images dans `data/images/`.

## Déploiement

```sh
cp .env.example .env      # facultatif : définir API_TOKEN
docker compose pull && docker compose up -d   # image publiée par le CI
# ou, pour construire depuis les sources :
docker compose up -d --build stock   # sans Watchtower
```

Interface : `http://<hôte>:3000`. Sur un hôte Linux, le dossier `data` doit appartenir à l'UID 1000 :

```sh
mkdir -p data && sudo chown 1000:1000 data
```

Sauvegarde : copier le dossier `data`. `stock.json.bak` contient l'état précédant la dernière écriture.
Si `stock.json` est illisible, le serveur refuse de démarrer et ne le modifie pas.

### Mise à jour

```sh
git pull && docker compose pull && docker compose up -d
```

Avec le `docker-compose.yml` fourni, Watchtower le fait seul : il cherche une nouvelle image toutes les
5 minutes et recrée le container. Les réglages indiquent la version installée et la dernière publiée, avec un bouton « Mettre à jour »
pour ne pas attendre.

Les données sont migrées au démarrage si leur format a changé. L'original est d'abord copié dans
`data/stock.v<N>-<date>.bak.json`.

Retour à une version antérieure du code : le serveur refuse de démarrer sur des données plus récentes.
Restaurer la copie correspondante dans `stock.json` (les modifications faites depuis sont perdues).

Le token circule en clair en HTTP : hors du réseau local, placer un proxy HTTPS devant.

## CI/CD

À chaque push sur `main`, GitHub Actions lance les tests puis, s'ils passent, construit l'image et la
publie sur `ghcr.io/alexandrepeclat/nodejs-react-gestion-stock-api` (tags `latest` et `sha-<commit>`).
Un tag git `v1.2.3` publie en plus l'image `1.2.3`. Sur une pull request, rien n'est publié.

## Développement

Node 22 ou plus.

```sh
npm install
npm run dev      # interface : http://localhost:5173, API : http://localhost:3000
npm test
npm run build && npm start
```

Variables : `PORT` (3000), `DATA_DIR` (`./data`), `API_TOKEN`, `API_URL` (adresse de l'API vue par le MCP),
`WATCHTOWER_URL` et `WATCHTOWER_TOKEN` (bouton de mise à jour).

## Migrations des données

Le champ `version` de `stock.json` désigne le **format des données**, indépendamment de la version de
l'application. Il n'augmente que lorsque ce format change.

Pour le faire évoluer :

1. Créer `server/src/migrations/00N-description.ts`, qui exporte `version = N` et `up(data)`.
   `up` transforme les données de la version N-1 sur place.
2. L'ajouter à la fin de la liste dans `server/src/migrations/index.ts`.
3. Adapter le schéma dans `shared/src/schema.ts` et ajouter un test.

Une migration publiée ne se modifie plus : corriger avec une nouvelle. Elle n'importe pas les types de
`@stock/shared`, qui évoluent.

## MCP

Endpoint : `http://<hôte>:3000/mcp` (Streamable HTTP). Avec Claude Code :

```sh
claude mcp add --transport http stock http://localhost:3000/mcp
# avec token
claude mcp add --transport http stock http://localhost:3000/mcp --header "Authorization: Bearer <token>"
```

Outils : `search_parts`, `get_part`, `list_categories`, `create_part`, `update_part`, `adjust_stock`, `delete_part`.

## API

| Méthode | Route | Corps |
|---|---|---|
| GET | `/api/parts?q=&category=&tag=` | |
| GET | `/api/parts/:id` | |
| POST | `/api/parts` | `{ name, reference?, category?, tags?, quantity?, location?, description? }` |
| PATCH | `/api/parts/:id` | champs à modifier |
| PATCH | `/api/parts/:id/stock` | `{ "quantity": 12 }` ou `{ "delta": -1 }` |
| DELETE | `/api/parts/:id` | |
| GET | `/api/categories` | |
| POST | `/api/images` | multipart, champ `image` |
| GET | `/api/version` | |
| GET | `/api/version/latest` | dernière image publiée |
| POST | `/api/update` | si Watchtower est configuré |
| GET | `/api/settings` | |
| PUT | `/api/settings` | `{ "tagColors": { "smd": "#0090ff" } }` |

Avec token : en-tête `Authorization: Bearer <token>`.
