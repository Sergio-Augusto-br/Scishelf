import { useEffect, useState } from 'react';
import './App.css';
import { ServiceStatus } from './components/ServiceStatus';
import { CatalogPage, type CatalogFilters } from './pages/CatalogPage';
import { DocumentDetailsPage } from './pages/DocumentDetailsPage';
import { NewDocumentPage } from './pages/NewDocumentPage';

type Route =
  { name: 'catalog' } | { name: 'new' } | { name: 'document'; id: string };

function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilters>({
    view: 'repositories',
    q: '',
    page: 1,
  });

  useEffect(() => {
    const updateRoute = () => setRoute(readRoute());
    window.addEventListener('hashchange', updateRoute);
    return () => window.removeEventListener('hashchange', updateRoute);
  }, []);

  return (
    <div className="app-shell flex min-h-screen flex-col bg-base-200">
      <a
        className="skip-link sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-field focus:bg-neutral focus:p-3 focus:text-neutral-content"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      <header className="site-header border-b border-base-300 bg-base-100">
        <div className="header-content navbar mx-auto max-w-6xl flex-col items-start gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <a
            aria-label="SciShelf — ir ao catálogo"
            className="brand grid gap-1"
            href="#catalog"
          >
            <h1 className="text-2xl font-extrabold tracking-tight">SciShelf</h1>
            <small className="text-xs text-base-content/70">
              Repositório e Gerenciador Científico
            </small>
          </a>
          <nav aria-label="Navegação principal">
            <ul className="menu menu-horizontal gap-1 rounded-box bg-base-200 p-1">
              <li>
                <a
                  aria-current={route.name === 'catalog' ? 'page' : undefined}
                  className={
                    route.name === 'catalog' ? 'menu-active' : undefined
                  }
                  href="#catalog"
                >
                  Catálogo
                </a>
              </li>
              <li>
                <a
                  aria-current={route.name === 'new' ? 'page' : undefined}
                  className={route.name === 'new' ? 'menu-active' : undefined}
                  href="#new"
                >
                  Novo documento
                </a>
              </li>
            </ul>
          </nav>
        </div>
        <ServiceStatus />
      </header>
      <main
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 sm:py-10"
        id="main-content"
        tabIndex={-1}
      >
        {route.name === 'catalog' && (
          <CatalogPage filters={catalogFilters} onChange={setCatalogFilters} />
        )}
        {route.name === 'new' && <NewDocumentPage />}
        {route.name === 'document' && (
          <DocumentDetailsPage id={route.id} key={route.id} />
        )}
      </main>
      <footer className="site-footer border-t border-base-300 px-4 py-6 text-center text-xs text-base-content/70">
        SciShelf · Projeto acadêmico UFAM/ICET
      </footer>
    </div>
  );
}

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash === 'new') return { name: 'new' };
  if (hash.startsWith('documents/')) {
    const id = hash.slice('documents/'.length);
    if (id) return { name: 'document', id };
  }
  return { name: 'catalog' };
}

export default App;
