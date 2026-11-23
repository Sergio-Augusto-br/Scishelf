import { useEffect, useState } from 'react';
import './App.css';
import { ServiceStatus } from './components/ServiceStatus';
import { CatalogPage, type CatalogFilters } from './pages/CatalogPage';
import { DocumentDetailsPage } from './pages/DocumentDetailsPage';
import { RepositoryDetailsPage } from './pages/RepositoryDetailsPage';
import { NetworksPage } from './pages/NetworksPage';
import { NewDocumentPage } from './pages/NewDocumentPage';

type Route =
  | { name: 'catalog' }
  | { name: 'new' }
  | { name: 'document'; id: string; historical?: boolean }
  | { name: 'folder'; id: string }
  | { name: 'networks'; id?: string };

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
              <li>
                <a
                  href="#networks"
                  aria-current={route.name === 'networks' ? 'page' : undefined}
                  className={
                    route.name === 'networks' ? 'menu-active' : undefined
                  }
                >
                  Redes científicas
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
          <DocumentDetailsPage
            id={route.id}
            key={`${route.id}-${route.historical ?? false}`}
            historical={route.historical}
          />
        )}
        {route.name === 'folder' && (
          <RepositoryDetailsPage id={route.id} key={route.id} />
        )}
        {route.name === 'networks' && (
          <NetworksPage initialId={route.id} key={route.id ?? 'networks'} />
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
  const [resource, id] = hash.split('/');
  if (resource === 'networks') return { name: 'networks', id };
  if (resource === 'documents' && id) return { name: 'document', id };
  if (resource === 'history' && id)
    return { name: 'document', id, historical: true };
  if (resource === 'folders' && id) return { name: 'folder', id };
  return { name: 'catalog' };
}

export default App;
