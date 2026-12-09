import { useEffect, useState } from 'react';
import { fetchHealth } from './api/client.js';
import Footer from './components/Footer.jsx';
import Navbar from './components/Navbar.jsx';
import { ToastProvider } from './hooks/useToast.jsx';
import GeneratorPage from './pages/GeneratorPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import HomePage from './pages/HomePage.jsx';

export default function App() {
  const [activePage, setActivePage] = useState('home');
  const [activeDocument, setActiveDocument] = useState(null);
  const [serverStatus, setServerStatus] = useState(null);

  useEffect(() => {
    fetchHealth()
      .then(setServerStatus)
      .catch(() => setServerStatus(null));
  }, []);

  const handleReopenDocument = (doc) => {
    setActiveDocument(doc);
    setActivePage('generator');
  };

  return (
    <ToastProvider>
      <div className="min-h-screen flex flex-col">
        <Navbar
          activePage={activePage}
          onNavigate={setActivePage}
          serverStatus={serverStatus}
        />

        <main className="flex-1">
          {activePage === 'home' && <HomePage onNavigate={setActivePage} />}
          {activePage === 'generator' && (
            <GeneratorPage
              activeDocument={activeDocument}
              setActiveDocument={setActiveDocument}
            />
          )}
          {activePage === 'history' && (
            <HistoryPage onReopenDocument={handleReopenDocument} />
          )}
        </main>

        <Footer />
      </div>
    </ToastProvider>
  );
}
