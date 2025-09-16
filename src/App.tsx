import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { Sender } from './pages/Sender';
import { Claim } from './pages/Claim';

function App() {
  return (
    <Router>
      <div className="min-h-screen bg-gray-50">
        <nav className="bg-white shadow-sm border-b border-gray-200">
          <div className="max-w-4xl mx-auto px-6 py-4">
            <div className="flex justify-between items-center">
              <Link to="/" className="text-2xl font-bold text-blue-600">
                PayTo Phone
              </Link>
              <div className="space-x-4">
                <Link
                  to="/"
                  className="text-gray-600 hover:text-gray-900 px-3 py-2 rounded-md text-sm font-medium"
                >
                  Send
                </Link>
                <a
                  href="https://github.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gray-600 hover:text-gray-900 px-3 py-2 rounded-md text-sm font-medium"
                >
                  GitHub
                </a>
              </div>
            </div>
          </div>
        </nav>

        <main className="py-8">
          <Routes>
            <Route path="/" element={<Sender />} />
            <Route path="/claim" element={<Claim />} />
          </Routes>
        </main>

        <footer className="bg-white border-t border-gray-200 mt-16">
          <div className="max-w-4xl mx-auto px-6 py-8">
            <div className="text-center text-gray-600 text-sm space-y-2">
              <p>
                <strong>Security Notice:</strong> This is experimental software. Only use with small amounts for testing.
              </p>
              <p>
                Built for {import.meta.env.VITE_CHAIN_ID === '84532' ? 'Base Sepolia Testnet' : 'Unknown Network'}
              </p>
              <p className="text-xs text-gray-500">
                Contract-less ETH transfer via deterministic key derivation
              </p>
            </div>
          </div>
        </footer>
      </div>
    </Router>
  );
}

export default App;