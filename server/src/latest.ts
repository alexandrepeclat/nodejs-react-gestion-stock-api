export interface Build {
  commit: string;
  commitDate: string;
}

const INDEX_TYPES = 'application/vnd.oci.image.index.v1+json,application/vnd.docker.distribution.manifest.list.v2+json';
const MANIFEST_TYPES = 'application/vnd.oci.image.manifest.v1+json,application/vnd.docker.distribution.manifest.v2+json';

interface Manifest {
  manifests?: { digest: string; platform?: { os: string; architecture: string } }[];
  config?: { digest: string };
}

/** Lit dans l'image `latest` publiée sur ghcr.io (publique) le commit dont elle est issue. */
export async function latestBuild(image: string): Promise<Build | null> {
  const get = async <T>(url: string, headers: Record<string, string> = {}): Promise<T> => {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`${url} a répondu ${response.status}`);
    return (await response.json()) as T;
  };
  const { token } = await get<{ token: string }>(`https://ghcr.io/token?scope=repository:${image}:pull`);
  const read = <T>(path: string, accept = '*/*') =>
    get<T>(`https://ghcr.io/v2/${image}/${path}`, { Authorization: `Bearer ${token}`, Accept: accept });

  let manifest = await read<Manifest>('manifests/latest', `${INDEX_TYPES},${MANIFEST_TYPES}`);
  if (manifest.manifests) {
    const arch = process.arch === 'x64' ? 'amd64' : process.arch;
    const match = manifest.manifests.find((m) => m.platform?.os === 'linux' && m.platform.architecture === arch);
    if (!match) return null;
    manifest = await read<Manifest>(`manifests/${match.digest}`, MANIFEST_TYPES);
  }
  const { config } = await read<{ config: { Env?: string[] } }>(`blobs/${manifest.config!.digest}`);
  const env = new Map(config.Env?.map((line) => line.split('=', 2) as [string, string]));
  const commit = env.get('COMMIT');
  const commitDate = env.get('COMMIT_DATE');
  // Absents des images construites avant l'ajout de ces variables.
  return commit && commitDate ? { commit, commitDate } : null;
}
