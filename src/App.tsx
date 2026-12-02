import { useEffect, useState } from 'react';
import { useApp } from './state/AppContext';
import { ArchivePage } from './pages/ArchivePage';
import { BodyPage } from './pages/BodyPage';
import { LacquerPage } from './pages/LacquerPage';
import { AgingPage } from './pages/AgingPage';
import { ComparePage } from './pages/ComparePage';
import { ReportPage } from './pages/ReportPage';

type PageKey = 'archive' | 'body' | 'lacquer' | 'aging' | 'compare' | 'report';

const NAV: { key: PageKey; label: string }[] = [
  { key: 'archive', label: '琴档案' },
  { key: 'body', label: '琴体建模' },
  { key: 'lacquer', label: '漆灰配方' },
  { key: 'aging', label: '老化推演' },
  { key: 'compare', label: '断纹比对' },
  { key: 'report', label: '报告导出' },
];

export function App() {
  const { loading, ensureSeed, qins, selected, selectQin } = useApp();
  const [page, setPage] = useState<PageKey>('archive');

  useEffect(() => {
    void ensureSeed();
  }, [ensureSeed]);

  if (loading) {
    return <div className="empty-hint">正在打开琴库…</div>;
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>古琴断纹与漆面老化推演</h1>
        <nav className="nav">
          {NAV.map((n) => (
            <button key={n.key} className={page === n.key ? 'active' : ''} onClick={() => setPage(n.key)}>
              {n.label}
            </button>
          ))}
        </nav>
        <div style={{ marginLeft: 'auto' }}>
          {qins.length > 0 && (
            <select
              style={{ width: 200 }}
              value={selected?.id ?? ''}
              onChange={(e) => selectQin(e.target.value || null)}
            >
              {qins.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>
      <main className="app-main">
        {page === 'archive' && <ArchivePage onNavigate={setPage} />}
        {page === 'body' && <BodyPage />}
        {page === 'lacquer' && <LacquerPage />}
        {page === 'aging' && <AgingPage />}
        {page === 'compare' && <ComparePage />}
        {page === 'report' && <ReportPage />}
      </main>
    </div>
  );
}
