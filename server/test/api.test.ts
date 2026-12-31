import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import sharp from 'sharp';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { DATA_VERSION } from '../src/migrations/index.js';

let dataDir: string;
beforeEach(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'stock-'));
});
afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

const make = (token?: string) => createApp({ dataDir, token, apiUrl: () => 'http://unused' });
const imagesDir = () => path.join(dataDir, 'images');
const jpeg = () =>
  sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#c33' } }).jpeg().toBuffer();

describe('pièces', () => {
  it('crée, modifie les seuls champs envoyés et supprime', async () => {
    const app = await make();
    const created = await request(app)
      .post('/api/parts')
      .send({ name: 'Aimant néodyme', category: 'aimants', tags: ['N52', 'n52'], quantity: 5 })
      .expect(201);
    expect(created.body).toMatchObject({ category: 'Aimants', tags: ['n52'], reference: '' });

    const url = `/api/parts/${created.body.id}`;
    const patched = await request(app).patch(url).send({ reference: 'MAG-1' }).expect(200);
    expect(patched.body).toMatchObject({ reference: 'MAG-1', quantity: 5, category: 'Aimants' });

    await request(app).delete(url).expect(204);
    await request(app).get(url).expect(404);
  });

  it('persiste dans le JSON', async () => {
    await request(await make()).post('/api/parts').send({ name: 'Vis M3' }).expect(201);
    const reloaded = await request(await make()).get('/api/parts').expect(200);
    expect(reloaded.body.map((p: { name: string }) => p.name)).toEqual(['Vis M3']);
  });

  it('refuse un JSON illisible sans l’écraser', async () => {
    await writeFile(path.join(dataDir, 'stock.json'), '{cassé');
    await expect(make()).rejects.toThrow('Fichier de stock invalide');
    expect(await readFile(path.join(dataDir, 'stock.json'), 'utf8')).toBe('{cassé');
  });

  it('ne perd rien avec des ajustements simultanés et refuse un stock négatif', async () => {
    const app = await make();
    const { body } = await request(app).post('/api/parts').send({ name: 'LED' }).expect(201);
    const url = `/api/parts/${body.id}/stock`;
    await Promise.all(Array.from({ length: 10 }, () => request(app).patch(url).send({ delta: 1 }).expect(200)));
    await request(app).patch(url).send({ delta: -11 }).expect(400);
    await request(app).patch(url).send({ quantity: -1 }).expect(400);
    await request(app).patch(url).send({ quantity: 1, delta: 1 }).expect(400);
    expect((await request(app).get(`/api/parts/${body.id}`)).body.quantity).toBe(10);
  });

  it('cherche sans tenir compte des accents, par catégorie et tag', async () => {
    const app = await make();
    await request(app).post('/api/parts').send({ name: 'Résistance 10k', category: 'Électronique', tags: ['SMD'] });
    await request(app).post('/api/parts').send({ name: 'Écrou M3', category: 'Quincaillerie' });
    const names = async (query: string) =>
      (await request(app).get(`/api/parts?${query}`)).body.map((p: { name: string }) => p.name);
    expect(await names('q=resistance')).toEqual(['Résistance 10k']);
    expect(await names('category=electronique&tag=smd')).toEqual(['Résistance 10k']);
    expect(await names('q=ecrou%20m3')).toEqual(['Écrou M3']);
    expect(await names('q=ecrou%2010k')).toEqual([]);
  });

  it('refuse un champ inconnu', async () => {
    await request(await make()).post('/api/parts').send({ name: 'x', qty: 2 }).expect(400);
  });

  it('recopie les anciens liens dans la description', async () => {
    const date = new Date().toISOString();
    const old = { id: '1', name: 'LED', reference: '', category: 'Divers', tags: [], quantity: 1, location: '' };
    const part = { ...old, links: [{ label: 'Doc [v2]', url: 'https://example.com/a_(b).pdf' }], description: 'Texte', createdAt: date, updatedAt: date };
    await writeFile(path.join(dataDir, 'stock.json'), JSON.stringify({ version: 1, categories: ['Divers'], parts: [part] }));
    const { body } = await request(await make()).get('/api/parts/1').expect(200);
    expect(body.description).toBe('Texte\n\n## Liens\n\n- [Doc v2](<https://example.com/a_(b).pdf>)');
    expect(body.links).toBeUndefined();
  });

  it('migre une ancienne version en gardant une copie de l’original', async () => {
    const original = JSON.stringify({ version: 1, categories: ['Divers'], parts: [] });
    await writeFile(path.join(dataDir, 'stock.json'), original);
    await make();
    await make();
    const stored = JSON.parse(await readFile(path.join(dataDir, 'stock.json'), 'utf8'));
    expect(stored.version).toBe(DATA_VERSION);
    const backups = (await readdir(dataDir)).filter((name) => name.startsWith('stock.v1-'));
    expect(backups).toHaveLength(1);
    expect(await readFile(path.join(dataDir, backups[0]!), 'utf8')).toBe(original);
  });

  it('refuse des données plus récentes que le code sans les toucher', async () => {
    const newer = JSON.stringify({ version: DATA_VERSION + 1, categories: [], parts: [] });
    await writeFile(path.join(dataDir, 'stock.json'), newer);
    await expect(make()).rejects.toThrow('mettre l\'application à jour');
    expect(await readFile(path.join(dataDir, 'stock.json'), 'utf8')).toBe(newer);
  });

  it('enregistre les couleurs de tags', async () => {
    const app = await make();
    await request(app).put('/api/settings').send({ tagColors: { Néodyme: '#ff0000' } }).expect(200);
    await request(app).put('/api/settings').send({ tagColors: { a: 'red' } }).expect(400);
    const { body } = await request(await make()).get('/api/settings').expect(200);
    expect(body).toEqual({ tagColors: { neodyme: '#ff0000' } });
  });
});

