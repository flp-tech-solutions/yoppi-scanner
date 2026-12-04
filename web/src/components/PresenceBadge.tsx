import { useEffect, useState } from 'react';

/** Selo "N pessoas agora": quantas abas estao com o Scanner aberto, ao vivo. O navegador reconecta sozinho. */
export function PresenceBadge() {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const source = new EventSource('/api/presence');
    source.addEventListener('presence', (event) => {
      const data = JSON.parse((event as MessageEvent).data) as { now: number };
      setNow(data.now);
    });
    return () => source.close();
  }, []);

  if (!now) return null;
  const label = now === 1 ? '1 pessoa agora · você' : `${now.toLocaleString('pt-BR')} pessoas agora`;
  return (
    <div className="presence" role="status" aria-live="polite" title="Pessoas com o Yoppi Scanner aberto neste momento">
      <i aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
