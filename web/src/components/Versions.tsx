import { useEffect, useState } from 'react';
import { api, type Build, type Version } from '../api';

const POLL_MS = 3000;
const ATTEMPTS = 100;

const describe = ({ commit, commitDate }: Build) =>
  `${commit.slice(0, 7)} du ${new Date(commitDate).toLocaleString('fr-CH')}`;

export function Versions() {
  const [version, setVersion] = useState<Version>();
  /** `undefined` : vérification en cours ; `null` : impossible à déterminer. */
  const [latest, setLatest] = useState<Build | null>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    // Information secondaire : en cas d'échec, la section reste masquée.
    api.version().then(setVersion, () => {});
    api.latestVersion().then(setLatest, () => setLatest(null));
  }, []);

  if (!version) return null;
  const { app, data, commit, commitDate, canUpdate } = version;
  const upToDate = Boolean(latest && latest.commit === commit);

  async function update() {
    setBusy(true);
    setMessage('Mise à jour en cours…');
    try {
      await api.updateApp();
    } catch (error) {
      setBusy(false);
      return setMessage((error as Error).message);
    }
    // Le serveur est injoignable le temps du remplacement : on attend qu'un autre commit réponde.
    for (let i = 0; i < ATTEMPTS; i++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      const next = await api.version().catch(() => null);
      if (next && next.commit !== commit) return location.reload();
    }
    setBusy(false);
    setMessage('Aucune nouvelle version installée (voir les logs de Watchtower).');
  }

  return (
    <section className="versions muted">
      <h3>Versions</h3>
      <p>Application : {app}</p>
      <p>Base de données : {data}</p>
      {commit && commitDate && (
        <>
          <p>Version actuelle : {describe({ commit, commitDate })}</p>
          {latest === undefined && <p>Recherche de la dernière version…</p>}
          {latest === null && <p>Dernière version inconnue.</p>}
          {upToDate && <p>L’application est à jour.</p>}
          {latest && !upToDate && <p>Dernière version : {describe(latest)}</p>}
        </>
      )}
      {canUpdate && !upToDate && (
        <p>
          <button disabled={busy} onClick={update}>
            Mettre à jour
          </button>{' '}
          <span role="status">{message}</span>
        </p>
      )}
    </section>
  );
}