describe('images', () => {
  it('convertit en PNG réduit puis nettoie quand plus rien ne la cite', async () => {
    const app = await make();
    const { body } = await request(app).post('/api/images').attach('image', await jpeg(), 'p.jpg').expect(201);
    const served = await request(app).get(body.url).expect(200);
    expect(await sharp(served.body).metadata()).toMatchObject({ format: 'png', width: 1600, height: 800 });

    const description = `![photo](${body.url})`;
    const a = await request(app).post('/api/parts').send({ name: 'a', description });
    const b = await request(app).post('/api/parts').send({ name: 'b', description });
    await request(app).delete(`/api/parts/${a.body.id}`).expect(204);
    expect(await readdir(imagesDir())).toHaveLength(1);
    await request(app).patch(`/api/parts/${b.body.id}`).send({ description: '' }).expect(200);
    expect(await readdir(imagesDir())).toHaveLength(0);
  });

  it('purge au démarrage les uploads abandonnés depuis plus de 24 h', async () => {
    const app = await make();
    await request(app).post('/api/images').attach('image', await jpeg(), 'p.jpg').expect(201);
    await make();
    const [name] = await readdir(imagesDir());
    expect(name).toBeDefined();
    const old = new Date(Date.now() - 48 * 3600 * 1000);
    await utimes(path.join(imagesDir(), name!), old, old);
    await make();
    expect(await readdir(imagesDir())).toHaveLength(0);
  });

  it('refuse un fichier qui n’est pas une image', async () => {
    const app = await make();
    await request(app).post('/api/images').attach('image', Buffer.from('<svg/>'), 'x.svg').expect(400);
  });
});

describe('token', () => {
  it('protège API, images et MCP ; accepte Bearer ou cookie', async () => {
    const app = await make('secret');
    await request(app).get('/api/parts').expect(401);
    await request(app).get('/API/parts').expect(401);
    await request(app).get('/images/x.png').expect(401);
    await request(app).post('/mcp').send({}).expect(401);
    await request(app).get('/api/health').expect(200);
    await request(app).get('/api/parts').set('Authorization', 'Bearer secret').expect(200);
    await request(app).post('/api/session').send({ token: 'faux' }).expect(401);
    const login = await request(app).post('/api/session').send({ token: 'secret' }).expect(204);
    await request(app).get('/api/parts').set('Cookie', login.headers['set-cookie']![0]!).expect(200);
  });
});

describe('versions', () => {
  it('donne celles de l’application et des données', async () => {
    const app = await createApp({ dataDir, apiUrl: () => '' });
    const { body } = await request(app).get('/api/version').expect(200);
    expect(body).toEqual({ app: '1.0.0', data: 2, commit: null, commitDate: null, canUpdate: false });
  });
});

describe('mise à jour', () => {
  it('relaie la demande à Watchtower', async () => {
    let received: [string?, string?] = [];
    const watchtower = createServer((req, res) => {
      received = [req.url, req.headers.authorization];
      res.writeHead(202).end();
    }).listen(0);
    const url = `http://127.0.0.1:${(watchtower.address() as AddressInfo).port}/v1/update`;
    const app = await createApp({ dataDir, apiUrl: () => '', updater: { url, token: 'jeton' } });
    await request(app).post('/api/update').expect(202);
    expect(received).toEqual(['/v1/update?async=true', 'Bearer jeton']);
    watchtower.close();
  });
});

describe('MCP', () => {
  it('pilote l’API', async () => {
    let url = '';
    const app = await createApp({ dataDir, token: 'secret', apiUrl: () => url });
    const server = app.listen(0);
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
        requestInit: { headers: { Authorization: 'Bearer secret' } },
      }),
    );
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const text = (result.content as { text: string }[])[0]!.text;
      return { isError: !!result.isError, text };
    };

    expect((await client.listTools()).tools).toHaveLength(7);
    const { id } = JSON.parse((await call('create_part', { name: 'Roulement 608' })).text);
    expect(JSON.parse((await call('search_parts', { q: 'roulement' })).text)).toHaveLength(1);
    expect(JSON.parse((await call('adjust_stock', { id, delta: 4 })).text).quantity).toBe(4);
    expect(JSON.parse((await call('update_part', { id, reference: '608ZZ' })).text).quantity).toBe(4);
    expect((await call('adjust_stock', { id, delta: -9 })).isError).toBe(true);
    await call('delete_part', { id });
    expect((await call('get_part', { id })).isError).toBe(true);

    await client.close();
    server.close();
  });
});
