import { useState, type FormEvent } from 'react';
import { api } from '../api';

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await api.login(token);
      onSuccess();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <h1>Gestion de stock</h1>
      <label>
        Token d’accès
        <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoFocus required />
      </label>
      {error && <p className="error">{error}</p>}
      <button type="submit" className="primary">
        Entrer
      </button>
    </form>
  );
}
